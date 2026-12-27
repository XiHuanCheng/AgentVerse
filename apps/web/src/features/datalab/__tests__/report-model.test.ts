import { describe, expect, it } from "vitest";
import { readReport } from "../components/task-console/report/report-model";

describe("DataLab report highlights", () => {
  it("keeps the scope, extracts actions and compares actual orders, excluding totals", () => {
    const original = `# TikTok 泰国店 · 这款地垫 两周表现复盘

**范围：** 浴室吸水地垫
**对比周期：** 上期 2026-11-30 至 2026-12-06 ｜ 本期 2026-12-07 至 2026-12-13

## 一、行动建议

1. **今天先改 V02《开箱》。** 说明。
2. **具体改法**
   - 校对价格

## 二、两周核心指标对比

| 指标 | 上期 2026-11-30 | 本期 2026-12-07 |
|---|---|---|
| 成交率 | 3.01% | 4.37% |
| 净贡献 | 1,568.00 | -1,021.44 |

| 视频 | 上期订单 | 本期订单 | 估算损失 |
|---|---|---|---|
| V01 静态 | 3 | 12 | 15 |
| V02 开箱 | 18 | 5 | 20 |
| **合计** | 21 | 17 | 35 |

数据源：演练库`;
    const report = readReport(original, "review.md");
    expect(report.headline).toContain("浴室吸水地垫");
    expect(report.period).toEqual(["2026-11-30","2026-12-06","2026-12-07","2026-12-13"]);
    expect(report.metrics.map(m => m.direction)).toEqual([1,-1]);
    expect(report.action?.steps?.children).toHaveLength(1);
    expect(report.changes.map(c => c.delta)).toEqual([9, -13]);
    expect(report.match?.name).toBe("V02 开箱");
    expect(readReport(original.replace("演练库", "生产库"), "").photo).toBe(false);
  });

  it("renders ordinary reports without inventing scope, metrics, or missing values", () => {
    const report = readReport(`## Overview

| 渠道 | 上期 | 本期 |
|---|---|---|
| 直播 | 22 | 33 |

| 视频 | 上期订单 | 本期订单 |
|---|---|---|
| V01 | - | 5 |
| V02 | 2% | 5% |`, "Review");
    expect(report.headline).toBe("Review");
    expect(report.metrics).toEqual([]);
    expect(report.changes).toEqual([]);
    expect(report.photo).toBe(false);
    expect(report.action).toBeUndefined();
    expect(report.sections[1].nodes).toHaveLength(2);
  });
});
