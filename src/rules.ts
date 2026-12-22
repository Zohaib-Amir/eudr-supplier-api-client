// Every local check and the public document it implements. RULES.md quotes the exact line
// for each id; test/rules-doc.test.ts fails if an id or URL is missing from RULES.md.

export const DOCS = {
  guide: "https://docs.osapiens.com/supplier-portal/docs/en/supplier-api-developer-guide",
  smallPlots: "https://docs.osapiens.com/supplier-portal/docs/anleitung-f%C3%BCr-kleine-grundst%C3%BCcke",
  areaLimit:
    "https://docs.osapiens.com/supplier-portal/docs/grundst%C3%BCcke-%C3%BCber-dem-maximalen-fl%C3%A4chenlimit-hochladen",
  plotsPerBatch:
    "https://docs.osapiens.com/supplier-portal/docs/verwaltung-von-chargen-mit-mehr-als-10000-grundst%C3%BCcken",
  euGeoJson:
    "https://acceptance.eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/geojson-description.html",
  euValidation:
    "https://acceptance.eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/validation-rules.html",
} as const;

export type Source = "osapiens" | "EU";

export const RULES = {
  "plot-id": { source: "osapiens", url: DOCS.guide },
  "plot-id-unique": { source: "osapiens", url: DOCS.guide },
  commodity: { source: "osapiens", url: DOCS.guide },
  "wood-names": { source: "osapiens", url: DOCS.guide },
  "one-feature": { source: "osapiens", url: DOCS.guide },
  "geometry-type": { source: "osapiens", url: DOCS.guide },
  coordinates: { source: "EU", url: DOCS.euGeoJson },
  "truncate-6dp": { source: "EU", url: DOCS.euValidation },
  "closed-ring": { source: "osapiens", url: DOCS.guide },
  "min-area": { source: "osapiens", url: DOCS.smallPlots },
  "max-area": { source: "osapiens", url: DOCS.areaLimit },
  "batches-per-request": { source: "osapiens", url: DOCS.guide },
  "batch-id": { source: "osapiens", url: DOCS.guide },
  "batch-content": { source: "osapiens", url: DOCS.guide },
  "dds-format": { source: "osapiens", url: DOCS.guide },
  "batch-references": { source: "osapiens", url: DOCS.guide },
  "document-type": { source: "osapiens", url: DOCS.guide },
  "plots-per-batch": { source: "osapiens", url: DOCS.plotsPerBatch },
} as const satisfies Record<string, { source: Source; url: string }>;

export type RuleId = keyof typeof RULES;

export interface Issue {
  rule: RuleId;
  source: Source;
  url: string;
  message: string; // ends with the source and URL, so it can be logged as-is
}

export function issue(rule: RuleId, detail: string): Issue {
  const { source, url } = RULES[rule];
  return { rule, source, url, message: `${detail} (${source}: ${url})` };
}
