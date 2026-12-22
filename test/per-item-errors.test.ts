// The Supplier API reports rejected items inside an HTTP 200 response. These tests check that
// the client turns each documented errorCode into a typed failure instead of a success.

import { describe, expect, it } from "vitest";
import { SupplierApiClient, SupplierApiError } from "../src/client";
import { batch, plot, squareHa, withMock } from "./helpers";

describe("per-item errors inside HTTP 200", () => {
  it("201: returns a typed failure for the bad batch and success for the good one", async () => {
    const { mock, client } = await withMock();
    await client.upsertPlots([plot("P1", squareHa(0, 0, 1))]);

    const [request] = await client.upsertBatches([batch("GOOD", "P1"), batch("BAD-DATE", "P1", { validTillDate: "not a date" })]);

    expect(mock.requests.at(-1)?.status).toBe(200);
    expect(request.results[0]).toMatchObject({ ok: true, referenceId: "GOOD" });
    expect(request.results[1]).toEqual({
      ok: false,
      errorCode: 201,
      meaning: "Request or field is invalid",
      message: "validTillDate is invalid.",
      referenceId: "BAD-DATE",
      requestItemIndex: 1,
    });
  });

  it("104: a batch that references an unknown plot", async () => {
    const { client } = await withMock();
    const [request] = await client.upsertBatches([batch("B1", "NOT-CREATED")]);
    expect(request.results[0]).toMatchObject({ ok: false, errorCode: 104, message: "supplierPlotId NOT-CREATED not found." });
  });

  it("103: a plot the server rejects (sent without the local pre-check)", async () => {
    const { client } = await withMock();
    const [result] = await client.upsertPlots([plot("TINY", squareHa(0, 0, 0.005))]);
    expect(result).toMatchObject({ ok: false, errorCode: 103, meaning: "Content of the item is invalid" });
  });

  it("201 and 7000 on the information request response", async () => {
    const { client } = await withMock();
    const [request] = await client.listInfoRequests();
    const key = request.informationRequestKey;

    const wrongKey = await client.respondToInfoRequest({ informationRequestKey: key, items: [{ itemKey: "00010", supplierBatchId: "B" }] });
    expect(wrongKey).toMatchObject({ ok: false, errorCode: 201, message: "Item with key 00010 not found in information request" });

    const references = Array.from({ length: 6 }, (_, i) => ({ documentType: 99 as const, documentId: `D${i}` }));
    const tooMany = await client.respondToInfoRequest({
      informationRequestKey: key,
      items: [{ itemKey: "10", ddsReferenceNumber: "25DEHVMJ221758", ddsVerificationNumber: "18IBHNO1", references }],
    });
    expect(tooMany).toMatchObject({ ok: false, errorCode: 7000, message: "Maximum number of references exceeded. Limit is 5." });
  });

  it("102: a missing account header is an HTTP 401 error, not an item result", async () => {
    const { mock } = await withMock();
    const client = new SupplierApiClient({ baseUrl: mock.url, apiToken: "t", accountId: "" });
    const error = await client.upsertPlots([plot("P1", squareHa(0, 0, 1))]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SupplierApiError);
    expect(error).toMatchObject({ status: 401 });
    expect(JSON.parse((error as SupplierApiError).body)).toMatchObject({ errorCode: 102, message: "Unauthorized" });
  });

  it("throws on an errorCode the guide does not document instead of guessing", async () => {
    const fakeFetch = async () =>
      new Response(JSON.stringify([{ statusCode: "error", errorCode: 999, message: "?", referenceId: "P1", requestItemIndex: 0 }]));
    const client = new SupplierApiClient({ baseUrl: "http://unused", apiToken: "t", accountId: "a", fetch: fakeFetch });
    await expect(client.upsertPlots([plot("P1", squareHa(0, 0, 1))])).rejects.toThrow("undocumented errorCode 999");
  });
});
