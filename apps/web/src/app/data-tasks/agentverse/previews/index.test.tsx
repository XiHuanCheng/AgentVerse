/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModulePreview } from "./index";

vi.mock("./preview.module.css", () => ({ default: {} }));
vi.mock("../marketing/marketing.module.css", () => ({ default: {} }));
vi.mock("../marketing/selection.module.css", () => ({ default: {} }));
vi.mock("../marketing/creativeChat.module.css", () => ({ default: {} }));
vi.mock("../marketing/videoReferences.module.css", () => ({ default: {} }));
vi.mock("../marketing/studio.module.css", () => ({ default: {} }));
vi.mock("../marketing/media.module.css", () => ({ default: {} }));
vi.mock("../marketing/business.module.css", () => ({ default: {} }));

let root: Root;
let host: HTMLDivElement;
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", fetchMock);
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(fetchMock).not.toHaveBeenCalled();
});

function render(module: React.ComponentProps<typeof ModulePreview>["module"], locale: "zh-CN" | "en" = "zh-CN") {
  act(() => root.render(<ModulePreview module={module} locale={locale} />));
}

function buttons(selector: string) {
  return Array.from(host.querySelectorAll<HTMLButtonElement>(selector));
}

function click(label: string) {
  const target = buttons("button").find(b => b.textContent?.includes(label));
  expect(target, label).toBeDefined();
  act(() => target!.click());
}

function input(type: string, text: string) {
  const target = host.querySelector<HTMLInputElement>(`input[type="${type}"]`)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it.each(["plane", "guide", "bizpilot"] as const)(
  "%s labels every section as sample data, with filterable selectable rows", module => {
    render(module);
    for (const tab of buttons('[role="tab"]')) {
      act(() => tab.click());
      expect(host.textContent).toContain("功能预览 · 示例数据");
      expect(tab.getAttribute("aria-selected")).toBe("true");
      const previous = host.querySelector("h2")?.textContent;
      const second = buttons("[aria-pressed]")[1];
      act(() => second.click());
      expect(second.getAttribute("aria-pressed")).toBe("true");
      expect(host.querySelector("h2")?.textContent).not.toBe(previous);
      input("search", "nonexistent");
      expect(host.querySelector("h2")).toBeNull();
      click("清空筛选");
      expect(buttons("[aria-pressed]")[1].getAttribute("aria-pressed")).toBe("true");
    }
  },
);

it("switches modules and moves between tabs with the keyboard", () => {
  render("plane");
  click("服务监控");
  render("guide", "en");
  expect(host.textContent).toContain("Preview · Sample data");
  expect(host.textContent).toContain("Can this bag hold");
  const first = buttons('[role="tab"]')[0];
  act(() => { first.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })); });
  expect(document.activeElement?.textContent).toBe("Tracking");
  expect(host.textContent).toContain("Bangkok");
});

it("selects the right locale, translation and shipment for a buyer", () => {
  render("guide");
  input("search", "泰国");
  expect(host.textContent).toContain("曼谷分拨中心");
  expect(host.textContent).toContain("TH-2018");
  click("物流查询");
  expect(host.textContent).toContain("等待本地配送");
});

it("runs the rug campaign from strategy through approval, listing and remediation", () => {
  vi.useFakeTimers();
  render("marketing");
  expect(buttons('[role="tab"]')).toHaveLength(6);
  click("采纳并制作");
  expect(host.querySelector<HTMLTextAreaElement>("#marketing-brief")?.value).toContain("日本");
  click("生成文案");
  act(() => { vi.advanceTimersByTime(3200); });
  click("审核入库");
  click("用文案做图");
  click("生成图片");
  expect(host.querySelector("dialog[open]")?.textContent).toContain("排队中");
  act(() => { vi.advanceTimersByTime(6000); });
  click("审核入库");
  click("图生视频");
  click("生成分镜");
  expect(buttons('[aria-label="分镜时间轴"] button')).toHaveLength(6);
  for (let i = 0; i < 6; i++) click("通过此镜头");
  click("生成视频");
  // Reload the module while the video is in flight.
  render("plane");
  act(() => { vi.advanceTimersByTime(9500); });
  render("marketing");
  click("生成任务");
  click("去审核");
  expect(host.querySelector("dialog video")?.getAttribute("src")).toBe("/marketing/rug.mp4");
  click("审核入库");
  click("查看素材");
  expect(host.querySelector("dialog[open]")?.textContent).toContain("奶油风客厅地毯");
  click("商品上架");
  click("制作上架");
  click("模拟上架");
  click("监控预警");
  const first = buttons("button[aria-label]").find(b => b.getAttribute("aria-label")?.includes("查看预警详情，奶油风客厅地毯"));
  expect(first).toBeDefined();
  act(() => first!.click());
  click("采纳整改建议");
  expect(host.querySelector<HTMLTextAreaElement>("#marketing-brief")?.value).toContain("更换客厅场景主图");
  render("marketing", "en");
  expect(host.textContent).toContain("Alert follow-up");
  expect(host.textContent).toContain("Ruihe · Sample data");
});

it("takes a manually tiered SKU through strategy, copy edits and persistent result feedback", () => {
  vi.useFakeTimers();
  render("marketing");
  click("AI 选品");
  expect(host.querySelectorAll("article")).toHaveLength(24);
  const tier = host.querySelector<HTMLSelectElement>('select[aria-label="确认层级 RH-RUG-160230"]')!;
  act(() => { tier.value = "B"; tier.dispatchEvent(new Event("change", { bubbles: true })); });
  click("确认分层并生成策略");
  expect(host.querySelector('[aria-current="step"]')?.textContent).toContain("上品策略");
  expect(host.textContent).toContain("B · 测试 · 160 × 230 cm");
  expect(host.textContent).toContain("ส่งฟรี");
  expect(host.textContent).toContain("本次选品1");
  expect(buttons("button").filter(b => b.textContent === "采纳并制作")).toHaveLength(1);
  click("待审核");
  expect(buttons("button").filter(b => b.textContent === "采纳并制作").length).toBeGreaterThan(1);
  click("本次选品");
  click("详情");
  expect(host.querySelector("dialog[open]")?.textContent).toContain("小批量包邮测试");
  click("采纳并制作");
  expect(host.querySelector<HTMLTextAreaElement>("#marketing-brief")?.value).toContain("160 × 230 cm");
  input("text", "文案改为 ห้องนั่งเล่น 160 × 230 cm");
  click("发送");
  click("生成文案");
  act(() => { vi.advanceTimersByTime(3200); });
  expect(host.querySelector("dialog[open]")?.textContent).toContain("ห้องนั่งเล่น 160 × 230 cm");
  click("不满意");
  click("满意");
  click("审核入库");
  render("plane");
  render("marketing");
  click("生成任务");
  click("查看成果");
  click("查看素材");
  const votes = buttons("dialog [role=group] button[aria-pressed]");
  expect(votes.find(b => b.textContent === "满意")?.getAttribute("aria-pressed")).toBe("true");
  expect(votes.find(b => b.textContent === "不满意")?.getAttribute("aria-pressed")).toBe("false");
  click("商品上架");
  click("制作上架");
  expect(host.textContent).toContain("B · 测试 · 160 × 230 cm");
});

it("updates the quote without performing any writes", () => {
  render("bizpilot");
  click("查货报价");
  input("number", "200");
  expect(host.querySelector("output")?.textContent).toContain("$5,600");
  input("number", "769");
  expect(host.querySelector("output")?.textContent).toContain("1 至 768");
  click("保温杯");
  expect(host.querySelector("output")?.textContent).toContain("$1,200");
});
