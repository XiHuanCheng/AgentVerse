import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { bizTabs } from "./index";

vi.mock("../../workbench/previews/preview.module.css", () => ({ default: {} }));

it("renders the bizpilot samples from the public entry in either language", () => {
  vi.stubGlobal("React", React);
  try {
    const english = bizTabs((_, en) => en);
    expect(english.map(([label]) => label)).toEqual(["Overview", "Quotes", "Orders", "Assets"]);
    expect(bizTabs(zh => zh).map(([label]) => label)).toEqual(["经营概览", "查货报价", "订单跟进", "销售素材"]);
    expect(english.map(([, page]) => renderToStaticMarkup(page)).join("")).toContain("Metro backpack");
  } finally {
    vi.unstubAllGlobals();
  }
});
