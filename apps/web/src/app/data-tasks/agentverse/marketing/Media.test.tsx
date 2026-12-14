/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Assets } from "./Assets";
import { Tasks } from "./Tasks";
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

it("combines product search, asset type and favorites and supports resetting an empty search", () => {
  act(() => root.render(<Assets w={w} close={close} />));
  const input = host.querySelector("input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "地毯");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  click("我的收藏");
  expect(host.querySelectorAll("article")).toHaveLength(1);
  click("柔软的绒面");
  expect(w.viewAsset).toHaveBeenCalledWith("a2");
  click("场景图片");
  expect(host.querySelectorAll("article")).toHaveLength(0);
  click("清空筛选");
  expect(host.querySelectorAll("article")).toHaveLength(3);
});

it("opens the saved creative prompt in the studio and preserves the language and strategy", () => {
  act(() => root.render(<Assets w={w} assetId={image.id} close={close} />));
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
