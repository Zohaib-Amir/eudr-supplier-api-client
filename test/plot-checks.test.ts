import { describe, expect, it } from "vitest";
import { checkPlot, checkPlots } from "../src/checks";
import { polygonAreasHa, truncate6 } from "../src/geo";
import { DOCS } from "../src/rules";
import type { Plot } from "../src/types";
import { plot, squareHa, withMock } from "./helpers";

const rulesOf = (p: Plot) => {
  const r = checkPlot(p);
  return r.ok ? [] : r.issues.map((i) => i.rule);
};

describe("area limits", () => {
  it("rejects a 0.005 ha polygon locally and cites the small-plots doc", () => {
    const tiny = squareHa(-45.2, -15.8, 0.005);
    expect(polygonAreasHa(tiny)[0]).toBeCloseTo(0.005, 3);
    const result = checkPlot(plot("TINY", tiny, { countryCode: "BR" }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0].rule).toBe("min-area");
    expect(result.issues[0].message).toContain("below the 0.01 ha minimum");
    expect(result.issues[0].message).toContain(DOCS.smallPlots);
  });

  it("accepts a polygon just above 0.01 ha", () => {
    expect(rulesOf(plot("SMALL-OK", squareHa(-45.2, -15.8, 0.011)))).toEqual([]);
  });

  it("passes a 15,000 ha polygon in DE but fails it in BR", () => {
    const big = squareHa(10, 51, 15_000);
    expect(polygonAreasHa(big)[0]).toBeCloseTo(15_000, -1);
    expect(rulesOf(plot("BIG", big, { countryCode: "DE" }))).toEqual([]);
    const br = checkPlot(plot("BIG", big, { countryCode: "BR" }));
    expect(br.ok).toBe(false);
    if (!br.ok) expect(br.issues[0].message).toContain(DOCS.areaLimit);
  });

  it("applies the 12,000 ha limit in each of BR, CD, ID, NG and VN, and when countryCode is missing", () => {
    const big = squareHa(10, 0, 15_000);
    for (const countryCode of ["BR", "CD", "ID", "NG", "VN", undefined]) {
      expect(rulesOf(plot("BIG", big, { countryCode }))).toEqual(["max-area"]);
    }
  });

  it("rejects anything above 20,000 ha everywhere", () => {
    expect(rulesOf(plot("HUGE", squareHa(10, 51, 21_000), { countryCode: "DE" }))).toEqual(["max-area"]);
  });

  it("checks each polygon of a MultiPolygon on its own", () => {
    const a = squareHa(-50, -10, 10_000).coordinates;
    const b = squareHa(-49, -10, 10_000).coordinates;
    // 20,000 ha in total, but each part is under the 12,000 ha BR limit
    expect(rulesOf(plot("MULTI", { type: "MultiPolygon", coordinates: [a, b] }, { countryCode: "BR" }))).toEqual([]);
    const tooBig = squareHa(-48, -10, 13_000).coordinates;
    expect(rulesOf(plot("MULTI", { type: "MultiPolygon", coordinates: [a, tooBig] }, { countryCode: "BR" }))).toEqual(["max-area"]);
  });

  it("does not apply area limits to a Point", () => {
    expect(rulesOf(plot("POINT", { type: "Point", coordinates: [-5.55, 6.85] }))).toEqual([]);
  });
});

describe("geometry rules", () => {
  it("needs exactly one feature per geoJson", () => {
    const p = plot("TWO", squareHa(0, 0, 1));
    p.geoJson.features.push(p.geoJson.features[0]);
    expect(rulesOf(p)).toEqual(["one-feature"]);
  });

  it("allows only Point, Polygon and MultiPolygon", () => {
    expect(rulesOf(plot("LINE", { type: "LineString", coordinates: [[0, 0], [0.01, 0]] }))).toEqual(["geometry-type"]);
    expect(rulesOf(plot("MP", { type: "MultiPoint", coordinates: [[0, 0], [0.01, 0]] }))).toEqual(["geometry-type"]);
  });

  it("rejects open rings and rings with fewer than 4 positions", () => {
    const open = squareHa(0, 0, 1);
    open.coordinates[0].pop();
    expect(rulesOf(plot("OPEN", open))).toEqual(["closed-ring"]);
    expect(rulesOf(plot("TRI", { type: "Polygon", coordinates: [[[0, 0], [0.01, 0], [0, 0]]] }))).toEqual(["closed-ring"]);
  });

  it("rejects coordinates that are not [longitude, latitude] numbers in range", () => {
    expect(rulesOf(plot("SWAPPED", { type: "Point", coordinates: [6.85, -185.55] }))).toEqual(["coordinates"]);
  });
});

describe("6-decimal truncation (EU)", () => {
  it("truncates instead of rounding, without float drift", () => {
    expect(truncate6(-45.1234569)).toBe(-45.123456);
    expect(truncate6(0.1234567)).toBe(0.123456);
    expect(truncate6(1.000001)).toBe(1.000001);
    expect(truncate6(12)).toBe(12);
    expect(truncate6(1e-7)).toBe(0);
  });

  it("returns the truncated geometry, and checks the ring after truncation", () => {
    const ring = [[-45.1234561, -15.7], [-45.1, -15.7], [-45.1, -15.69], [-45.1234569, -15.7]];
    const result = checkPlot(plot("TRUNC", { type: "Polygon", coordinates: [ring] }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.plot.geoJson.features[0].geometry).toEqual({
        type: "Polygon",
        coordinates: [[[-45.123456, -15.7], [-45.1, -15.7], [-45.1, -15.69], [-45.123456, -15.7]]],
      });
    }
  });
});

describe("plot fields", () => {
  it("needs a supplierPlotId string, one valid commodity, and species names for wood", () => {
    const square = squareHa(0, 0, 1);
    expect(rulesOf(plot("", square))).toEqual(["plot-id"]);
    expect(rulesOf(plot("X", square, { eudrCommodityCode: "tea" as never }))).toEqual(["commodity"]);
    expect(rulesOf(plot("W", square, { eudrCommodityCode: "wood" }))).toEqual(["wood-names"]);
    expect(rulesOf(plot("W", square, { eudrCommodityCode: "wood", scientificProductNames: ["ACCM"] }))).toEqual([]);
  });

  it("holds back every copy of a duplicated supplierPlotId", () => {
    const { accepted, heldBack } = checkPlots([plot("A", squareHa(0, 0, 1)), plot("A", squareHa(1, 0, 1)), plot("B", squareHa(2, 0, 1))]);
    expect(accepted.map((p) => p.supplierPlotId)).toEqual(["B"]);
    expect(heldBack.map((h) => [h.id, h.issues[0].rule])).toEqual([["A", "plot-id-unique"], ["A", "plot-id-unique"]]);
  });
});

describe("mock agrees with the documented server-side checks", () => {
  it("answers a duplicated supplierPlotId with HTTP 400", async () => {
    const { mock } = await withMock();
    const res = await fetch(`${mock.url}/api_v1_eudrsupplier_plot`, {
      method: "POST",
      headers: { Authorization: "Basic t", "x-osapiens-account-id": "a", "Content-Type": "application/json" },
      body: JSON.stringify([plot("A", squareHa(0, 0, 1)), plot("A", squareHa(1, 0, 1))]),
    });
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("supplierPlotId must be unique: A");
  });
});
