/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Assets } from "./Assets";
import { Tasks } from "./Tasks";
import { approve, enqueue, present, seed } from "./service";
import type { Asset, Draft, Status, Task, Workspace } from "./types";

vi.mock("./media.module.css", () => ({ default: {} }));

const draft: Draft = {
  productId: "rug", kind: "image", variant: "scene", channel: "Shopee", language: "ja",
  prompt: "Warm light", style: "warm", shots: [], strategyId: "s1",
};
const image: Asset = {
  productId: "rug", id: "a1", kind: "scene", channel: "Shopee", language: "ja", title: "日光客厅",
  url: "/rug.jpg", poster: "/rug.jpg", draft, prompt: draft.prompt, copy: "白いラグ",
};
const clip: Asset = {
  ...image, id: "a2", title: "柔软的绒面", kind: "clip", url: "/rug.mp4", clipStart: 42, draft: undefined,
};
const states: Status[] = ["queued", "running", "review", "done", "failed"];
const tasks: Task[] = states.map((status, i) => ({
  id: status, title: status + " task", status, draft, result: image, retries: 0,
  duration: 10000, created: 1000 + i, progress: status === "running" ? 43 : 0,
}));
const w = {
  t: (zh: string) => zh, products: [{ name: "地毯", id: "rug", category: "rug", scene: "living" }],
  tasks, assets: [image, clip, { ...image, id: "a3", kind: "copy", url: "", title: "商品描述" }],
  favorites: [clip.id], favorite: vi.fn(), viewAsset: vi.fn(), review: vi.fn(), create: vi.fn(),
  redo: vi.fn(), retry: vi.fn(),
} as unknown as Workspace;
const close = vi.fn();
const platforms = [
  ["小红书", "小红书"], ["TK", "TikTok"], ["亚马逊", "Amazon"],
  ["Shopify", "Shopify"], ["Temu", "Temu"], ["虾皮", "Shopee"],
] as const;
let root: Root;
let host: HTMLDivElement;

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

function button(text: string) {
  const node = [...host.querySelectorAll("button")].find(item => item.textContent?.includes(text));
  expect(node, text).toBeDefined();
  return node!;
}
function click(text: string) {
  act(() => button(text).click());
}

function gallery() {
  const data = present(seed(0, w.t), w.t);
  const favorites = data.assets.filter(a => a.productId === "rug" &&
    (a.kind === "video" || (a.draft?.variant === "poster" && a.language === "th"))).map(a => a.id);
  return { ...w, products: data.products, assets: data.assets, favorites };
}

