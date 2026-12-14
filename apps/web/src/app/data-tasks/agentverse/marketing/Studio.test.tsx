/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { catalog, localizedCopy } from "./data";
import { makeDraft, variantLabel } from "./draft";
import { imageOutput } from "./imageOutput";
import { Studio } from "./Studio";
import type { Asset, Draft, Translate, Workspace } from "./types";

vi.mock("./studio.module.css", () => ({ default: {} }));
vi.mock("./media.module.css", () => ({ default: {} }));

const zh: Translate = label => label;
const en: Translate = (_, label) => label;
const products = catalog(zh);
const rug = products.find(item => item.id === "rug")!;
const scene: Asset = {
  id: "scene", productId: rug.id, title: "客厅场景", kind: "scene", channel: "TikTok", language: "ja",
  url: rug.imageUrl, poster: rug.imageUrl, prompt: "", copy: "",
};

let root: Root;
let host: HTMLDivElement;
const submit = vi.fn();
function render(draft: Draft) {
  const w: Workspace = {
    t: zh, products, assets: [scene], draft, submit, setDraft: render, tasks: [], favorites: [], strategies: [], alerts: [],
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
function select(index: number, value: string) {
  const node = host.querySelectorAll("select")[index];
  act(() => {
    node.value = value;
    node.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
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
  expect(video.shots.map(shot => shot.seconds)).toEqual([5, 5, 5]);
  expect(video.shots[0].prompt).toContain("地毯与沙发");
  expect(video.shots[1].prompt).toContain("厚度");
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
  select(2, "th");
  expect(preview()).toBe("/marketing/rug-poster-th.webp");
  click("生成图片");
  const draft = submit.mock.calls[0][0] as Draft;
  expect(imageOutput(rug, draft.variant, draft.language)).toBe(preview());
});

it("takes an image to video, applies style and language and submits an editable three-shot draft", () => {
  act(() => render(makeDraft(rug, {}, zh)));
  click("用作视频参考");
  expect(button("图生视频").getAttribute("aria-pressed")).toBe("true");
  select(2, "vi");
  const firstShot = host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
  act(() => firstShot.click());
  const title = host.querySelector("input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, "窗边开场");
    title.dispatchEvent(new Event("input", { bubbles: true }));
  });
  click("自然原木");
  click("生成视频");
  expect(submit).toHaveBeenCalledTimes(1);
  const result = submit.mock.calls[0][0] as Draft;
  expect(result).toMatchObject({ referenceId: scene.id, kind: "video", variant: "animate", language: "vi" });
  expect(result.shots[0].title).toBe("窗边开场");
  expect(result.shots.every(shot => shot.prompt.includes("木纹"))).toBe(true);
  expect(result.shots[1].caption).toBe(localizedCopy("rug", "vi", "points"));
});

it("drops linked strategy, alert and reference when changing product, but locks the product during redo", () => {
  const draft = makeDraft(rug, { strategyId: "s1", alertId: "a1", referenceId: scene.id }, zh);
  act(() => render(draft));
  select(0, "chair");
  click("生成图片");
  const result = submit.mock.calls[0][0] as Draft;
  expect(result.productId).toBe("chair");
  expect([result.strategyId, result.alertId, result.referenceId]).toEqual([undefined, undefined, undefined]);
  act(() => render({ ...draft, redoId: "redo1", prompt: "  " }));
  expect(host.querySelector("select")?.disabled).toBe(true);
  expect(button("生成图片").disabled).toBe(true);
});
