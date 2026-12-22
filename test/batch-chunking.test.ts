import { describe, expect, it } from "vitest";
import { checkBatch } from "../src/checks";
import type { DocumentReference } from "../src/types";
import { batch, plot, squareHa, withMock } from "./helpers";

const refs = (n: number): DocumentReference[] => Array.from({ length: n }, (_, i) => ({ documentType: 99, documentId: `DOC-${i}` }));
const rulesOf = (b: Parameters<typeof checkBatch>[0]) => checkBatch(b).map((i) => i.rule);

describe("batch chunking", () => {
  it("sends 23 batches as requests of 10, 10 and 3", async () => {
    const { mock, client } = await withMock();
    await client.upsertPlots([plot("P1", squareHa(0, 0, 1))]);
    const batches = Array.from({ length: 23 }, (_, i) => batch(`B${i + 1}`, "P1"));

    const requests = await client.upsertBatches(batches);

    const posted = mock.requests.filter((r) => r.path.endsWith("_batch"));
    expect(posted.map((r) => (r.body as unknown[]).length)).toEqual([10, 10, 3]);
    expect(posted.every((r) => r.status === 200)).toBe(true);
    expect(requests.map((r) => r.supplierBatchIds.length)).toEqual([10, 10, 3]);
    expect(requests.flatMap((r) => r.results).every((r) => r.ok)).toBe(true);
  });

  it("is needed: the mock answers 11 batches in one request with HTTP 400, as the guide documents", async () => {
    const { mock } = await withMock();
    const res = await fetch(`${mock.url}/api_v1_eudrsupplier_batch`, {
      method: "POST",
      headers: { Authorization: "Basic t", "x-osapiens-account-id": "a", "Content-Type": "application/json" },
      body: JSON.stringify(Array.from({ length: 11 }, (_, i) => batch(`B${i}`, "P1"))),
    });
    expect(res.status).toBe(400);
  });
});

describe("batch pre-checks", () => {
  it("allows 10 references per batch and holds back 11", () => {
    expect(rulesOf(batch("B", "P", { references: refs(10) }))).toEqual([]);
    expect(rulesOf(batch("B", "P", { references: refs(11) }))).toEqual(["batch-references"]);
  });

  it("only allows documentType 99", () => {
    expect(rulesOf(batch("B", "P", { references: [{ documentType: 100 as 99, documentId: "X" }] }))).toEqual(["document-type"]);
  });

  it("needs a supplierBatchId and either plotAssignment or ddsList", () => {
    expect(rulesOf(batch("", "P"))).toEqual(["batch-id"]);
    expect(rulesOf({ supplierBatchId: "B" })).toEqual(["batch-content"]);
    expect(rulesOf({ supplierBatchId: "B", plotAssignment: [], ddsList: [] })).toEqual(["batch-content"]);
  });

  it("needs a 14-character euDdsId and an 8-character euDdsVerificationCode", () => {
    expect(rulesOf({ supplierBatchId: "B", ddsList: [{ euDdsId: "25DEHVMJ221758", euDdsVerificationCode: "18IBHNO1" }] })).toEqual([]);
    expect(rulesOf({ supplierBatchId: "B", ddsList: [{ euDdsId: "25DEHVMJ221758", euDdsVerificationCode: "18IBHNO" }] })).toEqual([
      "dds-format",
    ]);
  });

  it("keeps a batch under 10,000 plots", () => {
    const assignment = (n: number) => Array.from({ length: n }, (_, i) => ({ supplierPlotId: `P${i}`, harvestTimeframes: [] }));
    expect(rulesOf({ supplierBatchId: "B", plotAssignment: assignment(9_999) })).toEqual([]);
    expect(rulesOf({ supplierBatchId: "B", plotAssignment: assignment(10_000) })).toEqual(["plots-per-batch"]);
  });
});