function cards() {
  return [...host.querySelectorAll("article")];
}
function search(text: string) {
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}
function selectFilter(label: string, value: string) {
  const field = host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  act(() => {
    field.value = value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(field.value).toBe(value);
}
function options(label: string) {
  const row = host.querySelector(`[role="group"][aria-label="${label}"]`);
  expect(row, label).not.toBeNull();
  return [...row!.querySelectorAll("button")];
}
function filter(label: string, value: string) {
  const choice = options(label).find(node => node.textContent === value);
  expect(choice, label + " / " + value).toBeDefined();
  act(() => choice!.click());
  expect(options(label).filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.textContent)).toEqual([value]);
}

it("starts with videos, keeps the four libraries separate and exposes the filter rows", () => {
  act(() => root.render(<Assets w={gallery()} close={close} />));
  expect(button("视频素材").getAttribute("aria-pressed")).toBe("true");
  expect(cards()).toHaveLength(12);
  expect(options("视频类型").map(b => b.textContent)).toEqual(["全部", "种草内容", "转化口播", "爆款复刻", "投放素材"]);
  expect(options("商品类型").map(b => b.textContent)).toEqual(["全部", "家具", "家居用品", "地毯", "地垫"]);
  expect(options("投放平台").map(b => b.textContent)).toEqual(["全部", ...platforms.map(([name]) => name)]);
  expect(host.querySelector('[aria-label="爆款案例"]')).toBeNull();
  expect([...host.querySelectorAll("select")].map(node => node.getAttribute("aria-label"))).toEqual(["文案语言"]);
  for (const row of ["家居风格", "适用场景"]) expect(options(row).length).toBeGreaterThan(1);
  filter("视频类型", "种草内容");
  expect(cards().length).toBeGreaterThan(0);
  expect(cards().length).toBeLessThan(12);
  click("图片素材");
  expect(host.querySelector('[aria-label="视频类型"]')).toBeNull();
  expect(cards()).toHaveLength(84);
  for (const [name, count] of [["白底图", 12], ["场景图", 12], ["细节图", 12], ["营销海报", 48]] as const) {
    filter("图片类型", name);
    expect(cards()).toHaveLength(count);
  }
  click("营销文案");
  expect(host.querySelector('[aria-label="图片类型"]')).toBeNull();
  expect(cards()).toHaveLength(12);
  click("直播切片");
  expect(cards()).toHaveLength(3);
  click("视频素材");
  expect(cards()).toHaveLength(12);
});

it("combines product, scene and search, then clears an empty result within the current library", () => {
  act(() => root.render(<Assets w={gallery()} close={close} />));
  click("图片素材");
  filter("图片类型", "营销海报");
  filter("商品类型", "地毯");
  expect(cards()).toHaveLength(8);
  filter("适用场景", "客厅");
  search("奶油风");
  expect(cards()).toHaveLength(4);
  expect(cards().every(card => card.textContent?.includes("奶油风"))).toBe(true);
  click("我的收藏");
  expect(cards()).toHaveLength(1);
  const input = search("没有这样的商品");
  expect(cards()).toHaveLength(0);
  click("清空筛选");
  expect(button("图片素材").getAttribute("aria-pressed")).toBe("true");
  expect(input.value).toBe("");
  expect(button("我的收藏").getAttribute("aria-pressed")).toBe("false");
  expect(cards()).toHaveLength(84);
  filter("图片类型", "白底图");
  click("重置");
  expect(cards()).toHaveLength(84);
});

it("filters each section by platform and clears the platform on section changes", () => {
  const workspace = gallery();
  act(() => root.render(<Assets w={workspace} close={close} />));
  for (const [section, count] of [["视频素材", 2], ["图片素材", 14], ["营销文案", 2], ["直播切片", 0]] as const) {
    click(section);
    expect(options("投放平台")[0].getAttribute("aria-pressed")).toBe("true");
    for (const [name, channel] of platforms) {
      filter("投放平台", name);
      const expected = section === "直播切片"
        ? workspace.assets.filter(asset => asset.kind === "clip" && asset.channel === channel).length : count;
      expect(cards(), section + " / " + name).toHaveLength(expected);
    }
  }
  filter("投放平台", "全部");
  expect(cards()).toHaveLength(3);
});

it.each(["zh", "en"])("finds the same videos by label and platform aliases in the %s interface", locale => {
  const workspace = { ...gallery(), t: locale === "zh" ? w.t : (_: string, en: string) => en };
  const sources = () => cards().map(card => card.querySelector("img")?.getAttribute("src")).sort();
  act(() => root.render(<Assets w={workspace} close={close} />));
  for (const [label, channel] of platforms) {
    const expected = workspace.assets.filter(a => a.kind === "video" && a.channel === channel).map(a => a.poster).sort();
    const english = channel === "小红书" ? "RedNote" : channel;
    const platform = workspace.t("投放平台", "Platform");
    filter(platform, workspace.t(label, english));
    expect(sources()).toEqual(expected);
    filter(platform, workspace.t("全部", "All"));
    search(label);
    expect(sources()).toEqual(expected);
    search(" " + english.toLowerCase() + " ");
    expect(sources()).toEqual(expected);
    search("");
  }
});

it("intersects home style, platform and language even when filter rows are collapsed", () => {
  act(() => root.render(<Assets w={gallery()} close={close} />));
  click("图片素材");
  filter("图片类型", "营销海报");
  filter("家居风格", "奶油暖调");
  expect(cards()).toHaveLength(16);
  filter("投放平台", "亚马逊");
  expect(cards()).toHaveLength(4);
  click("收起筛选");
  expect(host.querySelector('[aria-label="家居风格"]')).toBeNull();
  selectFilter("文案语言", "th");
  expect(cards()).toHaveLength(1);
  expect(cards()[0].querySelector("img")?.getAttribute("src")).toBe("/marketing/rug-poster-th.webp");
  click("展开筛选");
  expect(options("投放平台").find(item => item.getAttribute("aria-pressed") === "true")?.textContent).toBe("亚马逊");
  filter("商品类型", "家具");
  expect(cards()).toHaveLength(0);
  click("清空筛选");
  expect(cards()).toHaveLength(84);
  expect(options("投放平台")[0].getAttribute("aria-pressed")).toBe("true");
  expect(host.querySelector("select")?.value).toBe("");
});

it("clears search and favorites on a library change and opens the selected poster as a matching draft", () => {
  const workspace = gallery();
  const poster = workspace.assets.find(a => a.productId === "rug" && a.draft?.variant === "poster" && a.language === "th")!;
  act(() => root.render(<Assets w={workspace} close={close} />));
  click("我的收藏");
  search("奶油风");
  expect(cards()).toHaveLength(1);
  click("图片素材");
  expect(cards()).toHaveLength(84);
  expect(button("我的收藏").getAttribute("aria-pressed")).toBe("false");
  click("我的收藏");
  expect(cards()).toHaveLength(1);
  act(() => cards()[0].querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click());
  expect(w.viewAsset).toHaveBeenCalledWith(poster.id);
  act(() => root.render(<Assets w={workspace} assetId={poster.id} close={close} />));
  expect(host.querySelector("dialog a[download]")?.getAttribute("href")).toBe(poster.url);
  click("做同款");
  expect(w.create).toHaveBeenCalledWith(expect.objectContaining({
    kind: "image", variant: "poster", language: "th", productId: "rug", referenceId: poster.id,
    channel: poster.channel, prompt: poster.prompt,
  }));
});

it("files an approved detail image under its chosen platform instead of the source product platform", () => {
  const fresh = enqueue(seed(0, w.t), {
    ...draft, channel: "Shopee", variant: "detail", prompt: "高低绒纹近景", referenceId: "scene-rug",
  }, "new-detail", 0);
  const renderState = (state: typeof fresh) => {
    const { assets, products } = present(state, w.t);
    act(() => root.render(<Assets w={{ ...w, assets, products }} close={close} />));
  };
  renderState(fresh);
  click("图片素材");
  filter("图片类型", "细节图");
  filter("投放平台", "虾皮");
  expect(cards()).toHaveLength(2);
  renderState(approve(fresh, "new-detail", fresh.jobs[0].duration));
  expect(cards()).toHaveLength(3);
  search("奶油风");
  expect(cards()).toHaveLength(1);
  act(() => cards()[0].querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click());
  expect(w.viewAsset).toHaveBeenCalledWith("asset-new-detail");
  search("");
  filter("投放平台", "亚马逊");
  expect(cards()).toHaveLength(2);
  filter("投放平台", "全部");
  expect(cards()).toHaveLength(13);
  click("视频素材");
  expect(cards()).toHaveLength(12);
});

it("opens the saved creative prompt in the studio and preserves the language and strategy", () => {
  act(() => root.render(<Assets w={w} assetId={image.id} close={close} />));
  expect(button("图片素材").getAttribute("aria-pressed")).toBe("true");
  click("做同款");
  expect(w.create).toHaveBeenCalledWith(expect.objectContaining({
    productId: image.productId, referenceId: image.id, prompt: image.prompt,
    language: image.language, channel: image.channel, strategyId: "s1",
  }));
});

it("shows a clip interval and keeps the file available on playback error", () => {
  act(() => root.render(<Assets w={w} assetId={clip.id} close={close} />));
  expect(host.querySelector("dialog")?.textContent).toContain("00:42 – 00:57");
  act(() => { host.querySelector("video")!.dispatchEvent(new Event("error")); });
  expect(host.querySelector("dialog")?.textContent).toContain("可下载");
  expect(host.querySelector("a[download]")?.getAttribute("href")).toBe("/rug.mp4");
  act(() => { host.querySelector("dialog")!.dispatchEvent(new Event("cancel")); });
  expect(close).toHaveBeenCalledOnce();
});

it("offers a UTF-8 text download and creates video from a result without redoing it", () => {
  act(() => root.render(<Assets w={w} assetId="a3" close={close} />));
  expect(decodeURIComponent(host.querySelector("a[download]")!.getAttribute("href")!)).toContain(image.copy);
  act(() => root.render(<Tasks w={w} taskId="done" close={close} />));
  expect(host.querySelector("dialog")?.textContent).not.toContain("重做");
  click("图生视频");
  expect(w.create).toHaveBeenCalledWith(expect.objectContaining({
    productId: image.productId, referenceId: image.id, kind: "video", variant: "animate", strategyId: "s1",
  }));
});

it("filters the queue and running tasks, then approves a result by task ID", () => {
  act(() => root.render(<Tasks w={w} filter="active" close={close} />));
  expect(host.querySelectorAll("article")).toHaveLength(2);
  expect(host.textContent).toContain("43%");
  click("待审核");
  expect(host.querySelectorAll("article")).toHaveLength(1);
  click("去审核");
  click("审核入库");
  expect(w.review).toHaveBeenCalledWith("review");
});

it("blocks both retry paths at the shared limit", () => {
  act(() => root.render(<Tasks w={w} taskId="failed" close={close} />));
  click("重试");
  click("重做");
  expect(w.retry).toHaveBeenCalledWith("failed");
  expect(w.redo).toHaveBeenCalledWith("failed");
  const capped = tasks.map(task => ({ ...task, retries: 3 }));
  act(() => root.render(<Tasks w={{ ...w, tasks: capped }} taskId="failed" close={close} />));
  expect(button("重试").disabled).toBe(true);
  expect(button("重做").disabled).toBe(true);
});
