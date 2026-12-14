import { expect, it } from "vitest";
import { catalog, channels, recommendations } from "./data";
import { candidates, tierLabel } from "./selection";
import type { Translate } from "./types";

const zh: Translate = text => text;
const en: Translate = (_, text) => text;
const products = catalog(zh);
const picks = candidates(products, zh);

it("splits the catalog into 24 distinct, unpublished SKUs without duplicating a listing target", () => {
  const existing = recommendations(products, zh);
  expect(picks).toHaveLength(24);
  expect(new Set(picks.map(p => p.id)).size).toBe(picks.length);
  expect(new Set(picks.map(p => p.sku)).size).toBe(picks.length);
  for (const product of products) {
    const pair = picks.filter(p => p.productId === product.id);
    expect(pair).toHaveLength(2);
    expect(pair[0].spec).not.toBe(pair[1].spec);
    expect(pair[0].channel).not.toBe(pair[1].channel);
    expect(pair[0].market).not.toBe(pair[1].market);
    expect(pair[0].stock + pair[1].stock).toBe(product.stock);
    for (const p of pair) {
      expect(p.id).toBe(`pick-${product.id}-${p.language}`);
      expect(p.point).toContain(p.spec);
      expect(p.point).toContain(product.sellingPoint);
      expect(p.stage).toBe("pending");
      expect(p.assetIds).toEqual([]);
      expect(existing.some(s => s.productId === p.productId && s.channel === p.channel && s.market === p.market)).toBe(false);
    }
  }
});

it("ranks by score, applies tier cutoffs and responds to stock changes", () => {
  const scores = picks.map(p => p.score);
  expect(scores).toEqual([...scores].sort((a, b) => b - a));
  for (const p of picks) {
    expect([p.score, p.sales, p.growth, p.margin, p.stock].every(Number.isInteger)).toBe(true);
    expect(p.score).toBeGreaterThanOrEqual(0);
    expect(p.score).toBeLessThanOrEqual(100);
    expect(p.tier).toBe(p.score >= 80 ? "A" : p.score >= 60 ? "B" : "C");
    expect(p.reason).toBeTruthy();
  }
  for (const tier of ["A", "B", "C"]) expect(picks.filter(p => p.tier === tier)).toHaveLength(8);
  const rug = products.find(p => p.id === "rug")!;
  const thai = picks.find(p => p.id === "pick-rug-th")!;
  expect(thai.score).toBe(97);
  const depleted = candidates([{ ...rug, stock: 0 }], zh).find(p => p.id === thai.id)!;
  expect(depleted.score).toBe(thai.score - 15);
  expect(depleted.reason).toContain("补货");
});

it("keeps SKU identities, prices, offers and rankings stable across UI locales", () => {
  const english = candidates(catalog(en), en);
  const currencies = { ja: "¥", en: "$", vi: "₫", th: "฿" };
  for (const channel of channels) expect(picks.filter(p => p.channel === channel)).toHaveLength(4);
  for (const lang of Object.keys(currencies)) expect(picks.filter(p => p.language === lang)).toHaveLength(6);
  picks.forEach(({ id, sku, tier, score, price, language, offer, market, reason }, i) => {
    expect(price.startsWith(currencies[language])).toBe(true);
    expect(english[i]).toMatchObject({ id, sku, tier, score, price, language, offer });
    expect(english[i].market).not.toBe(market);
    expect(english[i].reason).not.toBe(reason);
    expect(tierLabel(tier, zh)).not.toBe(tierLabel(tier, en));
  });
});
