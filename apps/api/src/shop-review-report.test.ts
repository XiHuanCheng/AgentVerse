import { describe, expect, it } from "vitest";
import { renderShopReviewReport, withShopReviewActionLayout, type ShopReviewReportInput } from "./shop-review-report.js";

const input: ShopReviewReportInput = {
  storeName: "通勤选物",
  sources: [{
    kind: "shop",
    filename: "店铺日汇总.csv",
    startDate: "2026-11-23",
    endDate: "2026-12-06",
    rowCount: 14,
    metrics: ["paidUnits", "visitors", "payingBuyers"],
    missingMetrics: ["paidOrders"]
  }],
  analysis: {
    baseline: { startDate: "2026-11-23", endDate: "2026-11-29" },
    comparison: { startDate: "2026-11-30", endDate: "2026-12-06" },
    primaryMetric: "paidUnits",
    signal: "decline",
    metrics: [
      { key: "paidUnits", label: "支付件数", unit: "件", source: "shop", baseline: 100, current: 80, changePercent: -20 },
      { key: "visitors", label: "访客数", unit: "人", source: "shop", baseline: 1500, current: 1500, changePercent: 0 },
      { key: "conversion", label: "支付转化率", unit: "%", source: "shop", baseline: 5, current: 4, changePercent: -20 }
    ],
    daily: [...Array.from({ length: 8 }, (_, day) => `2026-11-${day + 23}`),
      ...Array.from({ length: 6 }, (_, day) => `2026-12-0${day + 1}`)]
      .map((date, day) => ({ date, value: day < 7 ? 14 : 11 })),
    products: [],
    summary: "支付件数降至 80 件。",
    diagnosis: "访客数持平，支付转化率下降，优先核对商品页和近期价格变化。",
    missingEvidence: ["补充商品逐日明细，以定位下滑商品。"],
    recommendation: { target: "通勤包商品页", action: "增加容量实测", metric: "支付转化率" }
  },
  action: {
    target: "通勤包商品页",
    action: "首屏增加容量实测",
    owner: "运营负责人",
    dueDate: "2026-12-13",
    metric: "7 天支付转化率"
  }
};

describe("renderShopReviewReport", () => {
  it("renders dates, shop-sourced metrics, rate changes and an editable-action starting point", () => {
    const html = renderShopReviewReport(input);

    expect(html).toContain("2026-11-23 至 2026-11-29");
    expect(html).toContain("<strong>80件</strong>");
    expect(html).toContain("<td>-20%</td>");
    expect(html).toContain("<td>-1 个百分点</td>");
    expect(html).toContain("<th scope=\"row\">支付件数<small>店铺报表</small></th>");
    expect(html).toContain("<svg class=\"chart\"");
    expect(html).toContain("补充商品逐日明细");
    expect(html).toContain("首屏增加容量实测");
    expect(html).toMatch(/<section class="card findings">[\s\S]*?<\/section>\s*<section class="card next-action">[\s\S]*?<\/section>\s*<section[^>]*>\s*<div class="section-heading"><h2>支付件数逐日趋势/u);
    expect(html).toContain("运营负责人");
    expect(html).toContain("7 天支付转化率");
    expect(html).toContain("店铺日汇总.csv");
    expect(html).not.toContain("笔记互动指标对比");
    expect(html).not.toContain("商品下滑贡献");
  });

  it("moves the saved action card without changing report history or editing content", () => {
    const findings = '<section class="card findings"><h2>复盘结论</h2></section>';
    const trend = '<section class="card"><h2>逐日趋势</h2></section>';
    const action = '<section class="card next-action"><h2>建议行动</h2><p>上次确认的原方案</p></section>';
    const html = [findings, trend, action].join("\n    ");
    const report = { id: "saved", revision: 2, html };

    const updated = withShopReviewActionLayout(report);

    expect(updated).toEqual({ ...report, html: [findings, action, trend].join("\n    ") });
    expect(report.html).toBe(html);
    expect(withShopReviewActionLayout(updated)).toBe(updated);
  });

  it("keeps optional product and note evidence separate and states when comparisons are unavailable", () => {
    const html = renderShopReviewReport({
      ...input,
      analysis: {
        ...input.analysis,
        products: [{ sku: "B-01", name: "轻量通勤包", baseline: 80, current: 56, delta: -24 }],
        metrics: [...input.analysis.metrics, {
          key: "shareRate", label: "转发率", unit: "%", source: "note", baseline: null, current: 2, changePercent: null
        }]
      },
      sources: [...input.sources, {
        kind: "note", filename: "笔记汇总.xlsx", sheet: "日数据", startDate: "2026-11-30", endDate: "2026-12-06",
        rowCount: 7, metrics: ["views", "shares"], missingMetrics: ["likes"]
      }]
    });

    expect(html).toContain("商品下滑贡献");
    expect(html).toContain("来源为商品报表");
    expect(html).toContain("<td>-24</td>");
    expect(html).toContain("<th scope=\"row\">转发率<small>笔记报表</small></th>");
    expect(html).toContain("<td>暂无可比数据</td>");
    expect(html).toContain("笔记汇总.xlsx · 日数据");
  });

  it("escapes store, file, diagnosis and action text and blocks active resources", () => {
    const source = '<img src="https://example.com/x" onerror="alert(1)"> &';
    const html = renderShopReviewReport({
      ...input,
      storeName: source,
      sources: [{ ...input.sources[0]!, filename: source }],
      analysis: { ...input.analysis, diagnosis: source },
      action: { ...input.action, action: source }
    });

    expect(html.match(/&lt;img src=&quot;https:\/\/example\.com\/x&quot; onerror=&quot;alert\(1\)&quot;&gt; &amp;/g)).toHaveLength(5);
    expect(html).not.toMatch(/<(img|script|link)\b/i);
    expect(html).toContain("default-src 'none'");
  });
});
