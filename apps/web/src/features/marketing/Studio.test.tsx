/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { localizedCopy } from "./data";
import { present, seed } from "./service";
import { makeDraft, variantLabel } from "./draft";
import { imageOutput } from "./imageOutput";
import { Studio } from "./Studio";
import type { Draft, Strategy, Translate, Workspace } from "./types";

vi.mock("./studio.module.css", () => ({ default: {} }));
vi.mock("./media.module.css", () => ({ default: {} }));
vi.mock("./creativeChat.module.css", () => ({ default: {} }));
vi.mock("./videoReferences.module.css", () => ({ default: {} }));

const zh: Translate = label => label;
const en: Translate = (_, label) => label;
const { products, assets } = present(seed(0, zh), zh);
const rug = products.find(item => item.id === "rug")!;
const scene = assets.find(asset => asset.id === "scene-rug")!;

let root: Root;
let host: HTMLDivElement;
const submit = vi.fn();
const rate = vi.fn();
let current: Draft;
let strategies: Strategy[];
function render(draft: Draft) {
  current = draft;
  const w: Workspace = {
    t: zh, products, assets, draft, submit, rate, setDraft: render, tasks: [], favorites: [], strategies, alerts: [],
    create: vi.fn(), viewAsset: vi.fn(), favorite: vi.fn(), review: vi.fn(), retry: vi.fn(), redo: vi.fn(),
    accept: vi.fn(), reject: vi.fn(), publish: vi.fn(), fix: vi.fn(), resolve: vi.fn(),
  };
  root.render(<Studio w={w} />);
}
function button(text: string) {
  const node = Array.from(host.querySelectorAll("button")).find(item => item.textContent === text);
  expect(node, text).toBeDefined();
  return node!;
}
function click(text: string) {
  act(() => button(text).click());
}
function field(label: string) {
  const node = [...host.querySelectorAll("label")].find(el => el.textContent?.startsWith(label));
  expect(node, label).toBeDefined();
  return node!;
}
function edit(node: HTMLInputElement | HTMLTextAreaElement, value: string) {
  act(() => {
    const proto = node instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(node, value);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function select(label: string, value: string) {
  const node = field(label).querySelector("select")!;
  act(() => {
    node.value = value;
    node.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function approveEveryShot(count: number) {
  for (let i = 0; i < count; i++) {
    expect(button("生成视频").disabled).toBe(true);
    click("通过此镜头");
  }
  expect(button("生成视频").disabled).toBe(false);
}

beforeEach(() => {
  strategies = [];
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

function amazonDraft() {
  const listing = {
    title: "オリジナルラグ", bullets: ["ふかふかの毛並み", "クリーム色", "長方形", "リビング用", "160 × 230 cm"],
    description: "リビングの足元に。" + "立体的な模様が浮かびます。".repeat(36),
    images: "白い背景で全体を写す。", video: "横から毛並みを撮影する。",
  };
  const plan: Strategy = {
    id: "amazon-jp", channel: "Amazon", market: "日本", language: "ja", productId: rug.id,
    sku: "RH-RUG-160230", spec: "160 × 230 cm", stock: 32, price: "¥9,980", offer: "优惠 10% · ¥8,982",
    point: rug.sellingPoint, reason: "款式相符", assetIds: [], stage: "making", amazonListing: listing,
  };
  strategies = [plan];
  const draft = makeDraft(rug, { kind: "copy", strategyId: plan.id, channel: plan.channel, language: plan.language,
    spec: plan.spec, copyText: [listing.title, ...listing.bullets, listing.description].join("\n\n"),
    prompt: [listing.title, plan.spec, plan.point].join(" · ") }, zh);
  return { plan, listing, draft };
}

it("keeps edits per Amazon copy format and uses each confirmed visual brief in Studio", () => {
  const { draft, plan, listing } = amazonDraft();
  act(() => render(draft));
  for (const text of ["亚马逊日本站", "库存 32", plan.sku, plan.spec, plan.price, plan.offer]) {
    expect(host.textContent).toContain(text);
  }
  for (const label of ["关联商品", "投放平台", "目标语言"]) {
    expect(field(label).querySelector("select")?.disabled).toBe(true);
  }
  const copy = () => field("本地化文案").querySelector("textarea")!;
  expect(copy().value.length).toBeGreaterThan(500);
  expect(copy().hasAttribute("maxlength")).toBe(false);
  click("加购买引导");
  const edited = draft.copyText + "\nお部屋に取り入れてみませんか。";
  expect(current.copyText).toBe(edited);
  click("商品标题");
  expect(copy().value).toBe(listing.title);
  edit(copy(), "編集したタイトル");
  click("五点描述");
  expect(copy().value).toBe(listing.bullets.join("\n"));
  click("商品描述");
  expect(copy().value).toBe(listing.description);
  click("完整文案");
  expect(copy().value).toBe(edited);
  click("商品标题");
  expect(copy().value).toBe("編集したタイトル");
  click("图片生成");
  expect(current).toMatchObject({ prompt: listing.images, copyText: "編集したタイトル" });
  edit(host.querySelector<HTMLTextAreaElement>("#marketing-brief")!, "新しい背景。");
  click("用作视频参考");
  expect(current).toMatchObject({ kind: "video", prompt: listing.video, copyText: "編集したタイトル" });
  click("生成分镜");
  expect(current.shots[0].prompt).toContain(listing.video);
  click("图片生成");
  expect(current.prompt).toBe("新しい背景。");
  click("恢复方案提示词");
  expect(current.prompt).toBe(listing.images);
  click("文案生成");
  expect(current).toMatchObject({ variant: "title", prompt: draft.prompt, copyText: "編集したタイトル" });
  click("生成文案");
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({ strategyId: plan.id, spec: plan.spec, channel: "Amazon",
    language: "ja", copyText: "編集したタイトル" }));
  expect(listing.title).toBe("オリジナルラグ");
});

it("blocks mismatched Amazon drafts and restores the approved brief when reusing a linked asset", () => {
  const { draft, listing } = amazonDraft();
  for (const patch of [{ productId: "bath" }, { spec: "200 × 300 cm" }, { channel: "Shopify" }, { language: "en" as const }]) {
    act(() => render({ ...draft, ...patch }));
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector("form")).toBeNull();
  }
  act(() => render(makeDraft(rug, { ...draft, kind: "image", spec: undefined, prompt: undefined }, zh)));
  click("生成图片");
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({ prompt: listing.images, spec: draft.spec }));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("keeps the variant id across locales and defaults to a compatible format on kind changes", () => {
  const video = makeDraft(rug, { kind: "video", variant: "white" }, zh);
  expect(video.variant).toBe("showcase");
  expect(variantLabel(video, en)).toBe("Showcase");
  expect(video.shots).toEqual([]);
  expect(makeDraft(rug, { ...video, kind: "copy" }, en)).toMatchObject({ variant: "description", shots: [] });
});

it("previews the downloadable detail and localized poster instead of duplicating the scene", () => {
  act(() => render(makeDraft(rug, {}, zh)));
  const preview = () => host.querySelector('a[aria-label="打开示例原图"] img')?.getAttribute("src");
  expect(preview()).toBe(rug.imageUrl);
  click("白底图");
  expect(preview()).toBe(rug.productUrl);
  click("细节图");
  expect(preview()).toBe("/marketing/rug-detail.webp");
  click("营销海报");
  expect(preview()).toBe("/marketing/rug-poster-ja.webp");
  select("目标语言", "th");
  expect(preview()).toBe("/marketing/rug-poster-th.webp");
  click("生成图片");
  const draft = submit.mock.calls[0][0] as Draft;
  expect(imageOutput(rug, draft.variant, draft.language)).toBe(preview());
});

it("takes an image into six product-only shots and requires a new review after editing a shot", () => {
  act(() => render(makeDraft(rug, {}, zh)));
  click("用作视频参考");
  expect(button("图生视频").getAttribute("aria-pressed")).toBe("true");
  select("目标语言", "vi");
  click("自然原木");
  expect(button("生成视频").disabled).toBe(true);
  expect(button("6 个镜头").getAttribute("aria-pressed")).toBe("true");
  click("生成分镜");
  expect(current.videoReferenceId).toBeUndefined();
  expect(current.shots).toHaveLength(6);
  expect(current.shots[0].prompt).toContain("参考图为首帧");
  expect(current.shots.every(shot => shot.prompt.includes("木纹"))).toBe(true);
  expect(current.shots[1].caption).toBe(localizedCopy("rug", "vi", "points"));
  approveEveryShot(6);
  const first = host.querySelector<HTMLButtonElement>('[aria-label="分镜时间轴"] button')!;
  act(() => first.click());
  edit(field("镜头名称").querySelector("input")!, "窗边开场");
  expect(current.shots.filter(shot => !shot.reviewed)).toHaveLength(1);
  expect(button("生成视频").disabled).toBe(true);
  click("通过此镜头");
  click("生成视频");
  expect(submit).toHaveBeenCalledTimes(1);
  const result = submit.mock.calls[0][0] as Draft;
  expect(result).toMatchObject({ referenceId: scene.id, kind: "video", variant: "animate", language: "vi" });
  expect(result.shots[0]).toMatchObject({ title: "窗边开场", reviewed: true });
});

it("uses a trending video's pacing for five shots while keeping the current product and its benefits", () => {
  act(() => render(makeDraft(rug, { kind: "video" }, zh)));
  click("5 个镜头");
  const point = field("商品卖点").querySelector("input")!;
  edit(point, " ");
  expect(button("生成分镜").disabled).toBe(true);
  edit(point, "沙发前的柔软脚感");
  click("查找爆款视频");
  const query = host.querySelector<HTMLInputElement>('dialog input[type="search"]')!;
  edit(query, "无此商品");
  expect(button("使用此参考").disabled).toBe(true);
  click("清空筛选");
  edit(query, "浴室吸水地垫");
  expect(host.querySelector("dialog video")?.getAttribute("src")).toBe("/marketing/bath.mp4");
  click("使用此参考");
  expect(host.querySelector("dialog")).toBeNull();
  expect(current).toMatchObject({ videoReferenceId: "video-bath", referenceFormat: "feature", productId: "rug" });
  click("生成分镜");
  expect(current.shots).toHaveLength(5);
  expect(current.shots[0].title).toBe("痛点切入");
  expect(current.shots.reduce((total, shot) => total + shot.seconds, 0)).toBe(15);
  const prompts = current.shots.map(shot => shot.prompt).join();
  expect(prompts).toContain("沙发前的柔软脚感");
  expect(prompts).not.toContain("浴室吸水地垫");
  approveEveryShot(5);
  click("生成视频");
  expect(submit).toHaveBeenCalledWith(current);
  click("换一个");
  click("仅用商品信息");
  expect(current.videoReferenceId).toBeUndefined();
  expect(current.referenceFormat).toBeUndefined();
  expect(button("生成视频").disabled).toBe(true);
});

it("requires confirmation to replace a stale board, clears its approvals and assigns a new feedback target", () => {
  act(() => render(makeDraft(rug, { kind: "video" }, zh)));
  click("生成分镜");
  const firstBoard = current.boardId;
  expect(firstBoard).toBeTruthy();
  click("满意");
  expect(rate).toHaveBeenCalledWith(firstBoard, "up");
  approveEveryShot(6);
  edit(field("营销文案").querySelector("textarea")!, "やさしい足ざわり。");
  expect(button("生成视频").disabled).toBe(true);
  expect(host.textContent).toContain("请重新生成分镜");
  click("重新生成分镜");
  click("取消");
  expect(current.boardId).toBe(firstBoard);
  expect(current.shots.every(s => s.reviewed)).toBe(true);
  click("重新生成分镜");
  click("确认重新生成");
  expect(current.boardId).not.toBe(firstBoard);
  expect(current.shots.every(s => !s.reviewed)).toBe(true);
  expect(current.shots[0].caption).toBe("やさしい足ざわり。");
  click("不满意");
  expect(rate).toHaveBeenCalledWith(current.boardId, "down");
  approveEveryShot(6);
});

it("extends a saved three-shot draft without losing edits or silently approving it", () => {
  const shots = [1, 2, 3].map(index => ({ title: "原镜头" + index, prompt: "原提示" + index, caption: "原字幕" + index, seconds: 5 }));
  act(() => render(makeDraft(rug, { kind: "video", shots }, zh)));
  expect(button("生成视频").disabled).toBe(true);
  click("扩展分镜");
  expect(current.shots).toHaveLength(6);
  expect([0, 2, 5].map(index => current.shots[index].title)).toEqual(shots.map(s => s.title));
  expect(current.shots.every(s => !s.reviewed)).toBe(true);
});

it("retains the chat-edited copy through image and video creation for the same product", () => {
  act(() => render(makeDraft(rug, { kind: "copy" }, zh)));
  edit(host.querySelector<HTMLInputElement>('[aria-label="输入修改要求"]')!, "文案改为「柔らかな朝。」");
  click("发送");
  expect(submit).not.toHaveBeenCalled();
  expect(field("本地化文案").querySelector("textarea")?.value).toBe("柔らかな朝。");
  click("图片生成");
  expect(field("营销文案").querySelector("textarea")?.value).toBe("柔らかな朝。");
  click("用作视频参考");
  expect(current.messages).toHaveLength(1);
  click("生成分镜");
  expect(current.shots[0].caption).toBe("柔らかな朝。");
});

it("drops linked strategy, alert and reference when changing product, but locks the product during redo", () => {
  const draft = makeDraft(rug, { strategyId: "s1", alertId: "a1", referenceId: scene.id }, zh);
  act(() => render(draft));
  select("关联商品", "chair");
  click("生成图片");
  const result = submit.mock.calls[0][0] as Draft;
  expect(result.productId).toBe("chair");
  expect([result.strategyId, result.alertId, result.referenceId]).toEqual([undefined, undefined, undefined]);
  act(() => render({ ...draft, redoId: "redo1", prompt: "  " }));
  expect(field("关联商品").querySelector("select")?.disabled).toBe(true);
  expect(button("视频生成").disabled).toBe(true);
  expect(button("文案生成").disabled).toBe(true);
  expect(host.textContent).not.toContain("用作视频参考");
  expect(button("生成图片").disabled).toBe(true);
  edit(host.querySelector<HTMLTextAreaElement>("#marketing-brief")!, "重新调整光线");
  click("细节图");
  click("生成图片");
  expect(submit).toHaveBeenLastCalledWith(expect.objectContaining({
    productId: rug.id, redoId: "redo1", referenceId: scene.id, prompt: "重新调整光线", variant: "detail",
  }));
});
