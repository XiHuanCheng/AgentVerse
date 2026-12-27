/** @vitest-environment happy-dom */
import React, { act } from "react";
import { ROUTE_MODELS } from "@datafoundry/contracts";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { requestAmazonListing } from "../features/marketing/amazonListingClient";
import { loadDemo, storageKey } from "../features/marketing/service";
import ModuleContent from "./ModuleContent";

vi.mock("./previews/preview.module.css", () => ({ default: {} }));
vi.mock("../features/guide/guide.module.css", () => ({ default: {} }));
vi.mock("../features/bizpilot/bizpilot.module.css", () => ({ default: {} }));

vi.mock("../features/marketing/posters.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/marketing.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/amazonSelection.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/amazonProgress.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/amazonListing.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/amazonListingClient", () => ({ requestAmazonListing: vi.fn() }));
vi.mock("../features/marketing/amazonCollectionsClient", () => ({
  saveCollection: vi.fn(async (items: unknown[]) => ({ saved: items.length, created: 1 })),
}));
vi.mock("../features/marketing/creativeChat.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/creators/creators.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/creators/details.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/creators/discovery.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/creators/outreach.module.css", () => ({ default: {} }));
vi.mock("../features/marketing/creators/report.module.css", () => ({ default: {} }));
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
    mode, model: ROUTE_MODELS[mode].modelName,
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

