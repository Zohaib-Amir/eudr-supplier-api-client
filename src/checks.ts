import type { Geometry, Position } from "geojson";
import { polygonAreasHa, polygonsOf, truncateGeometry, type PlotGeometry } from "./geo";
import { issue, type Issue } from "./rules";
import { COMMODITY_CODES, type Batch, type Plot } from "./types";

export const MIN_AREA_HA = 0.01;
export const MAX_AREA_HA = 20_000;
export const REDUCED_MAX_AREA_HA = 12_000;
export const REDUCED_LIMIT_COUNTRIES = ["BR", "CD", "ID", "NG", "VN"];
export const MAX_BATCHES_PER_REQUEST = 10;
export const MAX_REFERENCES_PER_BATCH = 10;
export const MAX_PLOTS_PER_BATCH = 9_999; // "fewer than 10,000"

export interface HeldBack {
  id: string;
  issues: Issue[];
}

export type PlotCheck = { ok: true; plot: Plot } | { ok: false; issues: Issue[] };

const isPosition = (p: unknown): p is Position =>
  Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const isRings = (r: unknown): r is Position[][] =>
  Array.isArray(r) && r.length > 0 && r.every((ring) => Array.isArray(ring) && ring.every(isPosition));

function shapeIssues(g: Geometry | undefined): Issue[] {
  if (g?.type !== "Point" && g?.type !== "Polygon" && g?.type !== "MultiPolygon") {
    return [issue("geometry-type", `geometry type ${g?.type ?? "(missing)"} is not Point, Polygon or MultiPolygon`)];
  }
  const c: unknown = g.coordinates;
  const valid =
    g.type === "Point" ? isPosition(c) : g.type === "Polygon" ? isRings(c) : Array.isArray(c) && c.length > 0 && c.every(isRings);
  return valid ? [] : [issue("coordinates", "coordinates must be [longitude, latitude] numbers within ±180 / ±90")];
}

function ringAndAreaIssues(g: PlotGeometry, countryCode?: string): Issue[] {
  if (g.type === "Point") return []; // the area rules apply to polygons; a point carries no area
  const issues: Issue[] = [];
  polygonsOf(g).forEach((rings, p) =>
    rings.forEach((ring, r) => {
      const [first, last] = [ring[0], ring[ring.length - 1]];
      if (ring.length < 4 || first[0] !== last[0] || first[1] !== last[1]) {
        issues.push(issue("closed-ring", `polygon ${p + 1} ring ${r + 1} is not closed (first and last coordinate differ or fewer than 4 positions)`));
      }
    }),
  );
  if (issues.length) return issues;

  // Without a countryCode the API detects the country itself, so assume the stricter limit.
  const max = countryCode && !REDUCED_LIMIT_COUNTRIES.includes(countryCode) ? MAX_AREA_HA : REDUCED_MAX_AREA_HA;
  polygonAreasHa(g).forEach((ha, p) => {
    if (ha < MIN_AREA_HA) {
      issues.push(issue("min-area", `polygon ${p + 1} is ${ha.toFixed(4)} ha, below the ${MIN_AREA_HA} ha minimum`));
    }
    if (ha > max) {
      const where = countryCode ? `in ${countryCode}` : "without a countryCode";
      issues.push(issue("max-area", `polygon ${p + 1} is ${Math.round(ha)} ha, above the ${max} ha limit ${where}`));
    }
  });
  return issues;
}

/** Check one plot. On success the returned plot has its coordinates truncated to 6 decimals. */
export function checkPlot(plot: Plot): PlotCheck {
  const issues: Issue[] = [];
  if (typeof plot.supplierPlotId !== "string" || plot.supplierPlotId.trim() === "") {
    issues.push(issue("plot-id", "supplierPlotId must be a non-empty string"));
  }
  if (!COMMODITY_CODES.includes(plot.eudrCommodityCode)) {
    issues.push(issue("commodity", `eudrCommodityCode must be exactly one of ${COMMODITY_CODES.join(", ")}`));
  }
  if (plot.eudrCommodityCode === "wood" && !plot.scientificProductNames?.length) {
    issues.push(issue("wood-names", "wood plots need scientificProductNames"));
  }
  const features = plot.geoJson?.type === "FeatureCollection" ? plot.geoJson.features : undefined;
  if (!Array.isArray(features) || features.length !== 1) {
    issues.push(issue("one-feature", `geoJson must be a FeatureCollection with exactly 1 feature, got ${features?.length ?? 0}`));
    return { ok: false, issues };
  }
  const shape = shapeIssues(features[0].geometry);
  if (shape.length) return { ok: false, issues: [...issues, ...shape] };

  const geometry = truncateGeometry(features[0].geometry as PlotGeometry);
  issues.push(...ringAndAreaIssues(geometry, plot.countryCode));
  if (issues.length) return { ok: false, issues };
  return { ok: true, plot: { ...plot, geoJson: { type: "FeatureCollection", features: [{ type: "Feature", geometry }] } } };
}

/** Check a list of plots for one request. Every copy of a duplicated supplierPlotId is held back. */
export function checkPlots(plots: Plot[]): { accepted: Plot[]; heldBack: HeldBack[] } {
  const counts = new Map<string, number>();
  for (const p of plots) counts.set(p.supplierPlotId, (counts.get(p.supplierPlotId) ?? 0) + 1);

  const accepted: Plot[] = [];
  const heldBack: HeldBack[] = [];
  for (const plot of plots) {
    const id = String(plot.supplierPlotId);
    const result = checkPlot(plot);
    const issues = result.ok ? [] : result.issues;
    if ((counts.get(plot.supplierPlotId) ?? 0) > 1) {
      issues.push(issue("plot-id-unique", `supplierPlotId ${id} appears more than once in this request`));
    }
    if (result.ok && issues.length === 0) accepted.push(result.plot);
    else heldBack.push({ id, issues });
  }
  return { accepted, heldBack };
}

export function checkBatch(batch: Batch): Issue[] {
  const issues: Issue[] = [];
  if (typeof batch.supplierBatchId !== "string" || batch.supplierBatchId === "") {
    issues.push(issue("batch-id", "supplierBatchId must be a non-empty string"));
  }
  if (!batch.plotAssignment?.length && !batch.ddsList?.length) {
    issues.push(issue("batch-content", "plotAssignment or ddsList must be set"));
  }
  for (const dds of batch.ddsList ?? []) {
    if (dds.euDdsId?.length !== 14 || dds.euDdsVerificationCode?.length !== 8) {
      issues.push(issue("dds-format", `DDS ${dds.euDdsId} needs a 14-character euDdsId and an 8-character euDdsVerificationCode`));
    }
  }
  const references = batch.references ?? [];
  if (references.length > MAX_REFERENCES_PER_BATCH) {
    issues.push(issue("batch-references", `${references.length} references, the limit is ${MAX_REFERENCES_PER_BATCH} per batch`));
  }
  if (references.some((r) => r.documentType !== 99)) {
    issues.push(issue("document-type", "references must use documentType 99"));
  }
  const plotCount = batch.plotAssignment?.length ?? 0;
  if (plotCount > MAX_PLOTS_PER_BATCH) {
    issues.push(issue("plots-per-batch", `${plotCount} plots, a batch must hold fewer than 10,000`));
  }
  return issues;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}
