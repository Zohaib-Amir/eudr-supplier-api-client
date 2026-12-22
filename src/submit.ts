import { checkBatch, checkPlots, type HeldBack } from "./checks";
import type { BatchRequestResult, ItemResult, SupplierApiClient } from "./client";
import type { Batch, Plot } from "./types";

export interface SubmitReport {
  plotsSent: { plot: Plot; result: ItemResult }[];
  plotsHeldBack: HeldBack[];
  batchesHeldBack: HeldBack[];
  batchRequests: BatchRequestResult[];
}

/**
 * Check plots and batches locally, send what passes (plots first, so batches can reference
 * them), and report what was sent, what was held back and why, and how batches were chunked.
 */
export async function submit(client: SupplierApiClient, plots: Plot[], batches: Batch[]): Promise<SubmitReport> {
  const { accepted, heldBack: plotsHeldBack } = checkPlots(plots);
  const plotResults = accepted.length ? await client.upsertPlots(accepted) : [];
  const byIndex = new Map(plotResults.map((r) => [r.requestItemIndex, r]));
  const plotsSent = accepted.map((plot, i) => {
    const result = byIndex.get(i);
    if (!result) throw new Error(`no result for plot ${plot.supplierPlotId} (requestItemIndex ${i})`);
    return { plot, result };
  });

  const batchesHeldBack: HeldBack[] = [];
  const toSend: Batch[] = [];
  for (const batch of batches) {
    const issues = checkBatch(batch);
    if (issues.length) batchesHeldBack.push({ id: String(batch.supplierBatchId), issues });
    else toSend.push(batch);
  }
  const batchRequests = toSend.length ? await client.upsertBatches(toSend) : [];
  return { plotsSent, plotsHeldBack, batchesHeldBack, batchRequests };
}
