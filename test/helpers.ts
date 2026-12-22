import type { Geometry, Polygon } from "geojson";
import { afterEach } from "vitest";
import { startMockServer, type MockServer } from "../mock/server";
import { SupplierApiClient } from "../src/client";
import type { Batch, EudrCommodityCode, InformationRequest, Plot } from "../src/types";

/** Square polygon of roughly `ha` hectares centred on lon/lat (sphere approximation). */
export function squareHa(lon: number, lat: number, ha: number): Polygon {
  const half = Math.sqrt(ha * 10_000) / 2 / ((6371008.8 * Math.PI) / 180);
  const dLon = half / Math.cos((lat * Math.PI) / 180);
  const r = (x: number) => Number(x.toFixed(6));
  const ring = [
    [lon - dLon, lat - half],
    [lon + dLon, lat - half],
    [lon + dLon, lat + half],
    [lon - dLon, lat + half],
    [lon - dLon, lat - half],
  ].map(([x, y]) => [r(x), r(y)]);
  return { type: "Polygon", coordinates: [ring] };
}

export function plot(supplierPlotId: string, geometry: Geometry, extra: Partial<Plot> = {}): Plot {
  return {
    supplierPlotId,
    countryCode: "DE",
    eudrCommodityCode: "coffee" as EudrCommodityCode,
    geoJson: { type: "FeatureCollection", features: [{ type: "Feature", geometry }] },
    ...extra,
  };
}

export function batch(supplierBatchId: string, supplierPlotId: string, extra: Partial<Batch> = {}): Batch {
  return {
    supplierBatchId,
    validTillDate: "2027-12-31T00:00:00.000Z",
    plotAssignment: [
      { supplierPlotId, harvestTimeframes: [{ startDate: "2026-03-01T00:00:00.000Z", endDate: "2026-03-15T00:00:00.000Z" }] },
    ],
    ...extra,
  };
}

const running: MockServer[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((m) => m.close()));
});

/** Start the mock for one test; it is closed after the test. */
export async function withMock(infoRequests?: InformationRequest[]) {
  const mock = await startMockServer({ infoRequests });
  running.push(mock);
  const client = new SupplierApiClient({ baseUrl: mock.url, apiToken: "test-token", accountId: "test-account" });
  return { mock, client };
}
