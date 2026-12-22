// Local mock of the four Supplier API endpoints, built only from the public developer guide:
// https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide
// It is not the real service. It answers with the documented shapes and messages and skips
// any check the guide does not document. See mock/README.md.

import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { area } from "@turf/area";
import type { Geometry, Position } from "geojson";
import type { InformationRequest } from "../src/types";

const PREFIX = "/api_v1_eudrsupplier_";
const PAGE_SIZE = 50;
const COMMODITIES = ["cattle", "cocoa", "coffee", "palmoil", "rubber", "soya", "wood"];

type Item = { statusCode: "success" | "error"; message: string; referenceId: string; requestItemIndex: number; errorCode?: number | null };
type Answer = [status: number, body: unknown];
type Json = Record<string, any>;

export interface MockServer {
  url: string;
  requests: { method: string; path: string; status: number; body: unknown }[];
  close(): Promise<void>;
}

/** SAMPLE information requests shaped like the guide's purchase-order example. Not real data. */
export function sampleInfoRequests(count: number): InformationRequest[] {
  return Array.from({ length: count }, (_, i) => {
    const n = String(i + 1).padStart(4, "0");
    return {
      informationRequestKey: `SAMPLE-IR-${n}`,
      requestType: 2,
      customerId: "Sample Customer",
      creationDate: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
      requestStatus: 10,
      items: [
        {
          itemKey: "10",
          customerProductId: `SAMPLE-PROD-${n}`,
          gtin: "00112345678912",
          descriptions: [{ languageCode: "en", text: "Sample product" }],
          referenceType: 1,
          referenceId: `SAMPLE-PO-${n}`,
          referenceItemId: "10",
          supplierProductId: null,
        },
      ],
    };
  });
}

const ok = (referenceId: string, i: number, message: string): Item => ({ statusCode: "success", message, referenceId, requestItemIndex: i, errorCode: null });
const fail = (referenceId: string, i: number, errorCode: number, message: string): Item => ({ statusCode: "error", errorCode, message, referenceId, requestItemIndex: i });

const isClosed = (ring: Position[]) => ring.length >= 4 && ring[0][0] === ring.at(-1)![0] && ring[0][1] === ring.at(-1)![1];
function polygonRings(g: Geometry): Position[][] {
  if (g.type === "Polygon") return g.coordinates;
  if (g.type === "MultiPolygon") return g.coordinates.flat();
  return [];
}

