/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CreativeChat } from "./CreativeChat";
import { adjustCreative } from "./adjustCreative";
import { catalog, localizedCopy } from "./data";
import { currentBoard, generateBoard, makeDraft, readyForVideo } from "./draft";
import type { Draft, Translate, Workspace } from "./types";

vi.mock("./creativeChat.module.css", () => ({ default: {} }));

const zh: Translate = text => text;
const en: Translate = (_, text) => text;
const products = catalog(zh);
const rug = products.find(p => p.id === "rug")!;
const submit = vi.fn();
let root: Root;
let host: HTMLDivElement;
let current: Draft;

function render(draft: Draft, t = zh) {
  current = draft;
  const workspace: Workspace = {
    t, draft, products, assets: [], tasks: [], favorites: [], strategies: [], alerts: [],
    submit, setDraft: next => render(next, t), create: vi.fn(), viewAsset: vi.fn(), favorite: vi.fn(),
    review: vi.fn(), retry: vi.fn(), redo: vi.fn(), accept: vi.fn(), reject: vi.fn(),
    publish: vi.fn(), fix: vi.fn(), resolve: vi.fn(),
  };
  root.render(<form onSubmit={submit}><CreativeChat w={workspace} /></form>);
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn());
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  expect(fetch).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function send(text: string, composing = false) {
  const input = host.querySelector("input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Enter", bubbles: true, cancelable: true, isComposing: composing,
    }));
  });
}

function click(name: string, index = 0) {
  const buttons = [...host.querySelectorAll("button")].filter(item =>
    item.textContent === name || item.getAttribute("aria-label") === name);
  expect(buttons[index], name).toBeDefined();
  act(() => buttons[index].click());
}

function reviewedVideo() {
  const d = generateBoard(rug, makeDraft(rug, { kind: "video" }, zh), zh);
  return { ...d, shots: d.shots.map(shot => ({ ...shot, reviewed: true })) };
}

it("handles Enter inside Studio without submitting the form and supports feedback and undo", () => {
  const original = makeDraft(rug, { kind: "copy", copyText: "手工文案" }, zh);
  act(() => render(original));
  expect(host.querySelectorAll("form")).toHaveLength(1);
  send("文案改为柔软绒面", true);
  expect(current).toBe(original);
  send("文案改为柔软绒面");
  expect(current.copyText).toBe("柔软绒面");
  click("点赞");
  expect(current.messages?.[0].vote).toBe("up");
  click("点踩");
  expect(current.messages?.[0].vote).toBe("down");
  click("点踩");
  expect(current.messages?.[0].vote).toBeUndefined();
  click("撤销调整");
  expect(current.copyText).toBe("手工文案");
  expect(host.textContent).not.toContain("撤销调整");
});

it("uses the selected marketing language for suggestions and protects later manual edits", () => {
  act(() => render(makeDraft(rug, { kind: "copy", language: "vi" }, en), en));
  click("Shorten copy");
  expect(current.copyText).toBe(localizedCopy(rug.id, "vi", "title"));
  click("Add a call to action");
  expect(current.copyText).toContain("Khám phá");
  send("Replace “Khám phá” with “Xem”");
  expect(current.copyText).toContain("Xem");
  act(() => render({ ...current, copyText: "Manual copy" }, en));
  expect(host.textContent).not.toContain("Undo edit");
});

it("updates image format and style and limits the saved history to the latest ten exchanges", () => {
  act(() => render(makeDraft(rug, { kind: "image" }, zh)));
  send("改成极简风营销海报");
  expect(current).toMatchObject({ variant: "poster", style: "minimal" });
  expect(current.prompt).toContain("营销海报");
  for (let i = 0; i < 10; i++) send("调整光照角度 " + i);
  expect(current.messages).toHaveLength(10);
  expect(current.messages?.[0].request).toBe("调整光照角度 0");
  click("历史 10");
  click("点赞", 9);
  expect(current.messages?.[0].vote).toBe("up");
  expect(current.messages?.[9].vote).toBeUndefined();
  act(() => render(makeDraft(products[1], { kind: "image" }, zh)));
  expect(host.textContent).not.toContain("调整光照角度");
});

it("invalidates only the requested shot, never approves, and requires regeneration after global changes", () => {
  const original = reviewedVideo();
  expect(readyForVideo(original)).toBe(true);
  act(() => render(original));
  send("把第2镜字幕改为「日差しを感じて」");
  expect(current.shots[1]).toMatchObject({ caption: "日差しを感じて", reviewed: false });
  expect(current.shots[0]).toEqual(original.shots[0]);
  expect(current.shots.filter(shot => shot.reviewed)).toHaveLength(5);
  expect(currentBoard(current)).toBe(true);
  send("全部通过审核");
  expect(readyForVideo(current)).toBe(false);
  click("改为5个镜头");
  expect(current.shotCount).toBe(5);
  expect(currentBoard(current)).toBe(false);
  expect(host.textContent).toContain("重新生成分镜");
  send("第2镜改成特写");
  expect(current.shots[1].prompt).toBe(original.shots[1].prompt);
});

it.each([
  ["请修改第2镜的字幕为『冬日』", "caption", "冬日"],
  ["请为第二个镜头调整字幕为「晨光」", "caption", "晨光"],
  ["第2镜：标题调整为“窗边”", "title", "窗边"],
  ["请调整第2镜的画面提示词为：通过窗帘拍摄绒面", "prompt", "通过窗帘拍摄绒面"],
] as const)("updates only the requested field for %s", (request, field, value) => {
  const video = reviewedVideo();
  const result = adjustCreative(video, rug, request, zh);
  expect(result.draft.shots).toEqual(video.shots.map((shot, i) =>
    i === 1 ? { ...shot, [field]: value, reviewed: false } : shot));
});

it.each([
  "第1镜头通过", "请通过第2镜", "撤销第3个镜头的通过", "第1镜撤销通过", "第1镜审核通过",
  "请把第2镜设为已通过", "Undo approval of shot 1",
])("does not overwrite a prompt or touch review state for %s", request => {
  const video = reviewedVideo();
  video.shots[0].reviewed = false;
  const result = adjustCreative(video, rug, request, zh);
  expect(result.draft).toBe(video);
  expect(result.reply).toContain("逐镜审核");
});

it("supports a numbered English shot and leaves out-of-range or missing storyboards unchanged", () => {
  const video = reviewedVideo();
  const result = adjustCreative(video, rug, "Shot 3 caption: The light falls", en);
  expect(result.draft.shots[2]).toMatchObject({ caption: "The light falls", reviewed: false });
  expect(adjustCreative(video, rug, "Shot 8: close-up", en).draft).toBe(video);
  const fresh = makeDraft(rug, { kind: "video" }, zh);
  expect(adjustCreative(fresh, rug, "第1镜改成特写", zh).draft).toBe(fresh);
});
