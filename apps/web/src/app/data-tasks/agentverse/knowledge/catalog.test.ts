import { describe, expect, it } from "vitest";
import { queryOps } from "../../../../../../api/src/platform-ops-data";
import { fields, numberFor } from "../operations/metrics";
import { buildLibraries } from "./catalog";

// Exercise the same deterministic, in-memory ledger used by the operations API.
const data = queryOps({ days: 7 });
const [feishu, volc] = buildLibraries(data);
const sections = (id: string) => volc!.documents.find(doc => doc.id === id)!.sections;

describe("Ruihe demo knowledge bases", () => {
  it("keeps collaboration and operational data separate, with unique, readable entries", () => {
    expect(feishu!.name).toBe("飞书知识库");
    expect(volc!.name).toBe("火山引擎知识库");
    expect(feishu!.documents[0]!.sections[0]!.table!.rows.map(row => row[1])).toEqual(data.alerts.map(a => a.title));
    const docs = [...feishu!.documents, ...volc!.documents];
    expect(new Set(docs.map(d => d.id)).size).toBe(docs.length);
    expect(JSON.stringify(docs)).not.toMatch(/undefined|NaN|Infinity/);
    for (const section of docs.flatMap(doc => doc.sections)) {
      if (!section.table) continue;
      expect(section.table.rows.length).toBeGreaterThan(0);
      expect(section.table.rows.every(row => row.length === section.table!.columns.length)).toBe(true);
    }
  });

  it("reconciles the report, store rankings, sales trend and audience with the dashboard", () => {
    const [comparison, shops, trend] = sections("weekly");
    expect(comparison!.table!.rows[0]!.slice(0, 3)).toEqual([
      "销售额", numberFor("revenue", data.totals.revenue, data.currency),
      numberFor("revenue", data.previous!.revenue, data.currency),
    ]);
    expect(shops!.table!.rows).toHaveLength(8);
    expect(shops!.table!.rows.map(r => r[0])).toEqual(data.groups.shop.map(s => s.name));
    expect(trend!.table!.rows.map(r => r[0])).toEqual(data.trend.map(d => d.date));
    expect(sections("market")[0]!.table!.rows).toHaveLength(7);
    expect(sections("audience")[1]!.table!.rows.map(r => r[1])).toEqual(data.groups.audience.map(a => a.detail));
    expect(sections("assortment")[0]!.table!.rows).toHaveLength(11);
  });

  it("attaches the right SKU, platform and evidence to each of the four alerts", () => {
    const incidents = volc!.documents.filter(d => d.category === "商品预警");
    expect(incidents).toHaveLength(4);
    for (const alert of data.alerts) {
      const doc = incidents.find(d => d.platform === alert.platform)!;
      expect(doc.productId).toBe(alert.productId);
      expect(doc.summary).toBe(alert.evidence);
      expect(doc.sections[0]!.table!.rows[0]).toEqual([
        fields[alert.metric], numberFor(alert.metric, alert.previous, data.currency),
        numberFor(alert.metric, alert.current, data.currency),
      ]);
    }
    const keywords = incidents.find(d => d.platform === "amazon")!.sections[1]!.table!.rows;
    expect(keywords?.map(row => row[0])).toEqual(["リビング ラグ", "ラグ 激安"]);
  });

  it("renders updated metrics and missing comparisons without mutating the original snapshot", () => {
    const before = JSON.stringify(data);
    const current = buildLibraries({ ...data, previous: null, totals: { ...data.totals, revenue: 12.34 } });
    const report = current[1]!.documents[0]!;
    expect(report.summary).toContain("$12.34");
    expect(report.sections[0]!.table!.rows[0]).toEqual(["销售额", "$12.34", "—", "—"]);
    expect(JSON.stringify(data)).toBe(before);
  });
});
