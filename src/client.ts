import { chunk, MAX_BATCHES_PER_REQUEST } from "./checks";
import {
  ERROR_CODES,
  type Batch,
  type ErrorCode,
  type InfoRequestListResponse,
  type InfoRequestResponse,
  type InformationRequest,
  type Plot,
  type ResponseItem,
} from "./types";

// Base URLs from the developer guide; the endpoint name is appended as api_v1_eudrsupplier_<name>.
export const PROD_BASE_URL = "https://prod.osapiens.cloud/data/integration/supplier-os-hub/supplier-os-hub";
export const PREPROD_BASE_URL = "https://preprod.osapiens.cloud/data/integration/supplier-os-hub/supplier-os-hub";

export interface ClientOptions {
  baseUrl: string;
  apiToken: string; // sent as "Authorization: Basic <token>", as the guide describes
  accountId: string; // sent as x-osapiens-account-id
  fetch?: typeof fetch;
  maxPages?: number; // stop paging the list after this many pages (default 1000)
}

export type ItemResult =
  | { ok: true; referenceId: string; requestItemIndex: number; message: string }
  | { ok: false; referenceId: string; requestItemIndex: number; message: string; errorCode: ErrorCode; meaning: string };

export interface BatchRequestResult {
  supplierBatchIds: string[];
  results: ItemResult[];
}

/** A non-2xx status, an unreadable body, or an item that does not match the documented shape. */
export class SupplierApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
    message = `HTTP ${status}: ${body || "(empty body)"}`,
  ) {
    super(message);
  }
}

/** HTTP 200 is not success: each item carries its own statusCode and errorCode. */
export function toItemResult(item: ResponseItem): ItemResult {
  const { referenceId, requestItemIndex, message } = item;
  if (item.statusCode === "success") return { ok: true, referenceId, requestItemIndex, message };
  const code = item.errorCode;
  if (typeof code !== "number" || !(code in ERROR_CODES)) {
    throw new SupplierApiError(200, JSON.stringify(item), `item ${requestItemIndex} failed with undocumented errorCode ${code}`);
  }
  const errorCode = code as ErrorCode;
  return { ok: false, referenceId, requestItemIndex, message, errorCode, meaning: ERROR_CODES[errorCode] };
}

export class SupplierApiClient {
  constructor(private readonly options: ClientOptions) {}

  /** POST _plot. Pass plots that went through checkPlots; one result per plot, in order. */
  async upsertPlots(plots: Plot[]): Promise<ItemResult[]> {
    const items = await this.request<ResponseItem[]>("POST", "plot", plots);
    return items.map(toItemResult);
  }

  /** POST _batch, at most 10 batches per request. requestItemIndex is relative to each request. */
  async upsertBatches(batches: Batch[]): Promise<BatchRequestResult[]> {
    const out: BatchRequestResult[] = [];
    for (const part of chunk(batches, MAX_BATCHES_PER_REQUEST)) {
      const items = await this.request<ResponseItem[]>("POST", "batch", part);
      out.push({ supplierBatchIds: part.map((b) => b.supplierBatchId), results: items.map(toItemResult) });
    }
    return out;
  }

  /** GET _inforequest_list, one page at a time, until the API answers hasMore: false. */
  async *infoRequests(): AsyncGenerator<InformationRequest> {
    const maxPages = this.options.maxPages ?? 1000;
    for (let page = 1; ; page++) {
      if (page > maxPages) throw new SupplierApiError(200, "", `still hasMore after ${maxPages} pages`);
      const body = await this.request<InfoRequestListResponse>("GET", `inforequest_list?page=${page}`);
      yield* body.data;
      if (!body.hasMore) return;
    }
  }

  async listInfoRequests(): Promise<InformationRequest[]> {
    const all: InformationRequest[] = [];
    for await (const request of this.infoRequests()) all.push(request);
    return all;
  }

  /** POST _inforequest. The body is one object and so is the answer. */
  async respondToInfoRequest(response: InfoRequestResponse): Promise<ItemResult> {
    return toItemResult(await this.request<ResponseItem>("POST", "inforequest", response));
  }

  private async request<T>(method: "GET" | "POST", endpoint: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Basic ${this.options.apiToken}`,
      "x-osapiens-account-id": this.options.accountId,
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await (this.options.fetch ?? fetch)(`${this.options.baseUrl}/api_v1_eudrsupplier_${endpoint}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new SupplierApiError(res.status, text);
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new SupplierApiError(res.status, text, `HTTP ${res.status} with a body that is not JSON`);
    }
  }
}
