// Request and response shapes for the four Supplier API endpoints, hand-written from the
// public developer guide. The guide names a separate EUDR Technical API documentation as the
// leading source for payloads; it needs a login, which suppliers get from their osapiens HUB
// customer. No public OpenAPI spec was found. Field names match the guide:
// https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide

import type { Geometry } from "geojson";

export const COMMODITY_CODES = ["cattle", "cocoa", "coffee", "palmoil", "rubber", "soya", "wood"] as const;
export type EudrCommodityCode = (typeof COMMODITY_CODES)[number];

// POST api_v1_eudrsupplier_plot (body: Plot[])
export interface Plot {
  supplierPlotId: string;
  countryCode?: string; // ISO 3166-alpha2, auto-detected by the API if not provided
  eudrCommodityCode: EudrCommodityCode;
  geoJson: { type: "FeatureCollection"; features: { type: "Feature"; geometry: Geometry }[] };
  scientificProductNames?: string[]; // required for wood
}

// POST api_v1_eudrsupplier_batch (body: Batch[], 1 to 10 per request)
export interface DocumentReference {
  documentType: 99;
  documentId: string;
}

export interface Batch {
  supplierBatchId: string;
  validTillDate?: string;
  plotAssignment?: {
    supplierPlotId: string;
    harvestTimeframes: { startDate: string; endDate: string }[];
  }[];
  ddsList?: { euDdsId: string; euDdsVerificationCode: string }[];
  references?: DocumentReference[];
}

// GET api_v1_eudrsupplier_inforequest_list?page=N
export interface InfoRequestItem {
  itemKey: string;
  customerProductId: string;
  gtin: string;
  descriptions: { languageCode: string; text: string }[];
  referenceType?: number; // 1 = purchase order
  referenceId?: string;
  referenceItemId?: string;
  supplierProductId?: string | null;
}

export interface InformationRequest {
  informationRequestKey: string;
  requestType: 1 | 2; // 1 = product based, 2 = purchase order based
  customerId: string;
  creationDate: string;
  requestStatus: 10 | 20 | 30 | 90 | 91 | 100;
  items: InfoRequestItem[];
}

export interface InfoRequestListResponse {
  currentPage: number;
  hasMore: boolean;
  data: InformationRequest[];
}

// POST api_v1_eudrsupplier_inforequest (body: one object)
export interface InfoRequestResponse {
  informationRequestKey: string;
  items: {
    itemKey: string;
    supplierBatchId?: string; // option A
    ddsReferenceNumber?: string; // option B, 14 characters
    ddsVerificationNumber?: string; // option B, 8 characters
    quantityDelivered?: number;
    poItemCompleted?: boolean;
    references?: DocumentReference[];
  }[];
}

// Every write call answers per item, usually with HTTP 200 even when the item was rejected.
export const ERROR_CODES = {
  102: "Unauthorized",
  103: "Content of the item is invalid",
  104: "Referenced plot not found",
  201: "Request or field is invalid",
  7000: "Reference limit exceeded",
} as const;
export type ErrorCode = keyof typeof ERROR_CODES;

export interface ResponseItem {
  statusCode: "success" | "error";
  message: string;
  referenceId: string;
  requestItemIndex: number;
  errorCode?: number | null;
}
