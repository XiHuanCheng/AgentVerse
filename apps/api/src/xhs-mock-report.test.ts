import { describe, expect, it } from "vitest";
import { renderXhsMockReport, type XhsMockReportSnapshot } from "./xhs-mock-report.js";

const snapshot: XhsMockReportSnapshot = {
  storeName: "模拟店铺",
  baselineLabel: "2026-09-07 至 2026-09-13",
  comparisonLabel: "2026-09-14 至 2026-09-20",
  products: [
    {
      productName: "轻量通勤包",
      previous: { sales: 100, views: 5_000, likes: 400, shares: 100 },
      current: { sales: 80, views: 5_000, likes: 250, shares: 50 },
      signal: "flagged"
    },
    {
      productName: "收纳套装",
      previous: { sales: 20, views: 1_000, likes: 120, shares: 20 },
      current: { sales: 20, views: 1_000, likes: 80, shares: 20 },
      signal: "normal"
    },
    {
      productName: "上新水杯",
      previous: { sales: 0, views: 0, likes: 0, shares: 0 },
      current: { sales: 0, views: 0, likes: 0, shares: 0 },
      signal: "insufficient"
    }
  ],
  diagnosis: "轻量通勤包连续一周表现下滑。",
  dailySales: { previous: [17, 16, 17, 17, 16, 18, 19], current: [15, 14, 14, 13, 14, 16, 14] },
  strategy: {
    productName: "轻量通勤包",
    previousNote: "笔记 A · 通勤包开箱",
    nextNote: "笔记 B · 通勤装载实测"
  }
};

describe("renderXhsMockReport", () => {
  it("shows weighted store rates, product comparisons and the planned material change", () => {
    const html = renderXhsMockReport(snapshot);

    expect(html).toContain("模拟数据");
    expect(html).toContain("<strong>5.5%</strong>");
    expect(html).toContain("<strong>1.17%</strong>");
    expect(html).toContain("100 → 80");
    expect(html).toContain("8% → 5%");
    expect(html).toContain("暂无数据 → 暂无数据");
    expect(html).toContain("样本不足");
    expect(html).toContain("周日");
    expect(html).toContain("笔记 B · 通勤装载实测");
  });

  it("escapes report text and blocks active content and remote assets", () => {
    const injection = '<img src="https://example.com/x" onerror="alert(1)"> &';
    const html = renderXhsMockReport({ ...snapshot, storeName: injection, diagnosis: injection });

    expect(html).toContain("&lt;img src=&quot;https://example.com/x&quot; onerror=&quot;alert(1)&quot;&gt; &amp;");
    expect(html).not.toMatch(/<(img|script|link)\b/i);
    expect(html).toContain("default-src 'none'");
  });
});
