import { expect, it } from "vitest";
import { parseAmazonImport, productUrl } from "./amazonImport";

const asin = "B000000001";
const row = { site: "US", asin, title: "Doormat", price: 24, capturedAt: "2026-01-03T00:00:00Z",
  url: productUrl("US", asin) + "?ref=abc", positive: ["Removes dirt"], unexpected: "ignore" };

it("merges repeated pages within each site, keeps latest values and discards unknown fields", () => {
  const { samples, merged, rejected } = parseAmazonImport({ version: 1, items: [
    row, { ...row, price: 25, capturedAt: "2026-01-02T00:00:00Z", bullets: ["Coir"] },
    { ...row, site: "JP", url: productUrl("JP", asin), price: 2810 },
    { ...row, site: "JP" }, { ...row, url: "https://www.amazon.com.example.com/dp/" + asin }
  ] });
  expect({ merged, rejected }).toEqual({ merged: 1, rejected: 2 });
  expect(samples).toHaveLength(2);
  expect(samples[0]).toMatchObject({ price: 24, url: productUrl("US", asin), positive: ["Removes dirt"], bullets: ["Coir"] });
  expect(samples[0]).not.toHaveProperty("unexpected");
  expect(samples[1].price).toBe(2810);
});

it("rejects unrecognized schemas, empty or oversized batches and mismatched sources", () => {
  for (const payload of [{ version: 2, items: [row] }, { version: 1, items: [] },
    { version: 1, items: Array(101).fill(row) }, { version: 1, items: [{ ...row, url: "javascript:void(0)" }] },
    { version: 1, items: [{ ...row, asin: "B000000002" }] }]) {
    expect(() => parseAmazonImport(payload)).toThrow();
  }
});
