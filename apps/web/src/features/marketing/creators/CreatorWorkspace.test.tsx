/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { storageKey } from "../service";
import { assist } from "./assistant";
import { CreatorWorkspace } from "./CreatorWorkspace";

vi.mock("./assistant", () => ({ assist: vi.fn() }));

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
  localStorage.clear();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function render(account = "store-a") {
  act(() => root.render(<CreatorWorkspace defaultMode="single" key={account} scopeKey={account} locale="zh-CN" />));
}
function button(label: string) {
  const el = [...host.querySelectorAll("button")].find(b => b.textContent?.includes(label));
  expect(el, label).toBeDefined();
  return el!;
}
function click(...labels: string[]) {
  for (const label of labels) act(() => button(label).click());
}
function change(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const message = () => host.querySelector<HTMLTextAreaElement>('[aria-label="英文私信"]')!;
const picked = () => [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
  .filter(el => el.checked).map(el => el.getAttribute("aria-label"));
const outreach = "生成邀约与拍摄单";
const steps = [outreach, "模拟发送邀约", "确认合作", "模拟寄样", "模拟签收与交片"];

it("follows up, measures published posts and rechecks counteroffers before a second round", () => {
  render();
  expect(picked()).toEqual(["Alex Parker", "Jamie Brooks"]);
  click(...steps);
  expect(message().value).toContain("Hi Jamie");
  click("模拟催交并收片", "验收并模拟发布");
  expect(host.textContent).toContain("$6,299.30");
  expect(host.textContent).toContain("3.15×");
  expect(host.textContent).toContain("优先续投 Jamie Brooks");
  click("采纳下一轮方案");
  expect(host.textContent).toContain("第 2 轮");
  expect(picked()).toEqual(["Jamie Brooks", "Maya Chen"]);
  click(outreach, "模拟发送邀约");
  expect(host.textContent).toContain("超出 $50");
  expect(host.textContent).not.toContain("确认合作");
  click("仅保留 Jamie");
  expect(button("确认合作").textContent).toContain("$800");
  expect(assist).not.toHaveBeenCalled();
});

it("excludes fees and outcomes of outstanding cuts from both the dashboard and AI review", async () => {
  render();
  click(...steps, "仅验收并模拟发布已交片内容");
  expect(host.textContent).toContain("Jamie Brooks 未交片");
  expect(host.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(host.textContent).toContain("$1,799.80");
  vi.mocked(assist).mockResolvedValueOnce({ text: "仅统计 Alex Parker" });
  await act(async () => button("AI 解读结果").click());
  expect(vi.mocked(assist).mock.calls[0][0].creators).toEqual([
    expect.objectContaining({ name: "Alex Parker", fee: 1200, orders: 20, profit: -616.75, returns: 2, conversion: 1.11 }),
  ]);
  expect(host.textContent).toContain("仅统计 Alex Parker");
});

it("recomputes the shortlist, checks total spend and prevents sending incomplete messages", () => {
  render();
  const budget = host.querySelector<HTMLInputElement>('input[type="number"]')!;
  change(budget, "1000");
  expect(picked()).toEqual(["Jamie Brooks"]);
  expect(host.querySelector<HTMLInputElement>('input[aria-label="Alex Parker"]')!.disabled).toBe(true);
  act(() => host.querySelector<HTMLInputElement>('input[aria-label="Maya Chen"]')!.click());
  expect(button(outreach).disabled).toBe(true);
  click("恢复推荐", outreach);
  expect(message().value).toContain("Hi Jamie");
  change(message(), "");
  expect(button("模拟发送邀约").disabled).toBe(true);
  change(message(), "Hello Jamie!");
  expect(button("模拟发送邀约").disabled).toBe(false);
});

it("isolates saved drafts by account and leaves the shared studio untouched on reset", () => {
  render();
  click(outreach);
  change(message(), "Custom invitation for Alex");
  render("store-b");
  expect(picked()).toHaveLength(2);
  click(outreach, "模拟发送邀约");
  render();
  expect(message().value).toBe("Custom invitation for Alex");
  localStorage.setItem(storageKey("store-a"), "studio");
  click("重置", "确认重置");
  expect(picked()).toHaveLength(2);
  expect(localStorage.getItem(storageKey("store-a"))).toBe("studio");
  render("store-b");
  expect(host.textContent).toContain("达人回复");
});

it("ignores late model output after switching creators and keeps templates on failure", async () => {
  let finish!: (result: { text: string; translation: string }) => void;
  vi.mocked(assist).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render();
  click(outreach, "AI 生成邀约");
  const [request, signal] = vi.mocked(assist).mock.calls[0];
  expect(request.creators[0].name).toBe("Alex Parker");
  click("Jamie Brooks");
  expect(signal.aborted).toBe(true);
  await act(async () => finish({ text: "Late draft", translation: "迟到的回复" }));
  const original = message().value;
  expect(original).toContain("Hi Jamie");
  vi.mocked(assist).mockRejectedValueOnce(new Error("offline"));
  await act(async () => button("AI 生成邀约").click());
  expect(host.textContent).toContain("模型暂不可用");
  expect(message().value).toBe(original);
  vi.mocked(assist).mockResolvedValueOnce({ text: "Creator-specific draft", translation: "个性化草稿" });
  await act(async () => button("AI 生成邀约").click());
  expect(message().value).toBe("Creator-specific draft");
  expect(host.textContent).toContain("个性化草稿");
  click("Alex Parker");
  expect(message().value).toContain("Hi Alex");
});

it("protects manual edits from a model request still in progress", async () => {
  let finish!: (result: { text: string; translation: string }) => void;
  vi.mocked(assist).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render();
  click(outreach, "AI 生成邀约");
  change(message(), "Keep this manual edit");
  expect(vi.mocked(assist).mock.calls[0][1].aborted).toBe(true);
  await act(async () => finish({ text: "Stale message", translation: "旧私信" }));
  expect(message().value).toBe("Keep this manual edit");
});

it("keeps a saved swap through mode changes and sends only the assigned pair to the model", async () => {
  act(() => root.render(<CreatorWorkspace scopeKey="store-a" locale="zh-CN" />));
  const product = (name: string) => act(() => host.querySelector<HTMLButtonElement>('dialog button[aria-label="' + name + '"]')!.click());
  click("调整商品分配", "手动选品");
  product("流苏针织毯");
  expect(button("核对分配").disabled).toBe(true);
  product("焦糖丝绒抱枕");
  click("核对分配", "确认分配", "单品活动");
  expect(picked()).toEqual(["Alex Parker", "Jamie Brooks"]);
  click("6 款均分", outreach);
  expect(message().value).toContain("Caramel cushion");
  expect(message().value).not.toContain("Fringed knit throw");
  vi.mocked(assist).mockRejectedValueOnce(new Error("offline"));
  await act(async () => button("AI 生成邀约").click());
  expect(vi.mocked(assist).mock.calls[0][0]).toMatchObject({ product: "户外折叠推车 + 焦糖丝绒抱枕", price: 124.98 });
  click("Grace Miller");
  expect(message().value).toContain("Fringed knit throw");
  click("重置", "确认重置", outreach);
  expect(message().value).toContain("Fringed knit throw");
});

it("rejects duplicate products and incomplete stored contracts", () => {
  const key = "agentverse:marketing:creators:bundles:v1:store-a";
  const mount = (version: number) => act(() => root.render(<CreatorWorkspace key={version} scopeKey="store-a" locale="zh-CN" />));
  mount(1);
  click(outreach);
  const data = JSON.parse(localStorage.getItem(key)!);
  localStorage.setItem(key, JSON.stringify({ ...data, ids: data.ids.slice(0, 2) }));
  mount(2);
  expect(picked()).toHaveLength(3);
  data.pairs[1] = data.pairs[0];
  localStorage.setItem(key, JSON.stringify(data));
  mount(3);
  expect(new Set([...host.querySelectorAll("aside ul li")].map(el => el.textContent)).size).toBe(6);
});

it("drags between creators by pointer, previews changes and preserves the approved draft on reopen", () => {
  act(() => root.render(<CreatorWorkspace scopeKey="demo" locale="zh-CN" />));
  click("调整商品分配");
  expect(button("Agent 智能选品").getAttribute("aria-pressed")).toBe("true");
  expect(host.querySelectorAll("dialog section")).toHaveLength(3);
  const order = () => [...host.querySelectorAll<HTMLButtonElement>("dialog button[data-sku]")].map(b => b.dataset.sku);
  const src = host.querySelector<HTMLButtonElement>('dialog button[data-sku="throw"]')!;
  const dest = host.querySelector<HTMLButtonElement>('dialog button[data-sku="pillow"]')!;
  const capture = vi.fn();
  const previous = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
  Object.defineProperty(src, "setPointerCapture", { value: capture });
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => dest.querySelector("strong") });
  const send = (type: string, x: number) => act(() => {
    src.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, pointerId: 2, button: 0 }));
  });
  try {
    send("pointerdown", 1);
    expect(capture).toHaveBeenCalledWith(2);
    send("pointermove", 70);
    expect(dest.dataset.drop).toBe("true");
    send("pointercancel", 70);
    expect(order()[1]).toBe("throw");
    send("pointerdown", 1);
    send("pointermove", 70);
    send("pointerup", 70);
  } finally {
    if (previous) Object.defineProperty(document, "elementFromPoint", previous);
    else Reflect.deleteProperty(document, "elementFromPoint");
  }
  const swapped = ["wagon", "pillow", "chair", "throw", "oak", "vase"];
  expect(order()).toEqual(swapped);
  expect(button("手动选品").getAttribute("aria-pressed")).toBe("true");
  const jamie = () => host.querySelector('aside ul[aria-label^="Jamie"]')!.textContent;
  expect(jamie()).toContain("流苏针织毯");
  click("核对分配");
  expect(host.querySelector("dialog")?.textContent).toContain("调整前");
  expect(jamie()).toContain("流苏针织毯");
  click("返回编辑");
  expect(order()).toEqual(swapped);
  click("核对分配", "确认分配");
  expect(jamie()).toContain("焦糖丝绒抱枕");
  click("调整商品分配");
  expect(order()).toEqual(swapped);
  click("Agent 智能选品", "核对分配", "取消");
  expect(jamie()).toContain("焦糖丝绒抱枕");
});

it("highlights filtered products, reverses a pair and makes assignments read-only after outreach", () => {
  act(() => root.render(<CreatorWorkspace scopeKey="demo" locale="zh-CN" />));
  click("调整商品分配", "手动选品");
  const field = host.querySelector<HTMLInputElement>('dialog input[type="search"]')!;
  change(field, "椅");
  expect(host.querySelectorAll('dialog button[data-dim="false"]')).toHaveLength(1);
  click("清空");
  const category = host.querySelector<HTMLSelectElement>("dialog select")!;
  act(() => {
    category.value = "furniture";
    category.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(host.querySelectorAll('dialog button[data-dim="false"]')).toHaveLength(2);
  click("互换主次");
  expect(host.querySelector<HTMLButtonElement>("dialog button[data-sku]")?.dataset.sku).toBe("throw");
  click("核对分配", "确认分配", outreach, "查看商品分配");
  expect(host.querySelector("dialog")?.textContent).toContain("本轮分配已锁定");
  expect(host.querySelector("dialog button[data-sku]")).toBeNull();
  expect(host.querySelector("dialog footer")).toBeNull();
});
