import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext } from "./config-api.js";
import { closeAmazonCollections } from "./modules/marketing/amazon-collection-route.js";

const path = "/api/v1/marketing/amazon-collections";
const owner = { userId: "tester", workspaceId: "shop" };
const jp = {
  asin: "B0GLGJMB2R", title: "バスマット", site: "JP", url: "https://www.amazon.co.jp/dp/B0GLGJMB2R",
  capturedAt: "2026-01-02T01:02:03Z", sourcePrice: 7.9, currency: "USD", rating: 3.8, reviewCount: 266,
  bullets: ["吸水"], positive: ["心地よい"], negative: ["乾きにくい"]
};
const us = { ...jp, site: "US", title: "Bath Mat", url: "https://www.amazon.com/dp/" + jp.asin };
const envelope = (...items: object[]) => ({ version: 1, items });

async function send(suffix = "", body?: unknown, user = owner, method = body ? "POST" : "GET") {
  const request = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
    method, url: path + suffix, headers: { "content-type": "application/json" }
  }) as IncomingMessage;
  const response = await handleConfigApiRequest(request, request.url!.split("?")[0]!, user as ConfigApiContext);
  return { status: response!.status, ...JSON.parse(JSON.stringify(response!.body)) };
}

it("reports a disconnected library and never acknowledges a SQLite or memory write", async () => {
  vi.stubEnv("AV_POSTGRES_URL", "");
  vi.stubEnv("AV_AMAZON_POSTGRES_URL", "");
  try {
    expect(await send("", envelope(jp))).toMatchObject({ status: 503, success: false });
    expect(await send()).toMatchObject({ status: 503, success: false });
  } finally { vi.unstubAllEnvs(); }
});

it("rejects missing owners, malformed IDs and unsupported methods before storage", async () => {
  expect((await send("", undefined, { ...owner, userId: "" })).status).toBe(403);
  expect((await send("/wrong")).status).toBe(400);
  expect((await send("", undefined, owner, "DELETE")).status).toBe(405);
});

it("validates input independently of the frontend and rejects malformed or excessive batches", async () => {
  vi.stubEnv("AV_AMAZON_POSTGRES_URL", "postgres://localhost:1/unused");
  try {
    for (const item of [{ ...jp, site: "US" }, { ...jp, asin: "DEMO-1" }, { ...jp, url: "javascript:void(0)" },
      { ...jp, title: "\0bad" }, { ...jp, sourcePrice: null }]) {
      expect((await send("", envelope(jp, item))).status).toBe(400);
    }
    expect((await send("", envelope(...Array(101).fill(jp)))).status).toBe(400);
    expect((await send("", { ...envelope(jp), padding: "x".repeat(2 ** 21) })).status).toBe(413);
    for (const query of ["?site=AU", "?offset=-1", "?q=" + "a".repeat(101)]) {
      expect((await send(query)).status).toBe(400);
    }
  } finally {
    await closeAmazonCollections();
    vi.unstubAllEnvs();
  }
});

// Opt in only with a real PostgreSQL test URL. Provision and drop a unique test schema.
const testUrl = process.env.TEST_AMAZON_POSTGRES_URL;
describe.runIf(testUrl)("Amazon collections on PostgreSQL", () => {
  const schema = "av_test_" + randomUUID().replaceAll("-", "");
  beforeAll(() => {
    vi.stubEnv("AV_PG_SCHEMA", schema);
    vi.stubEnv("AV_AMAZON_POSTGRES_URL", testUrl);
  });
  afterAll(async () => {
    await closeAmazonCollections();
    vi.unstubAllEnvs();
    const db = new Client({ connectionString: testUrl! });
    await db.connect();
    try { await db.query("DROP SCHEMA IF EXISTS " + schema + "_amz CASCADE"); }
    finally { await db.end(); }
  });

  it("archives both sites, survives a new pool, strips unknown fields and isolates owners", async () => {
    const input = envelope({ ...jp, price: 9999, url: jp.url + "?tag=ignore", extra: "discard" }, us);
    const saves = await Promise.all([send("", input), send("", input)]);
    expect(saves.map(r => r.data.created).sort()).toEqual([0, 2]);
    expect(saves.every(r => r.data.saved === 2)).toBe(true);
    await closeAmazonCollections();
    const list = await send("?site=JP&q=b0gl");
    expect(list.data.batches).toHaveLength(1);
    const summary = list.data.batches[0];
    expect(summary).toMatchObject({ site: "JP", title: jp.asin + " · " + jp.title, count: 1, withReviews: 1 });
    expect(summary.items).toBeUndefined();
    const suffix = "/" + summary.id;
    expect((await send(suffix)).data).toEqual(envelope(jp));
    for (const other of [{ ...owner, userId: "different" }, { ...owner, workspaceId: "different" }]) {
      expect((await send("", undefined, other)).data.batches).toHaveLength(0);
      expect((await send(suffix, undefined, other)).status).toBe(404);
    }
    const usa = (await send("?q=bath")).data.batches[0];
    const restored = (await send("/" + usa.id)).data;
    expect(restored.items[0].price).toBe(7.9);
    expect((await send("", restored)).data.created).toBe(0);
  });

  it("retains every distinct snapshot, deduplicates reordered rows, and searches beyond the first title", async () => {
    const user = { ...owner, userId: "history" };
    const extra = { ...jp, asin: "B012345678", url: "https://www.amazon.co.jp/dp/B012345678", title: "Stripe 20%" };
    expect((await send("", envelope(jp, extra), user)).data).toEqual({ saved: 2, created: 1 });
    expect((await send("", envelope(extra, jp), user)).data.created).toBe(0);
    const changed = { ...jp, sourcePrice: 8.71, negative: ["New"] };
    expect((await send("", envelope(changed, extra), user)).data.created).toBe(1);
    expect((await send("", envelope({ ...changed, capturedAt: "2026-01-03T00:00:00Z" }, extra), user)).data.created).toBe(1);
    const rows = (await send("?q=stripe%2020%25", undefined, user)).data.batches;
    expect(rows).toHaveLength(3);
    expect(rows[0].title).toBe(extra.asin + " · " + extra.title);
    expect((await send("/" + rows[2].id, undefined, user)).data.items[0]).toEqual(jp);
    expect((await send("/" + rows[0].id, undefined, user)).data.items[0]).toMatchObject({ sourcePrice: 8.71, negative: ["New"] });
    expect((await send("?q=_", undefined, user)).data.batches).toEqual([]);
  });

  it("pages history and accepts valid collector uploads over the default 1 MiB body limit", async () => {
    const user = { ...owner, userId: "pagination" };
    for (let n = 0; n < 21; n++) {
      const padding = n === 0 ? { bullets: Array.from({ length: 50 }, (_, i) => String(i) + "a".repeat(2500)) } : {};
      const items = Array.from({ length: 10 }, (_, i) => {
        const asin = "B12345678" + i;
        return { ...us, ...padding, asin, url: "https://www.amazon.com/dp/" + asin, reviewCount: n };
      });
      expect((await send("", envelope(...items), user)).data.saved).toBe(10);
    }
    const first = (await send("", undefined, user)).data;
    const last = (await send("?offset=20", undefined, user)).data;
    expect(first.batches).toHaveLength(20);
    expect(first.hasMore).toBe(true);
    expect(last.batches).toHaveLength(1);
    expect(last.hasMore).toBe(false);
    expect((await send("/" + last.batches[0].id, undefined, user)).data.items[0].bullets).toHaveLength(50);
  });
});
