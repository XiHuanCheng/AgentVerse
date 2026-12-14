/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "../../../i18n/locale-context";
import { LOCALE_STORAGE_KEY } from "../../../i18n/types";
import { DataHistoryFolder } from "./DataHistoryFolder";

let host: HTMLDivElement;
let root: Root;
const onToggle = vi.fn();
const onSearch = vi.fn();
const toggle = () => host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;

function renderFolder(open: boolean, searchable = false) {
  act(() => root.render(
    <LocaleProvider>
      <DataHistoryFolder count={12} open={open} onToggle={onToggle} {...(searchable ? { onSearch } : {})}>
        <article>退款金额前三商品</article>
      </DataHistoryFolder>
    </LocaleProvider>,
  ));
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
  localStorage.removeItem(LOCALE_STORAGE_KEY);
  document.documentElement.removeAttribute("lang");
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ["zh-CN", "DataLab 数据对话记录"],
  ["en", "DataLab chats"],
])("shows the %s title and count and mounts history only when expanded", (locale, label) => {
  localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  renderFolder(false);
  expect(toggle().textContent).toContain(label);
  expect(host.textContent).toContain("12");
  expect(toggle().getAttribute("aria-expanded")).toBe("false");
  expect(host.querySelector("article")).toBeNull();
  expect(host.querySelectorAll("button")).toHaveLength(1);
  act(() => toggle().click());
  expect(onToggle).toHaveBeenCalledOnce();

  renderFolder(true);
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
  expect(host.querySelector("article")?.textContent).toBe("退款金额前三商品");
  act(() => toggle().click());
  expect(onToggle).toHaveBeenCalledTimes(2);

  renderFolder(false);
  expect(host.querySelector("article")).toBeNull();
});

it("keeps search independent of the folder toggle", () => {
  renderFolder(true, true);
  const search = host.querySelector<HTMLButtonElement>('button[aria-label="搜索数据对话"]');
  expect(search).not.toBeNull();
  act(() => search!.click());
  expect(onSearch).toHaveBeenCalledOnce();
  expect(onToggle).not.toHaveBeenCalled();
  act(() => toggle().click());
  expect(onToggle).toHaveBeenCalledOnce();
  expect(onSearch).toHaveBeenCalledOnce();
});
