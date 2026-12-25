/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initialBundle, rankBundle } from "./bundles";
import { rankCreators } from "./campaign";
import { library } from "./library";
import { Report } from "./Report";
import type { Context } from "./shared";
import { initial, type Campaign } from "./workflow";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function render(changes: Partial<Campaign> = {}, example = false, locale: Context["locale"] = "zh-CN") {
  const state: Campaign = { ...initial(), stage: "review", ...changes };
  const ranked = state.pairs ? rankBundle(state) : rankCreators(state.budget, state.goal, state.item);
  const selected = state.ids.map(id => ranked.find(c => c.id === id)!);
  const t: Context["t"] = (zh, en) => locale === "en" ? en : zh;
  const catalog = library("review-test", t);
  const offer = catalog[state.item];
  const save = vi.fn();
  const back = vi.fn();
  const ctx = { state, catalog, selected, t, locale, offer, asset: offer.assets[0], save };
  act(() => root.render(<Report ctx={ctx} example={example} onBack={back} />));
  return { save, back };
}

function click(label: string) {
  const target = [...host.querySelectorAll("button")].find(el =>
    el.getAttribute("aria-label")?.includes(label) || el.textContent?.includes(label));
  expect(target, label).toBeDefined();
  act(() => target!.click());
}
const rows = () => [...host.querySelectorAll("tbody tr")];

it("shows five historical wagon posts with their own rates and per-post settlements", () => {
  const { save, back } = render({ stage: "pick", item: "throw", ids: [], rates: { jamie: 25 } }, true);
  expect(rows()).toHaveLength(5);
  expect(host.textContent).toContain("户外折叠推车");
  expect(host.textContent).not.toContain("采纳下一轮方案");
  expect(host.textContent).not.toContain("AI 解读结果");
  const jamie = rows().find(row => row.textContent?.includes("Jamie Brooks"))!;
  const cells = [...jamie.querySelectorAll("td")].map(td => td.textContent);
  expect(cells.slice(1, 8)).toEqual(["40,000", "2,605", "1,250", "4.00%", "50", "6.00%", "91"]);
  expect(cells[8]).toContain("$507.54");
  expect(cells[9]).toBe("$868.22");
  expect(rows()[0].textContent).toContain("−$616.75");
  click("指标说明");
  expect(host.textContent).toContain("归因订单 ÷ 商品点击");
  click("Jamie Brooks");
  const detail = host.querySelector("dialog[open]")!;
  expect(detail.textContent).toContain("$868.22");
  expect(detail.textContent).toContain("$3,361.31");
  expect(detail.textContent).toContain("有效订单");
  click("关闭");
  click("返回达人库");
  expect(back).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
});

it("keeps the signed rate after toggling history and rounds each post before summing", () => {
  const { save } = render({ rates: { jamie: 20 } });
  expect(rows()).toHaveLength(2);
  expect(rows()[1].textContent).toContain("$845.91");
  expect(rows()[1].textContent).toContain("$529.85");
  expect(host.textContent).toContain("−$86.90");
  click("历史示例");
  expect(rows()).toHaveLength(5);
  click("本轮发布");
  expect(rows()).toHaveLength(2);
  expect(rows()[1].textContent).toContain("$529.85");
  expect(save).not.toHaveBeenCalled();
});

it("displays zero sales without a spurious return rate or infinite CPA", () => {
  render({ ids: ["ryan"] }, false, "en");
  expect(rows()[0].querySelectorAll("td")[6].textContent).toBe("—");
  expect(rows()[0].textContent).toContain("−$935.00");
  expect(host.textContent).toContain("No sales");
  expect(host.textContent).not.toMatch(/Infinity|NaN/);
});

it("reviews three posts at the prices of six products and keeps the next campaign in bundle mode", () => {
  const { save } = render({ ...initialBundle(), stage: "review" });
  expect(rows()).toHaveLength(3);
  expect(host.textContent).toContain("$13,458.59");
  expect(host.textContent).toContain("$1,709.55");
  expect(host.textContent).toContain("−$212.37");
  expect(host.textContent).toContain("5.58×");
  const all = rows().map(row => row.textContent).join(" ");
  for (const sku of ["户外折叠推车", "流苏针织毯", "苔绿休闲椅", "焦糖丝绒抱枕", "原木圆边几", "陶土花器"]) {
    expect(all).toContain(sku);
  }
  click("Jamie Brooks");
  const detail = host.querySelector("dialog[open]")!;
  expect(detail.textContent).toContain("$545.98");
  expect(detail.textContent).toContain("-$102.56");
  expect(detail.textContent).toContain("$443.42");
  click("关闭");
  click("历史示例");
  expect(rows()).toHaveLength(5);
  expect(host.textContent).toContain("$619.18");
  click("本轮发布");
  click("采纳下一轮方案");
  const next: Campaign = save.mock.calls[0][0];
  expect(next.round).toBe(2);
  expect(next.pairs).toHaveLength(3);
  expect(new Set(next.pairs?.flat()).size).toBe(6);
  expect(next.rates).toBeUndefined();
});

it("uses the agreed bundle rate and excludes the unsubmitted post without shifting SKU pairs", () => {
  render({ ...initialBundle(), stage: "review", missing: "grace", rates: { jamie: 0 } });
  expect(rows()).toHaveLength(2);
  expect(host.textContent).toContain("Grace Miller 未交片");
  expect(rows()[0].textContent).toContain("$869.76");
  expect(rows()[1].textContent).toContain("原木圆边几 + 陶土花器");
  expect(host.textContent).toContain("$657.39");
  expect(host.textContent).toContain("$5,509.28");
});

const actions = () => [...host.querySelectorAll("article")].map(el => el.textContent ?? "");

it("prioritizes actionable loss, return and SKU changes from the actual settlement", () => {
  const { save } = render({ ...initialBundle(), stage: "review" });
  const [loss, returns, mix] = actions();
  expect(loss).toContain("Ana Lopez");
  expect(loss).toContain("Nina Patel");
  expect(loss).toContain("$637.63");
  expect(loss).toContain("$232.37");
  expect(returns).toContain("Grace Miller");
  expect(returns).toContain("11.59%");
  expect(returns).toContain("9.22%");
  expect(returns).toContain("座高和座宽");
  expect(returns).toContain("6 单以内");
  expect(mix).toContain("Jamie Brooks");
  expect(mix).toContain("流苏针织毯分摊一半固定费后亏 $102.56");
  expect(mix).toContain("多卖 6 单");
  click("Ana Lopez · 核对收支");
  expect(host.querySelector("dialog[open]")?.textContent).toContain("$637.63");
  expect(save).not.toHaveBeenCalled();
});

it("recalculates the diagnosis when rates change or a creator misses delivery", () => {
  render({ ...initialBundle(), stage: "review", rates: { jamie: 30 }, missing: "grace" });
  expect(actions()).toHaveLength(2);
  const advice = actions().join(" ");
  expect(advice).not.toContain("Grace Miller");
  expect(advice).not.toContain("$102.56");
  expect(advice).not.toContain("9.22%");
});

it("keeps example advice independent from the active bundle and localizes it", () => {
  render({ ...initialBundle(), stage: "review" }, true, "en");
  expect(actions()).toHaveLength(5);
  expect(actions()[0]).toContain("Alex Parker");
  expect(actions()[0]).toContain("$583.25");
  expect(actions().join(" ")).not.toMatch(/Nina Patel|Ana Lopez|[\u4e00-\u9fff]/);
});