it.each(["plane"] as const)(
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

it("switches modules and renders the WhatsApp shopping guide console in English", () => {
  render("plane");
  click("服务监控");
  render("guide", "en");
  expect(host.textContent).toContain("WhatsApp Business");
  expect(host.textContent).toContain("Hannah Miller");
  expect(host.textContent).toContain("+44 7700 900412");
  click("Tracking");
  expect(host.textContent).toContain("Bangkok");
});

it("filters WhatsApp buyer threads, sends replies, and links tracking back to chat", () => {
  render("guide");
  input("search", "泰国");
  expect(host.textContent).toContain("Nattapong S.");
  expect(host.textContent).toContain("曼谷分拨中心");
  expect(host.textContent).toContain("TH-2018");
  click("直接发送");
  expect(host.textContent).toContain("人工客服 · Lin");
  click("运单追踪");
  expect(host.textContent).toContain("等待本地配送");
  click("打开对应 WhatsApp 会话");
  expect(host.textContent).toContain("+66 81 924 5530");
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

const listingMode = () => host.querySelector<HTMLSelectElement>('select[aria-label="Listing 生成模式"]');

function reviewAmazonPick() {
  expect(listingMode()).toBeNull();
  click("采纳到上品策略");
  expect(host.querySelector('[aria-current="step"]')?.textContent).toContain("上品策略");
  const review = host.querySelector<HTMLDialogElement>('dialog[open][aria-label="上品策略详情"]')!;
  expect(review).not.toBeNull();
  expect(listingMode()).toBeNull();
  expect(requestAmazonListing).not.toHaveBeenCalled();
  return review;
}

function confirmAmazonStrategy() {
  click("确认并制作");
  expect(host.querySelector('[aria-current="step"]')?.textContent).toContain("制作上架");
  expect(host.textContent).toContain("制作 Amazon Listing");
  expect(requestAmazonListing).not.toHaveBeenCalled();
  return listingMode()!;
}

async function generateAmazonListing() {
  expect(requestAmazonListing).not.toHaveBeenCalled();
  click("生成 Listing");
  expect(host.querySelector('progress[aria-label="生成中"]')).not.toBeNull();
  await act(async () => {
    await new Promise<void>(resolve => queueMicrotask(resolve));
  });
  expect(requestAmazonListing).toHaveBeenCalledTimes(1);
  return vi.mocked(requestAmazonListing).mock.calls[0][0];
}

it("offers three Listing tiers and two explicit standard providers in English without generating", () => {
  render("marketing", "en");
  click("AI product selection");
  click("Skip");
  expect(host.querySelector('select[aria-label="Listing mode"]')).toBeNull();
  click("Review strategy");
  expect(host.querySelector('select[aria-label="Listing mode"]')).toBeNull();
  click("Confirm & create");
  const mode = host.querySelector<HTMLSelectElement>('select[aria-label="Listing mode"]')!;
  expect(Array.from(mode.options, option => option.textContent)).toEqual(["Advanced · Doubao", "Standard", "Fast · DeepSeek"]);
  const provider = host.querySelector<HTMLSelectElement>('select[aria-label="Standard model"]')!;
  expect(Array.from(provider.options, option => option.textContent)).toEqual(["GLM-4.7-Flash · Free", "Qwen3.7-Plus · Metered"]);
  expect(requestAmazonListing).not.toHaveBeenCalled();
});

it.each(["advanced", "standard-qwen"] as const)("only sends the explicitly selected %s route on generation", async route => {
  render("marketing");
  click("AI 选品");
  click("跳过");
  reviewAmazonPick();
  confirmAmazonStrategy();
  const selector = route === "advanced" ? "Listing 生成模式" : "标准模型";
  const select = host.querySelector<HTMLSelectElement>(`select[aria-label="${selector}"]`)!;
  act(() => { select.value = route; select.dispatchEvent(new Event("change", { bubbles: true })); });
  if (route === "advanced") {
    expect(host.querySelector('select[aria-label="标准模型"]')).toBeNull();
    expect(host.textContent).toContain("豆包 Seed 2.1 Lite 按量计费，试用额度以火山方舟账户为准");
  } else {
    expect(select.selectedOptions[0].textContent).toContain("按量计费");
    expect(host.querySelector<HTMLSelectElement>('select[aria-label="Listing 生成模式"]')!.value).toBe("standard");
  }
  const request = await generateAmazonListing();
  expect(request.mode).toBe(route);
  expect(host.textContent).toContain(`${route === "advanced" ? "高级" : "标准"} · ${ROUTE_MODELS[route].modelName}`);
});

it("opens listings directly, keeps a manual tier across groups and passes it to strategy review", () => {
  render("marketing");
  click("商品上架");
  expect(host.querySelector('[role="progressbar"]')).toBeNull();
  expect(host.textContent).not.toContain("多平台选品");
  expect(host.textContent).toContain("自家商品推荐");
  const tier = () => host.querySelector<HTMLSelectElement>('select[aria-label="确认层级 RH-ENTRY-4575"]')!;
  const first = tier();
  expect([...first.options].map(option => option.value)).toEqual(["A", "B", "C"]);
  expect(host.querySelectorAll('article select[aria-label^="确认层级 "]')).toHaveLength(7);
  act(() => { first.value = "B"; first.dispatchEvent(new Event("change", { bubbles: true })); });
  click("在售优化");
  expect(host.querySelectorAll('article select[aria-label^="确认层级 "]')).toHaveLength(3);
  click("潜力新品");
  expect(tier().value).toBe("B");
  const review = reviewAmazonPick();
  expect(review.textContent).toContain("B · 测试");
  expect(review.textContent).toContain("RH-ENTRY-4575");
  confirmAmazonStrategy();
});

it("clears the tier filter when reclassifying a visible Amazon recommendation", () => {
  render("marketing");
  click("商品上架");
  const tier = () => host.querySelector<HTMLSelectElement>('select[aria-label="确认层级 RH-ENTRY-4575"]')!;
  const activeFilter = () => host.querySelector('[aria-label="按层级筛选"] [aria-pressed="true"]')?.textContent;
  const original = tier().value;
  click(tier().selectedOptions[0].textContent!);
  expect(activeFilter()).toContain(original);
  const selected = tier();
  const next = original === "A" ? "B" : "A";
  act(() => { selected.value = next; selected.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(activeFilter()).toBe("全部 7");
  expect(host.querySelectorAll("article")).toHaveLength(7);
  expect(tier().value).toBe(next);
});

it("returns to Amazon results immediately and reopens the same strategy without duplicating it", () => {
  render("marketing");
  click("AI 选品");
  expect(host.querySelector('[role="progressbar"][aria-label="选品进度"]')).not.toBeNull();
  click("跳过");
  expect(host.textContent).not.toContain("多平台选品");
  const review = reviewAmazonPick();
  const plans = () => loadDemo(storageKey("preview"), zh => zh).amazonPlans;
  const original = plans();
  expect(original).toMatchObject([{ sku: "RH-ENTRY-4575", stage: "pending" }]);
  act(() => review.querySelector<HTMLButtonElement>('button[aria-label="关闭"]')!.click());
  expect(host.textContent).toContain("本次选品1");
  click("待审核");
  expect(buttons("button").filter(b => b.textContent === "采纳并制作").length).toBeGreaterThan(1);
  click("本次选品");
  expect(buttons("button").filter(b => b.textContent === "确认并制作")).toHaveLength(1);
  click("选品分层");
  expect(host.querySelector('[role="progressbar"]')).toBeNull();
  expect(host.querySelector("article")?.textContent).toContain("RH-ENTRY-4575");
  expect(host.querySelector("article")?.textContent).not.toContain("采纳到上品策略");
  click("查看上品策略");
  expect(host.querySelector('dialog[open][aria-label="上品策略详情"]')?.textContent).toContain("RH-ENTRY-4575");
  expect(plans()).toEqual(original);
  expect(requestAmazonListing).not.toHaveBeenCalled();
});

it("discloses missing claims and sends the reviewed selling point only on explicit generation with free GLM", async () => {
  render("marketing");
  click("AI 选品");
  click("跳过");
  expect(host.textContent).toContain("模拟竞品");
  expect(host.textContent).toContain("导入采集文件");
  const first = host.querySelector("article")!;
  expect(first.textContent).toContain("2 款同类竞品中，2 款提到「刮沙除尘」");
  expect(first.textContent).toContain("上架前核实「厚度与开门间隙」");
  expect(first.textContent).toContain("2 款尺寸相近");
  expect(first.textContent).toContain("竞品标价中位数 $20.00");
  expect(first.textContent).toContain("RH-ENTRY-4575");
  const review = reviewAmazonPick();
  expect(review.textContent).toContain("RH-ENTRY-4575");
  const point = review.querySelector<HTMLTextAreaElement>("#amazon-point")!;
  const edited = "椰棕纤维，适合玄关刮沙除尘";
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(point, edited);
    point.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const mode = confirmAmazonStrategy();
  expect(mode.value).toBe("standard");
  expect(mode.selectedOptions[0].textContent).toBe("标准");
  const provider = host.querySelector<HTMLSelectElement>('select[aria-label="标准模型"]')!;
  expect(provider.selectedOptions[0].textContent).toBe("智谱 GLM-4.7-Flash · 免费");
  const request = await generateAmazonListing();
  expect(request).toMatchObject({ mode: "standard", product: { sku: "RH-ENTRY-4575", spec: "45 × 75 cm", sellingPoint: edited } });
  expect(host.textContent).toContain("标准 · " + ROUTE_MODELS.standard.modelName);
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
  const receive = (origin: string) => act(async () => {
    window.dispatchEvent(new MessageEvent("message", { source: window, origin,
      data: { type: "datafoundry:amazon-selection", payload } }));
  });
  await receive("https://unrelated.example");
  expect(host.textContent).not.toContain("B000000011");
  await receive(location.origin);
  expect(host.textContent).toContain("采集预览");
  expect(host.textContent).toContain("B000000011");
  click("取消");
  expect(host.textContent).not.toContain("B000000011");
  await receive(location.origin);
  // happy-dom flags even 3 and 15 as step mismatches for step="0.01".
  act(() => { host.querySelector('button[type="submit"]')!.closest("form")!
    .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  click("跳过");
  expect(host.textContent).toContain("资料不全");
  expect(host.textContent).toContain("弧线玄关地垫");
  expect(host.textContent).not.toContain("浴室吸水地垫");
  click("60 × 90 cm");
  expect(host.textContent).toContain("$23.75");
  const review = reviewAmazonPick();
  expect(review.textContent).toContain("RH-ENTRY-6090");
  const mode = confirmAmazonStrategy();
  act(() => { mode.value = "fast"; mode.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(mode.selectedOptions[0].textContent).toBe("快速 · DeepSeek");
  const request = await generateAmazonListing();
  expect(request).toMatchObject({
    mode: "fast", product: { sku: "RH-ENTRY-6090", spec: "60 × 90 cm" },
    market: [{ bullets: ["Non-slip backing"], positive: ["Collects dirt"], negative: [] }],
  });
  expect(host.textContent).toContain("快速 · " + ROUTE_MODELS.fast.modelName);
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
  expect(host.querySelector('[role="progressbar"]')).toBeNull();
  expect(host.textContent).toContain("插件导入");
  expect(host.textContent).toContain("B000000011");
  click("制作上架");
  expect(host.textContent).toContain("60 × 90 cm");
  click("运营总览");
  click("AI 选品");
  click("跳过");
  expect(host.textContent).toContain("插件导入");
  click("新建分析");
  click("返回上次分析");
  expect(host.textContent).toContain("弧线玄关地垫");
});

it("keeps a previously tiered SKU usable through strategy, copy edits and persistent result feedback", () => {
  vi.useFakeTimers();
  const key = storageKey("preview");
  const state = loadDemo(key, zh => zh);
  state.picks = { "pick-rug-th": "B" };
  localStorage.setItem(key, JSON.stringify(state));
  render("marketing");
  click("商品上架");
  click("上品策略");
  expect(host.querySelector('[aria-current="step"]')?.textContent).toContain("上品策略");
  expect(host.textContent).toContain("B · 测试 · 160 × 230 cm");
  expect(host.textContent).toContain("ส่งฟรี");
  click("待审核");
  input("search", "RH-RUG-160230");
  expect(buttons("button").filter(b => b.textContent === "采纳并制作")).toHaveLength(1);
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

it("renders dedicated BizPilot role subpages with only authorized MCP, sub-agents, skills and A2UI workflows", () => {
  render("bizpilot-sales");
  expect(host.textContent).toContain("group:sales_b2b");
  expect(host.textContent).toContain("CRM-MCP");
  expect(host.textContent).not.toContain("Finance 财务");
  expect(host.textContent).not.toContain("越权边界测试");
  expect(host.textContent).toContain("DDP 报价核算 Agent");
  expect(host.textContent).toContain("/ddp-quote-sop");
  expect(host.textContent).toContain("仅供应链/财务");

  // Manual unauthorized prompt in composer is still blocked by ACL
  const textarea = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="BizPilot AI 副驾驶输入框"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textarea, "查一下 BP-18 工厂底价");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  click("执行");
  expect(host.textContent).toContain("403 ACL_DENIED");
  expect(host.textContent).toContain("scope:erp.factory_cost");

  click("AI 核算并生成报价单");
  expect(host.textContent).toContain("A2UI 动态报价单 · SO-1028");
  click("生成并发送报价单");
  expect(host.textContent).toContain("已发报价单");

  render("bizpilot-supply");
  expect(host.textContent).toContain("group:supply_chain");
  expect(host.textContent).toContain("ERP-Sourcing-MCP");
  expect(host.textContent).not.toContain("CRM 客户");
  expect(host.textContent).toContain("断货预测 Agent");
  expect(host.textContent).toContain("/split-po-optimizer");
  click("AI 比价并拟采购单");
  expect(host.textContent).toContain("A2UI 补货采购单 · PO-2026-089");
  click("提交并挂起 R3 审批");
  expect(host.textContent).toContain("R3 挂起待主管审批");
  click("模拟主管批准生效");
  expect(host.textContent).toContain("已批准下发工厂");

  render("bizpilot-logistics");
  expect(host.textContent).toContain("TMS-Customs-MCP");
  expect(host.textContent).toContain("清关异常处置 Agent");
  render("bizpilot-finance");
  expect(host.textContent).toContain("Finance-Audit-MCP");
  expect(host.textContent).toContain("多平台对账稽核 Agent");
});
