import { describe, expect, it } from "vitest";
import writeXlsxFile from "write-excel-file/node";
import {
  analyzeShopReview,
  parseShopReviewSource,
  ShopReviewDataError,
  type ShopReviewSourceKind
} from "./shop-review-data.js";

const dates = Array.from({ length: 14 }, (_, day) => `2024-01-${String(day + 1).padStart(2, "0")}`);
const paidUnits = [14, 14, 14, 14, 14, 15, 15, 11, 11, 11, 11, 12, 12, 12];
const asOf = new Date("2024-01-16T12:00:00Z");

function csv(kind: ShopReviewSourceKind, headers: string[], rows: (string | number)[][]) {
  return parseShopReviewSource({
    kind,
    filename: `${kind}.csv`,
    buffer: Buffer.from([headers, ...rows].map((row) => row.join(",")).join("\r\n"))
  });
}

describe("shop review import and analysis", () => {
  it("chooses the latest two complete Monday–Sunday weeks and finds a 20% decline", async () => {
    const shop = await csv("shop", ["日期", "支付件数", "访客数", "支付买家数", "未映射备注"], [
      ...dates.map((date, day) => [date, paidUnits[day]!, 100, paidUnits[day]!, "private fixture"]),
      ["2024-01-15", 50, 200, 50, "private fixture"]
    ]);
    const analysis = analyzeShopReview({ sources: [shop], asOf });

    expect(analysis).toMatchObject({
      baseline: { startDate: "2024-01-01", endDate: "2024-01-07" },
      comparison: { startDate: "2024-01-08", endDate: "2024-01-14" },
      primaryMetric: "paidUnits",
      signal: "decline"
    });
    expect(analysis.metrics).toContainEqual(expect.objectContaining({ key: "paidUnits", source: "shop", baseline: 100, current: 80, changePercent: -20 }));
    expect(analysis.metrics).toContainEqual(expect.objectContaining({ key: "visitors", baseline: 700, current: 700, changePercent: 0 }));
    expect(analysis.metrics.find(({ key }) => key === "conversion")?.changePercent).toBeCloseTo(-20);
    expect(analysis.diagnosis).toContain("支付转化率环比 -20%");
    expect(analysis.daily).toHaveLength(14);
    expect(JSON.stringify(shop)).not.toContain("private fixture");
  });

  it("keeps a smaller drop normal and flags a 10% drop in the orders metric", async () => {
    const build = (lastDay: number) => csv("shop", ["date", "paidUnits", "paidOrders"], dates.map((date, day) => [
      date,
      20,
      day < 7 ? (day === 6 ? 16 : 14) : day === 13 ? lastDay : 13
    ]));

    expect(analyzeShopReview({ sources: [await build(13)], asOf }).signal).toBe("normal");
    expect(analyzeShopReview({ sources: [await build(12)], asOf })).toMatchObject({ signal: "decline", primaryMetric: "paidOrders" });
  });

  it("does not treat missing days as zero or use a still-open Beijing Sunday", async () => {
    const complete = dates.map((date, day) => [date, paidUnits[day]!]);
    const incomplete = await csv("shop", ["date", "paidUnits"], complete.filter(([date]) => date !== "2024-01-11"));
    const shop = await csv("shop", ["date", "paidUnits"], complete);

    expect(() => analyzeShopReview({ sources: [incomplete], asOf })).toThrow(ShopReviewDataError);
    expect(() => analyzeShopReview({ sources: [shop], asOf: new Date("2024-01-14T15:59:00Z") })).toThrow(ShopReviewDataError);
    expect(analyzeShopReview({ sources: [shop], asOf: new Date("2024-01-14T16:00:00Z") }).comparison.endDate).toBe("2024-01-14");
  });

  it("distinguishes explicit zero counts from missing values and undefined rates", async () => {
    const shop = await csv("shop", ["date", "paidOrders", "visitors", "payingBuyers"], dates.map((date, day) => [
      date, day < 7 ? 0 : 5, day < 7 ? 0 : 100, day < 7 ? 0 : 5
    ]));
    const note = await csv("note", ["date", "noteId", "views", "likes", "shares"], dates.map((date, day) => [
      date, "n1", day < 7 ? 0 : 100, 0, day === 0 ? "" : 0
    ]));
    const analysis = analyzeShopReview({ sources: [shop, note], asOf });

    expect(analysis).toMatchObject({ signal: "insufficient", primaryMetric: "paidOrders" });
    for (const [key, baseline, current] of [
      ["paidOrders", 0, 35], ["conversion", null, 5], ["likes", 0, 0], ["likeRate", null, 0], ["shares", null, 0], ["shareRate", null, 0]
    ] as const) {
      expect(analysis.metrics).toContainEqual(expect.objectContaining({ key, baseline, current, changePercent: null }));
    }
  });

  it("limits product contribution and note metrics to comparable reporting periods and units", async () => {
    const shop = await csv("shop", ["date", "paidUnits"], dates.map((date, day) => [date, paidUnits[day]!]));
    const product = await csv("product", ["date", "sku", "productName", "paidUnits", "paidOrders"], dates.flatMap((date, day) => [
      [date, "matched", "附表商品", day < 7 ? 10 : 8, 1],
      [date, "orders-only", "不同单位", "", day < 7 ? 10 : 8],
      ...(day === 13 ? [] : [[date, "missing-day", "缺少一天", day < 7 ? 10 : 8, 1]])
    ]));
    const note = await csv("note", ["date", "noteId", "views", "likes"], dates.slice(0, 13).map((date) => [date, "n1", 100, 10]));
    const analysis = analyzeShopReview({ sources: [shop, product, note], asOf });

    expect(analysis.products).toEqual([{ sku: "matched", name: "附表商品", baseline: 70, current: 56, delta: -14 }]);
    expect(analysis.metrics).toContainEqual(expect.objectContaining({ key: "views", source: "note", baseline: 700, current: null }));
    expect(analysis.metrics).toContainEqual(expect.objectContaining({ key: "likeRate", source: "note", baseline: 10, current: null }));
    expect(analysis.missingEvidence).toEqual(expect.arrayContaining([expect.stringContaining("笔记报表部分指标缺少完整周数据")]));
  });

  it("reads a named XLSX worksheet with custom headings and preserves zero", async () => {
    const buffer = await writeXlsxFile([
      [{ type: String, value: "导出日" }, { type: String, value: "付款件" }],
      [{ type: Date, value: new Date("2024-01-01T00:00:00Z"), format: "yyyy-mm-dd" }, { type: Number, value: 0 }]
    ], { sheet: "逐日" }).toBuffer();
    const source = await parseShopReviewSource({
      kind: "shop", filename: "报表.xlsx", buffer, sheet: "逐日", mapping: { date: "导出日", paidUnits: "付款件" }
    });

    expect(source.summary).toMatchObject({ sheet: "逐日", startDate: "2024-01-01", endDate: "2024-01-01", metrics: ["paidUnits"] });
    expect(source.rows).toEqual([{ date: "2024-01-01", paidUnits: 0 }]);
  });
});
