import type { OpsMetrics, OpsPlatform } from "@datafoundry/contracts";
import { describe, expect, it } from "vitest";
import { opsTasks, queryOps, replayOps } from "./platform-ops-data.js";

const sum = (rows: { metrics: OpsMetrics }[], key: keyof OpsMetrics) =>
  rows.reduce((total, row) => total + row.metrics[key], 0);
function task(platform: OpsPlatform) {
  const { shopId, productId } = opsTasks[platform];
  return queryOps({ days: 7, platform, shopId, productId });
}

describe("Ruihe merchant ledger", () => {
  it("uses a contiguous ninety-day fixture with complete breakdowns and no invented preceding ninety days", () => {
    const dashboard = queryOps({ days: 90 });
    expect(dashboard.trend).toHaveLength(90);
    expect(dashboard.previous).toBeNull();
    expect(dashboard.trend.every(d => !d.previous)).toBe(true);
    expect(Date.parse(dashboard.endDate) - Date.parse(dashboard.startDate)).toBe(89 * 86400000);
    expect(dashboard.groups.country).toHaveLength(7);
    expect(dashboard.groups.shop).toHaveLength(8);
    expect(dashboard.groups.platform).toHaveLength(4);
    expect(dashboard.groups.category).toHaveLength(5);
    expect(dashboard.groups.product).toHaveLength(11);
    expect(dashboard.groups.product.map(row => row.id).sort()).toEqual(dashboard.products.map(p => p.id).sort());
    expect(dashboard.currency).toBe("USD");
    for (const rows of [dashboard.trend, dashboard.groups.country, dashboard.groups.shop, dashboard.groups.platform,
      dashboard.groups.channel, dashboard.groups.product, dashboard.groups.category, dashboard.groups.audience]) {
      expect(sum(rows, "orders")).toBe(dashboard.totals.orders);
      expect(sum(rows, "refunds")).toBe(dashboard.totals.refunds);
      expect(sum(rows, "visitors")).toBe(dashboard.totals.visitors);
      expect(Math.abs(sum(rows, "revenue") - dashboard.totals.revenue)).toBeLessThan(.10);
      for (const { metrics: m } of rows) {
        expect(m.orders).toBeLessThanOrEqual(m.checkouts);
        expect(m.checkouts).toBeLessThanOrEqual(m.carts);
        expect(m.carts).toBeLessThanOrEqual(m.productViews);
        expect(m.productViews).toBeLessThanOrEqual(m.visitors);
        expect(m.refunds).toBeLessThanOrEqual(m.orders);
        expect(Object.values(m).every(Number.isFinite)).toBe(true);
      }
    }
  });

  it("reproduces the seven-day store and country totals in their stated currencies and previous period", () => {
    const all = queryOps({ days: 7 });
    expect(all.alerts.map(a => a.platform)).toEqual(["amazon", "tiktok", "temu", "shopify"]);
    expect(all.totals.stockAlerts).toBe(1);
    expect(sum(all.groups.shop, "stock")).toBe(sum(all.groups.product, "stock"));
    expect(sum(all.groups.shop, "stock")).toBe(all.totals.stock);
    expect(all.totals.stock).toBe(all.trend.at(-1)!.metrics.stock);
    const prior = all.trend.reduce((n, day) => n + day.previous!.orders, 0);
    expect(prior).toBe(all.previous!.orders);
    expect(prior + all.totals.orders).toBe(queryOps({ days: 14 }).totals.orders);
    for (const row of all.groups.country) {
      const selected = queryOps({ days: 7, country: row.id });
      expect(selected.totals).toEqual(row.metrics);
      expect(selected.previous).toEqual(row.previous);
    }
    for (const shop of all.shops) {
      const local = queryOps({ days: 7, shopId: shop.id });
      const group = all.groups.shop.find(s => s.id === shop.id)!;
      expect(local.currency).toBe(shop.currency);
      expect(local.totals.revenue * shop.usdRate).toBeCloseTo(group.metrics.revenue, 2);
      expect(local.previous!.revenue * shop.usdRate).toBeCloseTo(group.previous!.revenue, 2);
      expect(local.groups.shop).toHaveLength(1);
      expect(local.totals.orders).toBe(group.metrics.orders);
    }
  });

  it("intersects all dimension filters, distinguishes audience cohorts and returns empty groups for mismatches", () => {
    const report = queryOps({ days: 30, platform: "tiktok", country: "泰国", shopId: "tiktok-th", category: "地垫",
      productId: "bath", channel: "达人短视频", audience: "回购客" });
    expect(report.currency).toBe("THB");
    expect(report.groups.creator).toHaveLength(2);
    expect(report.groups.live).toEqual([]);
    expect(report.groups.product[0]?.detail).toContain("40 × 60");
    expect(report.groups.audience[0]?.detail).toMatch(/复购.*偏好地垫/);
    expect(report.totals.repeatRate).toBe(100);
    expect(report.alerts).toHaveLength(1);
    expect(report.alerts).toEqual(task("tiktok").alerts);
    const empty = queryOps({ ...report.filter, country: "越南" });
    expect(empty.alerts).toEqual([]);
    expect(Object.values(empty.groups).flat()).toEqual([]);
    expect(Object.values(empty.totals).every(v => v === 0)).toBe(true);
  });

  it("derives campaign, creator, promotion and checkout alerts from their corresponding seven-day slices", () => {
    const jp = task("amazon");
    expect(jp.totals.adSpend).toBeGreaterThan(jp.previous!.adSpend);
    expect(jp.totals.orders).toBeLessThan(jp.previous!.orders);
    expect(jp.groups.keyword.find(k => k.name === "ラグ 激安")!.metrics.acos).toBeGreaterThan(100);
    expect(jp.totals.acos).toBeCloseTo(100 * jp.totals.adSpend / sum(jp.groups.keyword, "revenue"), 2);
    const th = task("tiktok");
    expect(th.totals.views).toBeGreaterThan(th.previous!.views);
    expect(th.totals.orders).toBeLessThan(th.previous!.orders);
    expect(sum(th.groups.video, "views") + sum(th.groups.live, "views")).toBe(th.totals.views);
    expect(new Set(th.groups.creator.map(c => c.metrics.repeatRate)).size).toBeGreaterThan(1);
    const de = task("temu");
    expect(de.totals.orders).toBeGreaterThan(de.previous!.orders * 1.5);
    expect(de.totals.daysCover).toBeLessThan(1);
    expect(de.totals.onTime).toBeLessThan(de.previous!.onTime);
    const gb = task("shopify");
    expect(Math.abs(gb.totals.carts / gb.totals.visitors - gb.previous!.carts / gb.previous!.visitors)).toBeLessThan(.01);
    expect(gb.totals.checkoutRate).toBeLessThan(gb.previous!.checkoutRate * .6);
    expect(gb.groups.logistics[0]?.detail).toContain("£49");
    for (const dashboard of [jp, th, de, gb]) {
      const [alert] = dashboard.alerts;
      expect(alert!.current).toBe(dashboard.totals[alert!.metric]);
      expect(alert!.previous).toBe(dashboard.previous![alert!.metric]);
    }
  });

  it("isolates the projected week, reacts to edited settings and covers all three outcomes", () => {
    const original = task("temu");
    const statuses = new Set();
    for (const alert of queryOps({ days: 7 }).alerts) {
      const outcome = replayOps(alert.platform, opsTasks[alert.platform].change);
      expect(outcome.trend).toHaveLength(7);
      expect(Date.parse(outcome.trend[0]!.date) - Date.parse(original.endDate)).toBe(86400000);
      expect(outcome.trend.every(p => Number.isFinite(p.value) && p.value >= 0)).toBe(true);
      expect(parseFloat(outcome.before)).toBe(alert.current);
      statuses.add(outcome.status);
    }
    expect(statuses).toEqual(new Set(["improved", "stable", "watch"]));
    expect(replayOps("amazon", "出价 120 日元").status).toBe("watch");
    expect(replayOps("temu", "调拨 450 件").status).toBe("improved");
    expect(replayOps("temu", "调拨 1 件").status).toBe("watch");
    expect(task("temu")).toEqual(original);
  });
});
