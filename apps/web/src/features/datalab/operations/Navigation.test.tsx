/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { OperationsMenu } from "./Navigation";

vi.mock("../../../i18n/locale-context", () => ({ useLocale: () => ({ locale: "zh-CN" }) }));

afterEach(() => { vi.unstubAllGlobals(); });

it("keeps Xiaohongshu inside Global commerce and restores the active child", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  const host = document.createElement("div");
  const root = createRoot(host);
  const open = vi.fn();
  const openXhs = vi.fn();
  const render = (xhsActive: boolean) => act(() => root.render(
    <OperationsMenu location={null} open={open} openXhs={openXhs} xhsActive={xhsActive} />,
  ));

  try {
    render(false);
    const toggle = host.querySelector<HTMLButtonElement>("button[aria-controls]")!;
    const branch = host.querySelector<HTMLElement>(`[id="${toggle.getAttribute("aria-controls")}"]`)!;
    expect(toggle.textContent).toBe("跨境平台运营");
    expect(branch.hidden).toBe(true);
    act(() => toggle.click());
    expect(branch.hidden).toBe(false);
    const xhs = branch.querySelector<HTMLButtonElement>('button[data-ops="xhs"]')!;
    expect(xhs.textContent).toBe("小红书运营");
    act(() => xhs.click());
    expect(openXhs).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();

    act(() => toggle.click());
    render(true);
    expect(branch.hidden).toBe(false);
    expect(toggle.getAttribute("data-selected")).toBe("true");
    expect(xhs.getAttribute("aria-current")).toBe("page");
    expect(branch.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  } finally {
    act(() => root.unmount());
  }
});
