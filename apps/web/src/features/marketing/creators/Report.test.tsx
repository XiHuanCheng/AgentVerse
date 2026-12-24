/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
  const ranked = rankCreators(state.budget, state.goal, state.item);
  const selected = state.ids.map(id => ranked.find(c => c.id === id)!);
  const t: Context["t"] = (zh, en) => locale === "en" ? en : zh;
  const offer = library("review-test", t)[state.item];
  const save = vi.fn();
  const back = vi.fn();
  const ctx = { state, selected, t, locale, offer, asset: offer.assets[0], save };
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
