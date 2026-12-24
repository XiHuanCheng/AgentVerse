/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { requestAmazonListing } from "../features/marketing";
import ModuleContent from "./ModuleContent";

vi.mock("./previews/preview.module.css", () => ({ default: {} }));

vi.mock("../features/marketing/posters.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/marketing.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/selection.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/amazonSelection.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/amazonListing.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/amazonListingClient", () => ({ requestAmazonListing: vi.fn() }));
vi.mock("../features/marketing/creativeChat.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/videoReferences.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/studio.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/media.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/business.module.css", () => ({ default: {} }));

let root: Root;
let host: HTMLDivElement;
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", fetchMock);
  vi.mocked(requestAmazonListing).mockReset().mockImplementation(async ({ mode, product }) => ({
    mode, model: mode === "fast" ? "deepseek-flash" : "gpt-5",
    listing: {
      title: `Door mat ${product.spec}`, bullets: ["Size", "Shape", "Pattern", "Placement", "Use"],
      description: "An entryway mat.", images: "Show the front door.", video: "Show placement.",
    },
    evidence: { focus: "玄关", review: "除尘", verify: "厚度" },
  }));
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

function render(module: React.ComponentProps<typeof ModuleContent>["module"], locale: "zh-CN" | "en" = "zh-CN") {
  act(() => root.render(<ModuleContent module={module} locale={locale} />));
}

function buttons(selector: string) {
  return Array.from(host.querySelectorAll<HTMLButtonElement>(selector));
}

