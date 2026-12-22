import { area } from "@turf/area";
import type { MultiPolygon, Point, Polygon, Position } from "geojson";

export type PlotGeometry = Point | Polygon | MultiPolygon;

/**
 * Cut a coordinate to 6 decimals without rounding, as the EU information system does.
 * Works on the decimal string, because Math.trunc(x * 1e6) / 1e6 loses a digit on values
 * like 1.000001 (x * 1e6 is 1000000.9999999999).
 */
export function truncate6(value: number): number {
  if (Math.abs(value) < 1e-6) return 0; // String() would use exponent notation here
  const [whole, fraction = ""] = String(value).split(".");
  return Number(`${whole}.${fraction.slice(0, 6) || "0"}`);
}

const truncatePosition = (p: Position): Position => p.map(truncate6);
const truncateRings = (rings: Position[][]) => rings.map((ring) => ring.map(truncatePosition));

export function truncateGeometry(g: PlotGeometry): PlotGeometry {
  if (g.type === "Point") return { type: "Point", coordinates: truncatePosition(g.coordinates) };
  if (g.type === "Polygon") return { type: "Polygon", coordinates: truncateRings(g.coordinates) };
  return { type: "MultiPolygon", coordinates: g.coordinates.map(truncateRings) };
}

/** Polygons of a Polygon or MultiPolygon, one list of rings each. */
export function polygonsOf(g: Polygon | MultiPolygon): Position[][][] {
  return g.type === "Polygon" ? [g.coordinates] : g.coordinates;
}

/** Geodesic area of each polygon in hectares (holes subtracted), via @turf/area. */
export function polygonAreasHa(g: Polygon | MultiPolygon): number[] {
  return polygonsOf(g).map((coordinates) => area({ type: "Polygon", coordinates }) / 10_000);
}
