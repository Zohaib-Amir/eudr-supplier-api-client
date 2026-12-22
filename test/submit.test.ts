// Runs the same submit() flow as `npm run demo`, on the same simulated fixture.

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { submit } from "../src/submit";
import type { Batch, Plot } from "../src/types";
import { withMock } from "./helpers";

const fixture: { plots: Plot[]; batches: Batch[] } = JSON.parse(
  readFileSync(new URL("../fixtures/simulated-plots.json", import.meta.url), "utf8"),
);

it("sends what passes, holds back the rest with a rule, and chunks batches 10 + 2", async () => {
  const { mock, client } = await withMock();
  const report = await submit(client, fixture.plots, fixture.batches);

  expect(report.plotsSent.map((s) => [s.plot.supplierPlotId, s.result.ok])).toEqual([
    ["SIM-BR-COFFEE-01", true],
    ["SIM-CI-COCOA-01", true],
    ["SIM-CM-WOOD-01", true],
  ]);
  expect(report.plotsHeldBack.map((h) => [h.id, h.issues.map((i) => i.rule).join()])).toEqual([
    ["SIM-BR-COFFEE-02", "min-area"],
    ["SIM-ID-PALM-01", "max-area"],
    ["SIM-VN-RUBBER-01", "closed-ring"],
    ["SIM-BR-SOYA-01", "geometry-type"],
    ["SIM-BR-WOOD-01", "wood-names"],
    ["SIM-GH-COCOA-01", "plot-id-unique"],
    ["SIM-GH-COCOA-01", "plot-id-unique"],
    ["SIM-GH-COCOA-02", "one-feature"],
  ]);

  expect(report.batchesHeldBack.map((h) => [h.id, h.issues[0].rule])).toEqual([
    ["SIM-BATCH-13", "batch-references"],
    ["SIM-BATCH-14", "dds-format"],
  ]);
  expect(report.batchRequests.map((r) => r.supplierBatchIds.length)).toEqual([10, 2]);
  const failed = report.batchRequests.flatMap((r) => r.results).filter((r) => !r.ok);
  expect(failed).toMatchObject([{ referenceId: "SIM-BATCH-12", errorCode: 104 }]);

  // what reached the mock: one plot request with 6-decimal coordinates, then two batch requests
  const posted = mock.requests.map((r) => r.path);
  expect(posted).toEqual(["/api_v1_eudrsupplier_plot", "/api_v1_eudrsupplier_batch", "/api_v1_eudrsupplier_batch"]);
  const sentCoords = JSON.stringify(mock.requests[0].body).match(/-?\d+\.\d+/g) ?? [];
  expect(sentCoords.every((c) => c.split(".")[1].length <= 6)).toBe(true);
});
