// Starts the local mock, submits fixtures/simulated-plots.json and prints what was sent,
// what was held back locally and why, and how the batches were split into requests.

import { readFile } from "node:fs/promises";
import { sampleInfoRequests, startMockServer } from "../mock/server";
import { SupplierApiClient, submit, type Batch, type HeldBack, type ItemResult, type Plot } from "../src";

const fixture: { note: string; plots: Plot[]; batches: Batch[] } = JSON.parse(
  await readFile(new URL("../fixtures/simulated-plots.json", import.meta.url), "utf8"),
);
const mock = await startMockServer({ infoRequests: sampleInfoRequests(60) });
const client = new SupplierApiClient({ baseUrl: mock.url, apiToken: "mock-token", accountId: "mock-account" });

const outcome = (r: ItemResult) => (r.ok ? `success: ${r.message}` : `error ${r.errorCode} (${r.meaning}): ${r.message}`);
const printHeldBack = (list: HeldBack[]) => {
  for (const h of list) for (const i of h.issues) console.log(`  ${h.id.padEnd(18)} [${i.rule}] ${i.message}`);
};

try {
  console.log(`fixtures/simulated-plots.json: ${fixture.note}`);
  console.log(`Mock server at ${mock.url} (built from the public developer guide, not the real API)\n`);

  const report = await submit(client, fixture.plots, fixture.batches);

  console.log(`PLOTS: ${fixture.plots.length} in fixture, ${report.plotsSent.length} sent in 1 request, ${report.plotsHeldBack.length} held back locally`);
  for (const { plot, result } of report.plotsSent) console.log(`  ${plot.supplierPlotId.padEnd(18)} ${outcome(result)}`);
  const before = fixture.plots[0].geoJson.features[0].geometry;
  const after = report.plotsSent[0].plot.geoJson.features[0].geometry;
  if (before.type === "Polygon" && after.type === "Polygon") {
    console.log(`  ${fixture.plots[0].supplierPlotId} first vertex ${before.coordinates[0][0]} was sent as ${after.coordinates[0][0]} (truncated to 6 decimals)`);
  }
  console.log("Held back:");
  printHeldBack(report.plotsHeldBack);

  const sentBatches = report.batchRequests.reduce((n, r) => n + r.supplierBatchIds.length, 0);
  console.log(
    `\nBATCHES: ${fixture.batches.length} in fixture, ${sentBatches} sent in ${report.batchRequests.length} requests (max 10 per request), ${report.batchesHeldBack.length} held back locally`,
  );
  report.batchRequests.forEach((req, n) => {
    const ids = req.supplierBatchIds;
    const failed = req.results.filter((r) => !r.ok);
    console.log(`  request ${n + 1}: ${ids.length} batches (${ids[0]} .. ${ids.at(-1)}), ${ids.length - failed.length} success, ${failed.length} error`);
    for (const r of failed) console.log(`    ${r.referenceId.padEnd(16)} ${outcome(r)}`);
  });
  console.log("Held back:");
  printHeldBack(report.batchesHeldBack);

  const requests = await client.listInfoRequests();
  const pages = mock.requests.filter((r) => r.path.includes("inforequest_list")).map((r) => r.path.split("page=")[1]);
  console.log(`\nINFORMATION REQUESTS (sample data in the mock): ${requests.length} listed from pages ${pages.join(", ")}, stopped at hasMore=false`);
  const first = requests[0];
  const answer = (itemKey: string) =>
    client.respondToInfoRequest({
      informationRequestKey: first.informationRequestKey,
      items: [{ itemKey, supplierBatchId: "SIM-BATCH-01", quantityDelivered: 1000, poItemCompleted: true }],
    });
  console.log(`  respond to ${first.informationRequestKey} item "00010": ${outcome(await answer("00010"))}`);
  console.log(`  respond to ${first.informationRequestKey} item "10":    ${outcome(await answer("10"))}`);
} finally {
  await mock.close();
}
