/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PromptTemplates, TemplatePicker } from "./PromptTemplates";

const localeState = vi.hoisted(() => ({ locale: "zh-CN" }));
vi.mock("../../i18n/locale-context", () => ({ useLocale: () => localeState }));
vi.mock("./PromptTemplates.module.css", () => ({ default: {} }));

let root: Root;
let host: HTMLDivElement;
const pick = vi.fn();
const close = vi.fn();
const choices = () => Array.from(document.querySelectorAll<HTMLButtonElement>("[data-template]"));
const suggestions = () => Array.from(host.querySelectorAll<HTMLButtonElement>('[aria-live="polite"] button'));
const renderPicker = () => act(() => root.render(<TemplatePicker onPick={pick} onClose={close} />));
const click = (text: string) => act(() => {
  const button = Array.from(document.querySelectorAll("button")).find(b => b.textContent === text);
  expect(button, text).toBeDefined();
  button!.click();
});

function key(target: Element, key: string, isComposing = false) {
  act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key, isComposing, bubbles: true, cancelable: true })); });
}

function search(text: string) {
  const field = document.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return field;
}

beforeEach(() => {
  localeState.locale = "zh-CN";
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

it.each(["zh-CN", "en"])("rotates through 18 unique %s examples before repeating", locale => {
  localeState.locale = locale;
  act(() => root.render(<PromptTemplates onPick={pick} />));
  const first = suggestions().map(button => button.textContent);
  if (locale === "zh-CN") expect(first).toEqual(["商品文案", "询盘回复", "日语翻译", "开箱视频", "物流跟进", "转化分析"]);
  const more = host.querySelector<HTMLButtonElement>(`button[aria-label="${locale === "en" ? "More ideas" : "换一组"}"]`)!;
  expect(more.querySelector("svg")).not.toBeNull();
  expect(host.querySelectorAll("button")).toHaveLength(7);
  for (let i = 0; i < 3; i++) {
    expect(suggestions()).toHaveLength(6);
    expect(suggestions().every(button => button.title && !button.querySelector("svg"))).toBe(true);
    for (const button of suggestions()) act(() => button.click());
    const strip = suggestions()[0].parentElement!;
    strip.scrollLeft = 143;
    act(() => more.click());
    expect(strip.scrollLeft).toBe(0);
  }
  expect(pick.mock.calls[0][0]).toContain(locale === "en" ? "Polish this product copy" : "帮我优化这段商品文案");
  expect(pick).toHaveBeenCalledTimes(18);
  expect(new Set(pick.mock.calls.map(([text]) => text)).size).toBe(18);
  expect(suggestions().map(button => button.textContent)).toEqual(first);
});

it("combines category and search filters, clears an empty result and inserts just one selected prompt", () => {
  renderPicker();
  expect(document.querySelector("dialog")?.open).toBe(true);
  expect(host.querySelector("dialog")).toBeNull();
  expect(choices()).toHaveLength(18);
  click("翻译");
  expect(choices()).toHaveLength(3);
  search("越南语 Shopee");
  expect(choices()).toHaveLength(1);
  click("营销");
  expect(choices()).toHaveLength(0);
  click("清空筛选");
  expect(choices()).toHaveLength(18);
  expect(pick).not.toHaveBeenCalled();
  act(() => choices()[1].click());
  expect(pick).toHaveBeenCalledExactlyOnceWith("请根据以下客户询盘起草一封专业、简洁的回复：");
  expect(document.querySelector("dialog")?.open).toBe(false);
  expect(close).toHaveBeenCalledOnce();
});

it("supports English keyboard search from the standalone picker, respecting IME composition", () => {
  localeState.locale = "en";
  renderPicker();
  const field = search("shipping delay");
  expect(choices()).toHaveLength(1);
  key(field, "Enter", true);
  expect(pick).not.toHaveBeenCalled();
  key(field, "ArrowDown");
  expect(document.activeElement).toBe(choices()[0]);
  key(choices()[0], "ArrowUp");
  expect(document.activeElement).toBe(field);
  key(field, "Enter");
  expect(pick).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("delay notice"));
  expect(close).toHaveBeenCalledOnce();
});

it.each(["Escape", "outside click"])("closes on %s without touching the draft", action => {
  renderPicker();
  const dialog = document.querySelector("dialog")!;
  if (action === "Escape") key(search("广告"), "Escape");
  else act(() => dialog.click());
  expect(dialog.open).toBe(false);
  expect(close).toHaveBeenCalledOnce();
  expect(pick).not.toHaveBeenCalled();
});