function click(label: string) {
  // A task drawer and its confirmation can both be open above matching row actions.
  const dialogs = [...host.querySelectorAll("dialog[open]")].reverse();
  const candidates = [...dialogs, host].map(scope => [...scope.querySelectorAll("button")]);
  const target = candidates.map(items => items.find(b => b.textContent?.trim() === label)
    ?? items.find(b => b.textContent?.includes(label))).find(Boolean);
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

it("keeps studio work separate when opening and resetting the creator campaign", () => {
  render("marketing");
  click("采纳并制作");
  const studio = localStorage.getItem("agentverse:marketing:v1:preview");
  expect(studio).toContain("日本");
  render("marketing-creators");
  expect(host.textContent).toContain("户外折叠推车");
  click("生成邀约与拍摄单");
  expect(host.textContent).toContain("英文邀约");
  click("重置");
  click("确认重置");
  expect(localStorage.getItem("agentverse:marketing:v1:preview")).toBe(studio);
  render("marketing", "en");
  expect(buttons('[role="tab"]')).toHaveLength(6);
});

it("keeps reset behind a confirmation on the overview only", () => {
  render("marketing");
  expect(host.textContent).not.toContain("瑞和科技 · 示例数据");
  expect(host.querySelector("header button[aria-haspopup=dialog]")).toBeNull();
  click("重置工作台");
  expect(host.querySelector("dialog[open]")?.textContent).toContain("确认重置");
  click("取消");
  expect(host.querySelector("dialog[open]")).toBeNull();
  click("生成任务");
  expect(host.textContent).not.toContain("重置工作台");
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
  expect(host.textContent).not.toContain("Ruihe · Sample data");
});

async function acceptAmazonPick() {
  expect(requestAmazonListing).not.toHaveBeenCalled();
  click("采纳并制作");
  expect(host.querySelector('progress[aria-label="生成中"]')).not.toBeNull();
  await act(async () => {
    await new Promise<void>(resolve => queueMicrotask(resolve));
  });
  expect(requestAmazonListing).toHaveBeenCalledTimes(1);
  return vi.mocked(requestAmazonListing).mock.calls[0][0];
}

it("opens with actionable example results, discloses missing product claims and defaults to standard GPT", async () => {
  render("marketing");
  click("AI 选品");
  expect(host.textContent).toContain("模拟竞品");
  expect(host.textContent).toContain("导入采集文件");
  const first = host.querySelector("article")!;
  expect(first.textContent).toContain("2 款同类竞品中，2 款提到「刮沙除尘」");
  expect(first.textContent).toContain("上架前核实「厚度与开门间隙」");
  expect(first.textContent).toContain("2 款尺寸相近");
  expect(first.textContent).toContain("竞品标价中位数 $20.00");
  expect(first.textContent).toContain("RH-ENTRY-4575");
  const mode = host.querySelector<HTMLSelectElement>('select[aria-label="Listing 生成模式"]')!;
  expect(mode.value).toBe("standard");
  expect(mode.selectedOptions[0].textContent).toBe("标准 · GPT");
  const request = await acceptAmazonPick();
  expect(request).toMatchObject({ mode: "standard", product: { sku: "RH-ENTRY-4575", spec: "45 × 75 cm" } });
  expect(host.textContent).toContain("标准 · gpt-5");
  const title = host.querySelector<HTMLTextAreaElement>('textarea[lang="en"]')!;
  expect(title.value).toContain("45 × 75 cm");
  expect(title.value).not.toMatch(/thin|low profile/i);
});

it("previews a same-window batch, saves only on confirmation and keeps the chosen SKU from fast DeepSeek to Studio", async () => {
  render("marketing");
  click("AI 选品");
  const payload = { version: 1, items: [{
    site: "US", asin: "B000000011", title: "Other brand Non-slip Coir Door Mat 45 x 75 cm",
    url: "https://www.amazon.com/dp/B000000011", capturedAt: "2026-04-21T03:04:05Z",
    price: 120, bullets: ["Non-slip backing"], positive: ["Collects dirt"], negative: [],
  }] };
  const receive = (origin: string) => act(() => {
    window.dispatchEvent(new MessageEvent("message", { source: window, origin,
      data: { type: "datafoundry:amazon-selection", payload } }));
  });
  receive("https://unrelated.example");
  expect(host.textContent).not.toContain("B000000011");
  receive(location.origin);
  expect(host.textContent).toContain("采集预览");
  expect(host.textContent).toContain("B000000011");
  click("取消");
  expect(host.textContent).not.toContain("B000000011");
  receive(location.origin);
  // happy-dom flags even 3 and 15 as step mismatches for step="0.01".
  act(() => { host.querySelector('button[type="submit"]')!.closest("form")!
    .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  expect(host.textContent).toContain("资料不全");
  expect(host.textContent).toContain("弧线玄关地垫");
  expect(host.textContent).not.toContain("浴室吸水地垫");
  click("60 × 90 cm");
  expect(host.textContent).toContain("$23.75");
  const mode = host.querySelector<HTMLSelectElement>('select[aria-label="Listing 生成模式"]')!;
  act(() => { mode.value = "fast"; mode.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(mode.selectedOptions[0].textContent).toBe("快速 · DeepSeek");
  const request = await acceptAmazonPick();
  expect(request).toMatchObject({
    mode: "fast", product: { sku: "RH-ENTRY-6090", spec: "60 × 90 cm" },
    market: [{ bullets: ["Non-slip backing"], positive: ["Collects dirt"], negative: [] }],
  });
  expect(host.textContent).toContain("快速 · deepseek-flash");
  expect(host.textContent).toContain("RH-ENTRY-6090");
  const title = host.querySelector<HTMLTextAreaElement>('textarea[lang="en"]')!;
  expect(title.value).toContain("60 × 90 cm");
  expect(title.value).not.toMatch(/other brand|non-slip/i);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(title, "My door mat 60 × 90 cm");
    title.dispatchEvent(new Event("input", { bubbles: true }));
  });
  click("确认并交给创作中心");
  expect(host.textContent).toContain("RH-ENTRY-6090");
  expect(host.querySelector<HTMLTextAreaElement>('textarea[lang="en"]')!.value).toContain("My door mat");
  render("plane");
  render("marketing");
  click("商品上架");
  click("制作上架");
  expect(host.textContent).toContain("60 × 90 cm");
  click("运营总览");
  click("AI 选品");
  expect(host.textContent).toContain("插件导入");
  click("新建分析");
  click("返回上次分析");
  expect(host.textContent).toContain("弧线玄关地垫");
});

it("takes a manually tiered SKU through strategy, copy edits and persistent result feedback", () => {
  vi.useFakeTimers();
  render("marketing");
  click("AI 选品");
  click("多平台选品");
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

it("regenerates approved copy with the same settings and preserves the saved version and its rating", () => {
  vi.useFakeTimers();
  render("marketing");
  click("创作中心");
  const copy = "柔软绒面，给冬日客厅多一点暖意";
  input("text", "文案改为 " + copy);
  click("发送");
  click("生成文案");
  act(() => { vi.advanceTimersByTime(3200); });
  click("审核入库");
  expect(host.querySelector("dialog[open] blockquote")?.textContent).toBe(copy);
  const firstTask = host.querySelector("dialog[open] small")?.textContent;
  expect(firstTask).toContain("任务编号");
  act(() => host.querySelector<HTMLButtonElement>('dialog[open] button[aria-label="关闭"]')!.click());

  const rows = () => [...host.querySelectorAll('article[data-kind="copy"]')];
  const before = rows().length;
  const row = rows()[0];
  const dislike = [...row.querySelectorAll("button")].find(b => b.textContent === "不满意")!;
  for (const selected of ["true", "false", "true"]) {
    act(() => dislike.click());
    expect(dislike.getAttribute("aria-pressed")).toBe(selected);
  }
  act(() => [...row.querySelectorAll("button")].find(b => b.textContent === "重新生成")!.click());
  click("按原参数生成");
  expect(rows()).toHaveLength(before + 1);
  expect(host.querySelector("dialog[open]")?.textContent).toContain("排队中");
  act(() => { vi.advanceTimersByTime(3200); });
  expect(host.querySelector("dialog[open] blockquote")?.textContent).toBe(copy);
  expect(host.querySelector("dialog[open] small")?.textContent).not.toBe(firstTask);
  expect(buttons('dialog[open] button[aria-pressed="true"]')).toHaveLength(0);
  click("满意");
  click("审核入库");

  render("plane");
  render("marketing");
  click("素材库");
  click("营销文案");
  input("search", copy);
  const versions = buttons('article button[aria-haspopup="dialog"]');
  expect(versions).toHaveLength(2);
  for (const [index, version] of versions.entries()) {
    act(() => version.click());
    expect(host.querySelector("dialog[open] blockquote")?.textContent).toBe(copy);
    expect(buttons('dialog[open] button[aria-pressed="true"]').map(b => b.textContent))
      .toEqual([index === 0 ? "满意" : "不满意"]);
    act(() => host.querySelector<HTMLButtonElement>('dialog[open] button[aria-label="关闭"]')!.click());
  }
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
