/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { OpsDashboard, OpsMetrics, OpsRecord, OpsView } from "@datafoundry/contracts";
import Dashboard from "./Dashboard";
import { fields, metricChange, numberFor, pages, withFilter } from "./metrics";

vi.mock("./Dashboard.module.css", () => ({ default: {} }));
vi.mock("./TikTokAnalysis.module.css", () => ({ default: {} }));
vi.mock("./TikTokMonitor.module.css", () => ({ default: {} }));
vi.mock("recharts", async original => ({
  ...await original<typeof import("recharts")>(), ResponsiveContainer: () => null,
}));

const metrics = { ...Object.fromEntries(Object.keys(fields).map(key => [key, 0])), revenue: 123, profit: 55, visitors: 15, orders: 3 } as OpsMetrics;
const shop = { id: "amazon-jp", country: "日本", platform: "amazon", name: "瑞和日本店", currency: "JPY", usdRate: 1 / 152 } as const;
const product = { id: "rug", name: "奶油风客厅地毯", spec: "象牙白", category: "地毯" };
const data: OpsDashboard = {
  filter: { days: 7 }, currency: "USD", startDate: "2026-12-07", endDate: "2026-12-13",
  shops: [shop], products: [product], channels: ["广告"], audiences: ["新客"],
  totals: metrics, previous: null, trend: [],
  groups: {
    platform: [], country: [], category: [], channel: [], audience: [], keyword: [], creator: [], video: [],
    live: [], campaign: [], logistics: [], refund: [],
    shop: [{ ...shop, metrics }], product: [{ ...product, metrics, productId: product.id }],
  },
  alerts: [{ platform: "amazon", shopId: shop.id, productId: product.id, metric: "acos", current: 39, previous: 16,
    title: "日本站广告成本攀升", evidence: "成本上升", recommendation: "调整竞价" }],
};
const handlers = () => ({
  onAsk: vi.fn(), onToggleAssistant: vi.fn(), onTask: vi.fn(), onRecord: vi.fn(), onBack: vi.fn(), onFilter: vi.fn(),
});

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function show(view: OpsView = "overview", records: OpsRecord[] = []) {
  const actions = handlers();
  const filter = view === "overview" ? data.filter : { ...data.filter, platform: view };
  act(() => root.render(<Dashboard {...actions} data={{ ...data, filter }} records={records} busy={false} view={view} assistantOpen={false}/>));
  return actions;
}
function click(text: string) {
  const buttons = Array.from(host.querySelectorAll("button"));
  const button = buttons.find(node => node.textContent === text) ?? buttons.find(node => node.textContent?.includes(text));
  expect(button, text).toBeDefined();
  act(() => button!.click());
}

it("passes filters and drilldowns to the dashboard owner without mutating the current scope", () => {
  const actions = show();
  const select = host.querySelector<HTMLSelectElement>('select[aria-label="时间"]')!;
  expect(select.parentElement?.title).toBe("近 7 天");
  act(() => {
    select.value = "90";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(actions.onFilter).toHaveBeenCalledWith({ days: 90 });
  click("筛选");
  expect(host.querySelectorAll("select")).toHaveLength(8);
  click(shop.name);
  click("仅看该店铺");
  expect(actions.onFilter).toHaveBeenCalledWith({ days: 7, shopId: shop.id });
  click("商品");
  click(product.name);
  click("仅看该商品");
  expect(actions.onFilter).toHaveBeenCalledWith({ days: 7, productId: product.id });
  click("支付订单");
  expect(host.textContent).toContain("支付订单趋势");
  expect(data.filter).toEqual({ days: 7 });
});

it("starts an alert, opens the assistant or requests a report via separate actions", () => {
  const actions = show();
  click("去分析");
  expect(actions.onTask).toHaveBeenCalledWith(data.alerts[0]);
  click("向 AI 提问");
  expect(actions.onAsk).toHaveBeenCalledWith();
  click("生成经营报告");
  expect(actions.onAsk).toHaveBeenCalledWith(expect.stringContaining("经营报告"), "report");
  click("AI 助手");
  expect(actions.onToggleAssistant).toHaveBeenCalledOnce();
});

it("recovers the last task or explicitly starts another rehearsal", () => {
  const record: OpsRecord = {
    sessionId: "saved", title: "日本站广告诊断", filter: { days: 7, platform: "amazon", shopId: shop.id },
    view: "amazon", task: "amazon", updatedAt: "2026-12-12T12:00:00Z", revision: 2, status: "executed",
  };
  const actions = show("amazon", [record]);
  click("七天复验");
  expect(actions.onRecord).toHaveBeenCalledWith("saved");
  click("重新演练");
  expect(actions.onTask).toHaveBeenCalledWith(data.alerts[0]);
  click("复盘报告");
  expect(host.textContent).toContain("第 2 版");
  click(record.title);
  expect(actions.onRecord).toHaveBeenCalledTimes(2);
});

it.each(Object.keys(pages) as (keyof typeof pages)[])("keeps %s locked and supplies task-specific AI questions", view => {
  const actions = show(view);
  expect(host.querySelector('select[aria-label="平台"]')).toBeNull();
  for (const page of pages[view]) {
    click(page.tab);
    expect(host.querySelector("nav [aria-current]")?.textContent).toBe(page.tab);
    click("AI 分析");
    expect(actions.onAsk).toHaveBeenLastCalledWith(page.question);
    if (page.funnel) expect(host.textContent).toContain("访客支付路径");
  }
});

it("clears stale dependencies and formats rates, amounts and missing comparisons", () => {
  expect(withFilter({ days: 7, platform: "amazon", country: "日本", shopId: "amazon-jp", channel: "广告" }, "platform", "temu"))
    .toEqual({ days: 7, platform: "temu" });
  expect(withFilter({ days: 30, category: "地毯", productId: "rug" }, "category", "家纺")).toEqual({ days: 30, category: "家纺" });
  expect(numberFor("revenue", 901.23, "JPY")).toBe("¥901");
  expect(numberFor("conversion", 12.4, "USD")).toBe("12.4%");
  expect(metricChange("acos", 39, 16)).toEqual({ text: "↑ 23 个百分点", tone: "loss" });
  expect(metricChange("revenue", 123, undefined)).toBeNull();
  expect(metricChange("revenue", 123, 0)?.text).toBe("上期为零");
});
