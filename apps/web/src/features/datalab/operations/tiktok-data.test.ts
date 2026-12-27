import { expect, it } from "vitest";
import { queryOps } from "../../../../../api/src/platform-ops-data";
import { tkAlert, tkAnalysis, tkPass, tkTables, tkTotals } from "./tiktok-data";

it("joins one settlement per weekly asset and audience without duplicating revenue", () => {
  const { rows } = tkAnalysis;
  expect(rows).toHaveLength(30);
  expect(new Set(rows.map(r => [r.period, r.assetId, r.audience].join("/"))).size).toBe(30);
  expect(new Set(tkTables.settlements.map(s => s.id)).size).toBe(30);
  expect(rows.every(row => row.shopId === "tiktok-th" && row.productId === "bath")).toBe(true);
  expect(rows.filter(row => row.creator === "Mali Studio")).toHaveLength(12);
  expect(rows.filter(row => row.creatorId === "S1").every(row => !row.commission)).toBe(true);
  expect(tkTotals(rows).revenue).toBeCloseTo(tkTables.settlements.reduce((s, row) => s + row.revenue, 0));
});

it("reconciles the two weeks and all customer segments to the TikTok dashboard", () => {
  const scope = { days: 7, platform: "tiktok", shopId: "tiktok-th", productId: "bath" } as const;
  for (const audience of [undefined, "新客", "回购客", "高价值老客"]) {
    const data = queryOps({ ...scope, audience });
    for (const period of ["previous", "current"] as const) {
      const rows = tkAnalysis.rows.filter(row => row.period === period && (!audience || row.audience === audience));
      const { net, completed, ...metrics } = tkTotals(rows);
      expect(metrics.completion).toBeCloseTo(100 * completed / metrics.views);
      expect(period === "current" ? data.totals : data.previous).toMatchObject(metrics);
      expect(net).toBeCloseTo(metrics.profit - metrics.adSpend - metrics.commission);
    }
  }
  expect(tkAnalysis.current.net).toBe(-1721.41);
  expect(tkAnalysis.focus).toMatchObject({ assetId: "V01", creator: "Ploy Home", lostOrders: 82 });
  expect(tkAnalysis.lostOrders).toBe(178);
  expect(tkAnalysis.previous.orders - tkAnalysis.current.orders).toBe(120);
});

it("only flags growing reach when both weeks have enough traffic and a one-point decline", () => {
  const baseline = { clicks: 500, views: 10000, orders: 20 };
  const week = { clicks: 500, views: 11000, orders: 15 };
  expect(tkAnalysis.triggered).toBe(true);
  expect(tkAlert(baseline, week)).toBe(true);
  expect(tkAlert(baseline, { ...week, orders: 16 })).toBe(false);
  expect(tkAlert(baseline, { ...week, views: 10000 })).toBe(false);
  expect(tkAlert({ ...baseline, clicks: 499 }, week)).toBe(false);
  expect(tkAlert(baseline, { ...week, clicks: 499, orders: 10 })).toBe(false);
});

it("checks simulated relisting separately and rejects recovery with high refunds or low contribution", () => {
  expect(tkAnalysis.passed).toBe(true);
  expect(tkAnalysis.after.clickConversion).toBe(3.74);
  expect(tkPass(tkAnalysis.current)).toBe(false);
  expect(tkPass({ ...tkAnalysis.after, refunds: 10 })).toBe(false);
  expect(tkPass({ ...tkAnalysis.after, net: 0 })).toBe(false);
  expect(tkPass({ ...tkAnalysis.after, clicks: 499 })).toBe(false);
});
