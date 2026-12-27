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
const tasks: Task[] = states.map((status, i) => {
  const kind = (["image", "video", "copy", "image", "video"] as const)[i];
  const form = { ...draft, kind, variant: { image: "scene", video: "showcase", copy: "description" }[kind] };
  return {
    id: status, title: status + " task", status, draft: form, retries: 0,
    result: { ...image, draft: form, kind: kind === "image" ? "scene" : kind,
      feedbackId: status + "@0", url: { image: image.url, video: clip.url, copy: "" }[kind] },
    duration: 10000, created: 1000 + i, progress: status === "running" ? 43 : 0,
  };
});
const regenerate = vi.fn();
const w = {
  t: (zh: string) => zh, products: [{ name: "地毯", id: "rug", category: "rug", scene: "living" }],
  tasks, assets: [image, clip, { ...image, id: "a3", kind: "copy", url: "", title: "商品描述" }],
  favorites: [clip.id], favorite: vi.fn(), viewAsset: vi.fn(), review: vi.fn(), create: vi.fn(),
  redo: vi.fn(), retry: vi.fn(), rate: vi.fn(), regenerate,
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

function button(text: string, scope: ParentNode = host) {
  const buttons = [...scope.querySelectorAll("button")];
  const node = buttons.find(item => item.textContent?.trim() === text) ??
    buttons.find(item => item.textContent?.includes(text));
  expect(node, text).toBeDefined();
  return node!;
}
function click(text: string, scope: ParentNode = host) {
  act(() => button(text, scope).click());
}
function taskRow(status: Status) {
  const row = cards().find(item => item.textContent?.includes(status + " task"));
  expect(row, status).toBeDefined();
  return row!;
}
function dialog() {
  const details = host.querySelector("dialog[open]");
  expect(details).not.toBeNull();
  return details!;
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

it("plays the three approved edits without substituting their original storyboard captions or changing shared samples", () => {
  const state = seed(0, w.t);
  const stories = [
    ["d65b5081-e1ae-43a4-b1be-110e4828be7c", "rug"],
    ["RH-1259", "jute"],
    ["RH-1257", "throw"],
  ];
  const shots = [1, 2, 3].map(i => ({ title: "Shot " + i, seconds: 5, prompt: "", caption: "Old copy " + i }));
  state.jobs = stories.map(([id, productId]) => ({
    id, draft: { ...draft, kind: "video", productId, shots, variant: productId === "rug" ? "animate" : "showcase" },
    created: 0, duration: 9000, retries: 0, outcome: "done",
  }));
  const { assets, products, tasks } = present(state, w.t);
  const workspace = { ...w, assets, products, tasks: tasks.map(task => ({ ...task, status: "done" as const, progress: 100 })) };
  vi.stubGlobal("VTTCue", class {});
  for (const [id, product] of stories) {
    const assetId = "asset-" + id;
    const path = "/marketing/stories/" + product;
    expect(assets.find(a => a.id === assetId)?.draft?.shots).toEqual(shots);
    act(() => root.render(<Assets w={workspace} assetId={assetId} close={close} />));
    expect(cards().filter(card => card.textContent?.includes("00:20"))).toHaveLength(3);
    const video = dialog().querySelector("video")!;
    expect(video.getAttribute("src")).toBe(path + ".mp4");
    expect(video.getAttribute("poster")).toBe(path + ".webp");
    expect(video.autoplay).toBe(true);
    expect(video.controls).toBe(true);
    expect(video.muted).toBe(false);
    expect(video.textTracks.length).toBe(0);
    expect(dialog().querySelector("a[download]")?.getAttribute("href")).toBe(path + ".mp4");
    expect(assets.find(a => a.id === "video-" + product)?.url).toBe("/marketing/" + product + ".mp4");
  }
  expect(assets.find(a => a.id === "clip-rug")?.url).toBe("/marketing/rug.mp4");
  act(() => root.render(<Tasks w={workspace} close={close} />));
  expect(cards().filter(card => card.textContent?.includes("20 秒"))).toHaveLength(3);
});

it("keeps ordinary gallery videos muted during autoplay", () => {
  act(() => root.render(<Assets w={gallery()} assetId="video-rug" close={close} />));
  const video = dialog().querySelector("video")!;
  expect(video.autoplay).toBe(true);
  expect(video.controls).toBe(true);
  expect(video.muted).toBe(true);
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

it("gives every task a separate output-type column with an icon and a readable label", () => {
  act(() => root.render(<Tasks w={w} close={close} />));
  expect([...host.querySelectorAll("span")].some(span => span.textContent === "生成类型")).toBe(true);
  const labels = { image: "图片", video: "视频", copy: "文案" };
  for (const task of tasks) {
    const row = taskRow(task.status);
    const kind = task.draft.kind;
    const cell = row.querySelector(`article > span[data-output-kind="${kind}"]`);
    expect(cell?.textContent).toContain(labels[kind]);
    expect(cell?.querySelector("svg")).toBeTruthy();
  }
  expect(taskRow("queued").textContent).toContain("排队中");
});

it("names the output in the progress status before any results are available", () => {
  const active = tasks.slice(0, 3).map(task => ({ ...task, status: "running" as const, progress: 43 }));
  act(() => root.render(<Tasks w={{ ...w, tasks: active }} close={close} />));
  for (const [kind, label] of [["video", "视频"], ["image", "图片"], ["copy", "文案"]]) {
    const row = host.querySelector(`article[data-kind="${kind}"]`);
    expect(row?.textContent).toContain(label + "生成中");
  }
});

it("filters tasks by counted type buttons together with status and search", () => {
  act(() => root.render(<Tasks w={w} close={close} />));
  expect(host.querySelector('select[aria-label="生成类型"]')).toBeNull();
  const types = options("生成类型");
  expect(types.map(b => b.textContent)).toEqual(["全部类型5", "视频2", "图片2", "文案1"]);
  for (const [i, kind] of ["video", "image", "copy"].entries()) {
    act(() => types[i + 1].click());
    expect(types[i + 1].getAttribute("aria-pressed")).toBe("true");
    expect(cards().map(card => card.dataset.kind)).toEqual(tasks.filter(job => job.draft.kind === kind).map(() => kind));
  }
  act(() => types[0].click());
  expect(cards()).toHaveLength(5);
  act(() => types[1].click());
  click("失败");
  expect(cards()).toEqual([taskRow("failed")]);
  search("running task");
  expect(cards()).toHaveLength(0);
  expect(options("生成类型").map(b => b.textContent)).toEqual(["全部类型1", "视频1", "图片0", "文案0"]);
  click("清空筛选");
  expect(cards()).toHaveLength(5);
  expect(types[0].getAttribute("aria-pressed")).toBe("true");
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

it.each(["review", "done"] as const)("rates a %s result and can regenerate it from the row or its details", status => {
  const feedbackId = status + "@0";
  const workspace: Workspace = { ...w, feedback: { [feedbackId]: "down" } };
  act(() => root.render(<Tasks w={workspace} close={close} />));
  const row = taskRow(status);
  expect(button("满意", row).getAttribute("aria-pressed")).toBe("false");
  expect(button("不满意", row).getAttribute("aria-pressed")).toBe("true");
  click("满意", row);
  expect(w.rate).toHaveBeenCalledWith(feedbackId, "up");
  click("重新生成", row);
  expect(regenerate).not.toHaveBeenCalled();
  expect(dialog().textContent).toContain(status === "review" ? "剩余 3 次" : "原任务、评价和已入库素材均保留");
  click("按原参数生成", dialog());
  expect(regenerate).toHaveBeenCalledExactlyOnceWith(status, false);
  click(status === "review" ? "去审核" : "查看成果", row);
  expect(button("不满意", dialog()).getAttribute("aria-pressed")).toBe("true");
  click("不满意", dialog());
  expect(w.rate).toHaveBeenLastCalledWith(feedbackId, "down");
  click("重新生成", dialog());
  click("调整后生成");
  expect(regenerate).toHaveBeenCalledTimes(2);
  expect(regenerate).toHaveBeenLastCalledWith(status, true);
});

it("requires editing a video with unreviewed shots and supports cancelling regeneration", () => {
  const video = { ...tasks[1], status: "review" as const };
  act(() => root.render(<Tasks w={{ ...w, tasks: [video] }} close={close} />));
  click("重新生成");
  expect(dialog().textContent).not.toContain("按原参数生成");
  expect(dialog().textContent).toContain("审核分镜");
  act(() => { dialog().dispatchEvent(new Event("cancel")); });
  expect(host.querySelector("dialog[open]")).toBeNull();
  expect(regenerate).not.toHaveBeenCalled();
  click("重新生成");
  click("调整后生成", dialog());
  expect(regenerate).toHaveBeenCalledExactlyOnceWith(video.id, true);
});

it("offers retry on failed rows and keeps votes and regeneration off unfinished results", () => {
  act(() => root.render(<Tasks w={w} close={close} />));
  for (const status of ["queued", "running", "failed"] as const) {
    expect(taskRow(status).textContent).not.toMatch(/满意|重新生成/);
  }
  click("重试", taskRow("failed"));
  expect(w.retry).toHaveBeenCalledWith("failed");
  click("任务详情", taskRow("failed"));
  click("重试", dialog());
  click("重做", dialog());
  expect(w.retry).toHaveBeenCalledTimes(2);
  expect(w.redo).toHaveBeenCalledWith("failed");
});

it("blocks another retry or regeneration at the shared limit but permits approval and fresh copies", () => {
  const capped = tasks.map(task => ({ ...task, retries: 3 }));
  const workspace = { ...w, tasks: capped };
  act(() => root.render(<Tasks w={workspace} taskId="failed" close={close} />));
  expect(button("重试", taskRow("failed")).disabled).toBe(true);
  expect(button("重试", dialog()).disabled).toBe(true);
  expect(button("重做", dialog()).disabled).toBe(true);
  act(() => root.render(<Tasks w={workspace} taskId="review" close={close} />));
  expect(button("已达上限", taskRow("review")).disabled).toBe(true);
  expect(button("已达上限", dialog()).disabled).toBe(true);
  expect(button("审核入库", dialog()).disabled).toBe(false);
  expect(button("重新生成", taskRow("done")).disabled).toBe(false);
});
