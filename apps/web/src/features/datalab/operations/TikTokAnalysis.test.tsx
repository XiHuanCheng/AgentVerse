/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import TikTokAnalysis from "./TikTokAnalysis";
import { tkAnalysis } from "./tiktok-data";

vi.mock("./Dashboard.module.css", () => ({ default: {} }));
vi.mock("./TikTokAnalysis.module.css", () => ({ default: {} }));

it("links the 30-row evidence to its source tables and keeps verification separate", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  const host = document.createElement("div");
  const root = createRoot(host);
  const open = vi.fn();
  const choose = (label: string, value: string) => {
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!;
    act(() => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  const count = () => host.querySelectorAll("tbody tr").length;
  try {
    act(() => root.render(<TikTokAnalysis stage="relisted" onOpenChat={open}/>));
    expect(host.textContent).toContain("已重新上架");
    expect(host.textContent).not.toContain(tkAnalysis.verification);
    expect(count()).toBe(30);
    const buttons = Array.from(host.querySelectorAll("button"));
    act(() => buttons.find(node => node.textContent?.includes(tkAnalysis.focus.asset))!.click());
    expect(count()).toBe(6);
    choose("选择数据表", "settlements");
    expect(count()).toBe(6);
    expect(host.querySelector("table")?.textContent).toContain("C01");
    choose("选择数据表", "creators");
    expect(count()).toBe(1);
    expect(host.querySelector("table")?.textContent).toContain(tkAnalysis.focus.creator);
    choose("选择素材", "");
    expect(count()).toBe(3);
    act(() => root.render(<TikTokAnalysis stage="verified" onOpenChat={open}/>));
    expect(host.textContent).toContain(tkAnalysis.verification);
    act(() => buttons.find(node => node.textContent?.includes("查看监控对话"))!.click());
    expect(open).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
