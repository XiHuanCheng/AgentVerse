import { describe, expect, it } from "vitest";
import { rankCreators } from "./campaign";
import { defaultRate, forecast, performanceFor, pricing, settle } from "./economics";
import { matches } from "./videos";
import { configure, initial } from "./workflow";

describe("creator videos and post economics", () => {
  it.each(["wagon", "throw"] as const)("matches five distinct clips and uses pre-flight evidence for every %s creator", item => {
    const profiles = rankCreators(2000, "orders", item);
    const reels = new Set<string>();
    for (const row of profiles) {
      const clips = matches(row, item);
      expect(clips).toHaveLength(5);
      expect(new Set(clips.map(c => c.src)).size).toBe(5);
      expect(clips[0].previous).toBe(row.video);
      expect(clips.map(c => c.score)).toEqual(clips.map(c => c.score).sort((a, b) => b - a));
      clips.forEach(c => reels.add(c.src));
      const plan = forecast(row, item, row.fee, defaultRate(row, item));
      expect(plan.views).toBe(clips.map(c => c.views).sort((a,b) => a - b)[2]);
      expect(plan.orders).toBe(Math.round(plan.clicks * row.conversion / 100));
      const actual = settle(item, row.fee, defaultRate(row, item), performanceFor(row, 1, item));
      expect(actual.profit).toBeCloseTo(actual.revenue - actual.refunds - actual.totalCost, 2);
      expect(actual.strength).toBeGreaterThanOrEqual(0);
      expect(actual.strength).toBeLessThanOrEqual(100);
    }
    expect(reels.size).toBe(8);
  });

  it("calculates post-level commission on kept sales and charges both shipping directions", () => {
    const jamie = rankCreators(2000, "orders").find(row => row.id === "jamie")!;
    const week = performanceFor(jamie, 1, "wagon");
    const result = settle("wagon", 800, 12, week);
    expect(result).toMatchObject({ orders: 50, returns: 3, revenue: 4499.5, refunds: 269.97, netSales: 4229.53,
      commission: 507.54, goods: 1350, shipping: 415, sample: 35, platform: 253.77,
      totalCost: 3361.31, profit: 868.22, conversion: 4, returnRate: 6, strength: 91 });
    expect(settle("wagon", 800, 12.5, week).commission).toBe(528.69);
    const refund = settle("wagon", 800, 12, { ...week, returns: 50 });
    expect(refund).toMatchObject({ netSales: 0, platform: 0, commission: 0, returnRate: 100, profit: -2835 });
    expect(pricing.wagon.unit + pricing.wagon.delivery).toBe(result.sample);
  });

  it("keeps commission choices from influencing another product or round", () => {
    const state = { ...initial(), rates: { alex: 30 } };
    expect(configure(state, 1500, "orders", "wagon", "wagon-camp").rates).toBeUndefined();
    expect(configure(state, 1500, "orders", "throw", "throw").rates).toBeUndefined();
  });
});
