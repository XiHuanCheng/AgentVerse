/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CreatorWorkspace } from "./CreatorWorkspace";

vi.mock("./assistant", () => ({ assist: vi.fn() }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.appendChild(host);
  const toolbar = document.createElement("header");
  const main = document.createElement("main");
  host.append(toolbar, main);
  root = createRoot(main);
  act(() => root.render(<CreatorWorkspace toolbar={toolbar} scopeKey="panel-test" locale="zh-CN" />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function button(label: string) {
  const el = [...host.querySelectorAll("button")].find(b =>
    !b.closest("dialog:not([open])") && (b.getAttribute("aria-label") === label || b.textContent?.trim() === label));
  expect(el, label).toBeDefined();
  return el!;
}
function click(...labels: string[]) {
  for (const label of labels) act(() => button(label).click());
}

const expand = "展开右侧栏";
const collapse = "收起右侧栏";
const products = "商品库与分配";
function panel(title?: string) {
  const toggle = host.querySelector(`header > button[aria-label="${title ? collapse : expand}"]`);
  expect(toggle?.getAttribute("aria-expanded")).toBe(String(!!title));
  const visible = host.querySelectorAll<HTMLDialogElement>("dialog[open]");
  expect(visible).toHaveLength(title ? 1 : 0);
  if (title) {
    expect(visible[0].getAttribute("aria-label")).toBe(title);
    expect(document.getElementById(toggle!.getAttribute("aria-controls")!)?.contains(visible[0])).toBe(true);
  }
  return visible[0];
}

it("opens products by default and preserves unconfirmed swaps and review across collapses", () => {
  const modal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
  const order = () => [...host.querySelectorAll<HTMLButtonElement>("dialog[open] button[data-sku]")].map(b => b.dataset.sku);
  const assigned = () => host.querySelector('aside ul[aria-label^="Jamie"]')!.textContent;
  panel();
  click(expand);
  panel(products);
  expect(modal).not.toHaveBeenCalled();
  click("手动选品", "流苏针织毯", "焦糖丝绒抱枕");
  const draft = ["wagon", "pillow", "chair", "throw", "oak", "vase"];
  expect(order()).toEqual(draft);
  click(collapse);
  panel();
  expect(host.querySelector('dialog[aria-label="商品库与分配"]')?.hasAttribute("open")).toBe(false);
  expect(assigned()).toContain("流苏针织毯");
  click(expand);
  panel(products);
  expect(button("手动选品").getAttribute("aria-pressed")).toBe("true");
  expect(order()).toEqual(draft);
  click("核对分配", collapse);
  panel();
  click(expand);
  panel("核对商品分配");
  expect(assigned()).toContain("流苏针织毯");
  click("确认分配");
  panel();
  expect(assigned()).toContain("焦糖丝绒抱枕");
});

it("shows only the requested profile or rules and clears the active detail when closed", () => {
  click("调整商品分配", "Jamie Brooks 的 5 条视频");
  expect(panel("达人画像").textContent).toContain("Jamie Brooks");
  click("Grace Miller 的 5 条视频");
  const profile = panel("达人画像");
  expect(profile.textContent).toContain("Grace Miller");
  expect(profile.textContent).not.toContain("Jamie Brooks");
  act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
  panel();
  click(expand);
  expect(panel("达人画像").textContent).toContain("Grace Miller");
  click("筛选 Agent 如何推荐？");
  panel("筛选 Agent · 评分规则");
  click("关闭");
  panel();
  click(expand);
  panel(products);
});

it("discards hidden product edits on outreach and reopens the locked allocation", () => {
  click(expand, "手动选品", "流苏针织毯", "焦糖丝绒抱枕", collapse, "生成邀约与拍摄单");
  panel();
  const invitation = host.querySelector<HTMLTextAreaElement>('[aria-label="英文私信"]')!;
  expect(invitation.value).toContain("Fringed knit throw");
  expect(invitation.value).not.toContain("Caramel cushion");
  click(expand);
  const locked = panel(products);
  expect(locked.textContent).toContain("本轮分配已锁定");
  expect(locked.querySelector("button[data-sku]")).toBeNull();
});

it("clears creator and report details when switching between discovery and the example report", () => {
  click("Jamie Brooks 的 5 条视频", "查看复盘示例");
  panel();
  click("Jamie Brooks · 查看单条收支");
  panel("Jamie Brooks · 单条视频复盘");
  click("返回达人库");
  panel();
  click(expand);
  panel(products);
});