export async function startMockServer(options: { infoRequests?: InformationRequest[] } = {}): Promise<MockServer> {
  const plots = new Map<string, Json>();
  const batches = new Map<string, Json>();
  const infoRequests = options.infoRequests ?? sampleInfoRequests(3);
  const requests: MockServer["requests"] = [];

  function postPlots(body: unknown): Answer {
    if (!Array.isArray(body) || body.length === 0) return [400, "Invalid request data"];
    const ids = body.map((p) => p?.supplierPlotId);
    const dup = ids.find((id, i) => ids.indexOf(id) !== i);
    if (dup !== undefined) return [400, `supplierPlotId must be unique: ${dup}`];
    return [200, body.map((p: Json, i): Item => {
      const id = p.supplierPlotId;
      if (typeof id !== "string" || id === "") return fail(String(id ?? ""), i, 103, "Supplier plot id is missing");
      if (!p.geoJson) return fail(id, i, 103, "GeoJson is missing");
      if (typeof p.eudrCommodityCode !== "string" || !COMMODITIES.includes(p.eudrCommodityCode)) {
        return fail(id, i, 103, "Eudr commodity codes are missing or have invalid type");
      }
      if (p.geoJson.features?.length !== 1) return fail(id, i, 103, "Invalid number of features. Expected 1");
      const geometry: Geometry = p.geoJson.features[0].geometry;
      if (!polygonRings(geometry).every(isClosed)) return fail(id, i, 103, "Polygon is not closed");
      if (geometry.type !== "Point" && area(geometry) < 100) {
        return fail(id, i, 103, "AreaValidation failed: ... is smaller than the minimum threshold ...");
      }
      const verb = plots.has(id) ? "updated" : "created";
      plots.set(id, p);
      return ok(id, i, `Plot ${id} ${verb}.`);
    })];
  }

  function postBatches(body: unknown): Answer {
    if (!Array.isArray(body) || body.length === 0 || body.length > 10) return [400, "Invalid request data"];
    return [200, body.map((b: Json, i): Item => {
      const id = b.supplierBatchId;
      if (typeof id !== "string" || id === "") return fail(String(id ?? ""), i, 201, "supplierBatchId is required.");
      if (!b.plotAssignment?.length && !b.ddsList?.length) return fail(id, i, 201, "plotAssignment or ddsList need to be specified.");
      if (b.validTillDate !== undefined && Number.isNaN(Date.parse(b.validTillDate))) return fail(id, i, 201, "validTillDate is invalid.");
      for (const dds of b.ddsList ?? []) {
        if (!dds.euDdsVerificationCode) return fail(id, i, 201, "verificationNumber is required.");
        if (String(dds.euDdsId).length !== 14) return fail(id, i, 201, "referenceNumber must have 14 digits");
        if (String(dds.euDdsVerificationCode).length !== 8) return fail(id, i, 201, "verificationNumber must have 8 digits");
      }
      if ((b.references?.length ?? 0) > 10) return fail(id, i, 7000, "Maximum number of references exceeded. Limit is 10.");
      if (b.references?.some((r: Json) => r.documentType !== 99)) {
        return fail(id, i, 103, "Only OTHER_EXTERNAL_REFERENCE (99) document type is allowed for supplier API");
      }
      const missing = (b.plotAssignment ?? []).find((a: Json) => !plots.has(a.supplierPlotId));
      if (missing) return fail(id, i, 104, `supplierPlotId ${missing.supplierPlotId} not found.`);
      const verb = batches.has(id) ? "updated" : "created";
      batches.set(id, b);
      return ok(id, i, `Product batch ${id} ${verb}.`);
    })];
  }

  function listInfoRequests(page: number): Answer {
    const start = (page - 1) * PAGE_SIZE;
    const data = infoRequests.slice(start, start + PAGE_SIZE);
    return [200, { currentPage: page, hasMore: start + PAGE_SIZE < infoRequests.length, data }];
  }

  function respond(body: Json | undefined): Answer {
    const key = body?.informationRequestKey;
    if (!key) return [500, ""];
    const request = infoRequests.find((r) => r.informationRequestKey === key);
    if (!request) return [200, fail(key, 0, 201, "Information request invalid")];
    if (!body!.items?.length) return [200, fail(key, 0, 201, "items are required")];
    for (const [i, item] of (body!.items as Json[]).entries()) {
      if (!item.itemKey) return [200, fail(key, i, 201, "itemKey is required")];
      if (!request.items.some((it) => it.itemKey === item.itemKey)) {
        return [200, fail(key, i, 201, `Item with key ${item.itemKey} not found in information request`)];
      }
      if (item.supplierBatchId && item.ddsReferenceNumber) return [200, fail(key, i, 201, "supplierBatchId and ddsReferenceNumber can not be set both")];
      if (item.ddsReferenceNumber && !item.ddsVerificationNumber) {
        return [200, fail(key, i, 201, "ddsVerificationNumber is required for a ddsReferenceNumber based request")];
      }
      if (item.supplierBatchId && !batches.has(item.supplierBatchId)) return [200, fail(key, i, 103, `Batch ${item.supplierBatchId} unknown.`)];
      if (item.quantityDelivered !== undefined && !(typeof item.quantityDelivered === "number" && item.quantityDelivered > 0)) {
        return [200, fail(key, i, 201, "quantityDelivered is invalid")];
      }
      if (item.poItemCompleted !== undefined && typeof item.poItemCompleted !== "boolean") return [200, fail(key, i, 201, "poItemCompleted is invalid")];
      if ((item.references?.length ?? 0) > 5) return [200, fail(key, i, 7000, "Maximum number of references exceeded. Limit is 5.")];
    }
    return [200, { message: "Request processed successfully", statusCode: "success", requestItemIndex: 0, referenceId: key }];
  }

  function route(method: string, url: URL, headers: Record<string, unknown>, body: unknown): Answer {
    if (!String(headers.authorization ?? "").startsWith("Basic ") || !headers["x-osapiens-account-id"]) {
      return [401, { statusCode: "error", errorCode: 102, message: "Unauthorized" }];
    }
    const endpoint = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : "";
    if (method === "POST" && endpoint === "plot") return postPlots(body);
    if (method === "POST" && endpoint === "batch") return postBatches(body);
    if (method === "GET" && endpoint === "inforequest_list") return listInfoRequests(Number(url.searchParams.get("page") ?? 1));
    if (method === "POST" && endpoint === "inforequest") return respond(body as Json | undefined);
    return [401, ""]; // the guide lists a wrong path under HTTP 401
  }

  const server = createServer(async (req, res: ServerResponse) => {
    let raw = "";
    for await (const part of req) raw += part;
    const url = new URL(req.url ?? "/", "http://mock.local");
    let sent: unknown;
    let answer: Answer;
    try {
      sent = raw ? JSON.parse(raw) : undefined;
      answer = route(req.method ?? "GET", url, req.headers, sent);
    } catch {
      answer = [400, "Invalid request data"];
    }
    const [status, body] = answer;
    requests.push({ method: req.method ?? "", path: url.pathname + url.search, status, body: sent });
    const text = typeof body === "string" ? body : JSON.stringify(body);
    res.writeHead(status, { "Content-Type": typeof body === "string" ? "text/plain" : "application/json" }).end(text);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}
