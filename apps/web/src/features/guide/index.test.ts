import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { guideTabs } from "./index";

vi.mock("../../workbench/previews/preview.module.css", () => ({ default: {} }));

it("renders the guide samples from the public entry in either language", () => {
  vi.stubGlobal("React", React);
  try {
    const english = guideTabs((_, en) => en);
    expect(english.map(([label]) => label)).toEqual(["Inbox", "Products", "Tracking"]);
    expect(guideTabs(zh => zh).map(([label]) => label)).toEqual(["买家会话", "商品档案", "物流查询"]);
    expect(english.map(([, page]) => renderToStaticMarkup(page)).join("")).toContain("Bangkok");
  } finally {
    vi.unstubAllGlobals();
  }
});
