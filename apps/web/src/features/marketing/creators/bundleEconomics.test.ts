import { expect, it } from "vitest";
import { bundleActual, bundleForecast, bundleRate } from "./bundleEconomics";
import type { Pair } from "./bundles";
import { creators } from "./campaign";
import { pricing } from "./economics";

const jamie = creators.find(c => c.id === "jamie")!;
const pair: Pair = ["wagon", "throw"];

it("attributes one post across two products, charges one fixed fee and ships two samples", () => {
  const rate = bundleRate(jamie, pair);
  expect(rate).toBe(13);
  const post = bundleActual(jamie, pair, 800, rate, 1);
  expect(post).toMatchObject({
    orders: 50, returns: 3, clicks: 1250, views: 40000, strength: 91, sample: 50,
    fees: [400, 400], revenue: 3499.5, refunds: 219.97, commission: 426.34, totalCost: 2836.11, profit: 443.42,
  });
  expect(post.parts[0]).toMatchObject({ orders: 30, returns: 2, sample: 35, commission: 327.56, profit: 545.98 });
  expect(post.parts[1]).toMatchObject({ orders: 20, returns: 1, sample: 15, commission: 98.78, profit: -102.56 });
});

it("uses pre-campaign evidence for estimates and applies one signed rate to both products", () => {
  const plan = bundleForecast(jamie, pair, 800.01, 13);
  expect(plan.orders).toBe(Math.round(plan.clicks * jamie.conversion / 100));
  expect(plan.orders).not.toBe(bundleActual(jamie, pair, 800.01, 13, 1).orders);
  expect(plan.fees).toEqual([400, 400.01]);
  for (const part of bundleActual(jamie, pair, 800, 0, 1).parts) expect(part.commission).toBe(0);
});

it("conserves orders, returns, cents and engagement for all creators across assortment changes", () => {
  for (const skus of [pair, ["chair", "pillow"], ["oak", "vase"]] as Pair[]) {
    for (const c of creators) {
      const rate = bundleRate(c, skus);
      for (const post of [bundleActual(c, skus, c.fee, rate, 1), bundleForecast(c, skus, c.fee, rate)]) {
        const [a, b] = post.parts;
        for (const key of ["orders", "returns", "views", "clicks", "likes", "shares", "comments", "commission", "profit"] as const) {
          expect(a[key] + b[key]).toBeCloseTo(post[key], 2);
        }
        post.parts.forEach((part, i) => {
          expect(part.returns).toBeLessThanOrEqual(part.orders);
          expect(part.revenue).toBeCloseTo(pricing[skus[i]].price * part.orders, 2);
          expect(part.sample).toBe(pricing[skus[i]].unit + pricing[skus[i]].delivery);
        });
        expect(post.totalCost).toBeCloseTo(c.fee + post.goods + post.platform + post.shipping + post.sample + post.commission, 2);
        expect(post.profit).toBeCloseTo(post.revenue - post.refunds - post.totalCost, 2);
      }
    }
  }
});
