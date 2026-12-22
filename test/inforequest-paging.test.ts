import { describe, expect, it } from "vitest";
import { sampleInfoRequests } from "../mock/server";
import { SupplierApiClient } from "../src/client";
import { withMock } from "./helpers";

const listPages = (paths: string[]) => paths.filter((p) => p.includes("inforequest_list")).map((p) => p.split("page=")[1]);

describe("_inforequest_list paging", () => {
  it("follows page=1,2,3 and stops when hasMore is false", async () => {
    const { mock, client } = await withMock(sampleInfoRequests(120));
    const all = await client.listInfoRequests();
    expect(all).toHaveLength(120);
    expect(new Set(all.map((r) => r.informationRequestKey)).size).toBe(120);
    expect(listPages(mock.requests.map((r) => r.path))).toEqual(["1", "2", "3"]);
  });

  it("makes one call when the first page is the last (exactly 50 records)", async () => {
    const { mock, client } = await withMock(sampleInfoRequests(50));
    expect(await client.listInfoRequests()).toHaveLength(50);
    expect(listPages(mock.requests.map((r) => r.path))).toEqual(["1"]);
  });

  it("handles an empty list", async () => {
    const { client } = await withMock([]);
    expect(await client.listInfoRequests()).toEqual([]);
  });

  it("gives up after maxPages if the server never says hasMore: false", async () => {
    let calls = 0;
    const endless = async () => {
      calls++;
      return new Response(JSON.stringify({ currentPage: calls, hasMore: true, data: [] }));
    };
    const client = new SupplierApiClient({ baseUrl: "http://unused", apiToken: "t", accountId: "a", fetch: endless, maxPages: 5 });
    await expect(client.listInfoRequests()).rejects.toThrow("still hasMore after 5 pages");
    expect(calls).toBe(5);
  });
});
