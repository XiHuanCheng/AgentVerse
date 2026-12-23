import { expect, it } from "vitest";
import { parseAmazonImport, productUrl } from "./amazonImport";
import { hasForeignPrice, normalizeAmazonPrices } from "./amazonPricing";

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

it("recomputes foreign prices from the source quote without trusting a stale price or changing the input", () => {
  const { samples } = parseAmazonImport({ version: 1, items: [
    { ...row, site: "JP", url: productUrl("JP", asin), currency: "USD", sourcePrice: 8.71 },
    { ...row, currency: "JPY", sourcePrice: 2170 },
  ] });
  expect(samples.every(hasForeignPrice)).toBe(true);
  expect(samples.map(s => s.price)).toEqual([undefined, undefined]);
  const quoted = normalizeAmazonPrices(samples, 150);
  expect(quoted.map(s => s.price)).toEqual([1307, 14.47]);
  expect(normalizeAmazonPrices(quoted, 160).map(s => s.price)).toEqual([1394, 13.56]);
  for (const rate of [undefined, 0, -3, Infinity, NaN]) {
    expect(normalizeAmazonPrices(quoted, rate)).toEqual(samples);
  }
  expect(samples[0]).toMatchObject({ sourcePrice: 8.71, currency: "USD" });
  expect(samples[0].price).toBeUndefined();
});

it("preserves native and legacy price-only rows with or without a rate", () => {
  const { samples } = parseAmazonImport({ version: 1, items: [
    row,
    { ...row, site: "JP", url: productUrl("JP", asin), sourcePrice: 2180, currency: "JPY" },
  ] });
  expect(samples.some(hasForeignPrice)).toBe(false);
  expect(samples.map(s => s.price)).toEqual([24, 2180]);
  expect(normalizeAmazonPrices(samples, 155)).toEqual(samples);
});

it("merges the newest available quote as a unit, even if the most recent page has no price", () => {
  const newer = { ...row, price: undefined, sourcePrice: 2600, currency: "JPY", capturedAt: "2026-01-04T00:00:00Z" };
  const newest = { ...row, price: undefined, capturedAt: "2026-01-05T00:00:00Z", bullets: ["Coir"] };
  for (const items of [[row, newer, newest], [newest, row, newer]]) {
    const { samples } = parseAmazonImport({ version: 1, items });
    expect(samples[0]).toMatchObject({ sourcePrice: 2600, currency: "JPY", bullets: ["Coir"] });
    expect(samples[0].price).toBeUndefined();
  }
  const legacy = parseAmazonImport({ version: 1, items: [newer, { ...newest, price: 18.5 }] });
  expect(legacy.samples[0].price).toBe(18.5);
  expect(legacy.samples[0].currency).toBeUndefined();
  expect(legacy.samples[0].sourcePrice).toBeUndefined();
});

it("rejects incomplete or invalid quotes rather than interpreting them as legacy native prices", () => {
  const result = parseAmazonImport({ version: 1, items: [
    { ...row, currency: "JPY" }, { ...row, sourcePrice: 20 },
    { ...row, currency: "EUR", sourcePrice: 20 }, { ...row, currency: "USD", sourcePrice: -1 }, row,
  ] });
  expect(result.rejected).toBe(4);
  expect(result.samples.map(s => s.price)).toEqual([24]);
});
