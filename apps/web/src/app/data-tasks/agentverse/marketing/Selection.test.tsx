/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { catalog } from "./data";
import { candidates } from "./selection";
import { Selection } from "./SelectionPage";
import type { Strategy, Translate, Workspace } from "./types";

vi.mock("./selection.module.css", () => ({ default: {} }));
vi.mock("./media.module.css", () => ({ default: {} }));

const zh: Translate = text => text;
const en: Translate = (_, text) => text;
const items = candidates(catalog(zh), zh);
const lead = items[0];
const back = vi.fn(), open = vi.fn(), add = vi.fn();
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn());
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function render(strategies: Strategy[] = [], t = zh) {
  const w = { t, products: catalog(t), strategies } as Workspace;
  act(() => root.render(<Selection w={w} back={back} add={add} open={open} />));
}
function rows() { return [...host.querySelectorAll("article")]; }
function button(name: string) {
  const target = [...host.querySelectorAll("button")].find(b =>
    b.textContent?.startsWith(name) || b.getAttribute("aria-label") === name);
  expect(target, name).toBeDefined();
  return target!;
}
function click(name: string) { act(() => button(name).click()); }
function choose(name: string, value: string) {
  const select = host.querySelector<HTMLSelectElement>(`select[aria-label="${name}"]`)!;
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
function search(value: string) {
  const input = host.querySelector<HTMLInputElement>("input[type=search]")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("ranks 24 SKUs, explains the AI score and exposes the underlying recommendation", () => {
  render();
  expect(rows()).toHaveLength(24);
  expect(rows()[0].textContent).toContain(lead.sku);
  expect(rows()[0].textContent).toContain(String(lead.score));
  expect(button("确认分层并生成策略").disabled).toBe(true);
  click("评分依据");
  expect(host.textContent).toContain("库存覆盖天数");
  click("推荐理由");
  expect(rows()[0].textContent).toContain(lead.reason);
  expect(rows()[0].textContent).toContain(lead.point);
  expect(rows()[0].textContent).not.toContain(lead.offer);
  choose("降序排列", "sales");
  const bestSeller = [...items].sort((a, b) => b.sales - a.sales)[0];
  expect(rows()[0].textContent).toContain(bestSeller.sku);
  click("返回运营总览");
  expect(back).toHaveBeenCalledOnce();
});

it("adds the visible AI picks once, excludes existing strategies and respects a manual tier", () => {
  const promoted = items.filter(i => i.tier === "A");
  const existing = { ...promoted[1], tier: "B" as const };
  render([existing]);
  click("勾选 AI 主推");
  expect(host.querySelectorAll("article input:checked")).toHaveLength(promoted.length - 1);
  choose("确认层级 " + lead.sku, "C");
  click("确认分层并生成策略");
  expect(add).toHaveBeenCalledWith(Object.fromEntries(promoted
    .filter(i => i.id !== existing.id).map(i => [i.id, i.id === lead.id ? "C" : "A"])));
  click("已生成");
  expect(rows()).toHaveLength(1);
  expect(rows()[0].textContent).toContain("B 测试");
  expect(rows()[0].querySelector("input")?.disabled).toBe(true);
  click("查看策略");
  expect(open).toHaveBeenCalledWith(existing.id);
});

it("preserves cross-filter selections, supports scope-limited select all and recovers from no matches", () => {
  render();
  choose("确认层级 " + lead.sku, "B");
  search("missing");
  expect(rows()).toHaveLength(0);
  click("清空筛选");
  expect(rows()).toHaveLength(24);
  choose("商品品类", "rug");
  choose("市场", "泰国");
  choose("平台", "TikTok");
  expect(rows()).toHaveLength(1);
  expect(rows()[0].querySelector("input")?.checked).toBe(true);
  click("重置");
  click("C 观察");
  const all = host.querySelector<HTMLInputElement>("input[aria-label='全选当前可选商品']")!;
  act(() => all.click());
  click("查看全部已选");
  expect(rows()).toHaveLength(1 + items.filter(i => i.tier === "C").length);
  click("清空勾选");
  expect(button("确认分层并生成策略").disabled).toBe(true);
  expect(add).not.toHaveBeenCalled();
});

it("searches SKU and platform aliases in English and limits AI picks to the filter", () => {
  render([], en);
  search(lead.sku.toLowerCase());
  expect(rows()).toHaveLength(1);
  search("虾皮");
  expect(rows()).toHaveLength(4);
  click("Select AI picks");
  click("Create strategies");
  expect(add).toHaveBeenCalledWith(Object.fromEntries(items
    .filter(i => i.channel === "Shopee" && i.tier === "A").map(i => [i.id, i.tier])));
});
