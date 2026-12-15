import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { planeTabs } from "./index";

vi.mock("../../workbench/previews/preview.module.css", () => ({ default: {} }));

it("renders the plane samples from the public entry in either language", () => {
  vi.stubGlobal("React", React);
  try {
    const english = planeTabs((_, en) => en);
    expect(english.map(([label]) => label)).toEqual(["Model gateway", "Evaluations", "Monitoring"]);
    expect(planeTabs(zh => zh).map(([label]) => label)).toEqual(["模型网关", "评测集", "服务监控"]);
    expect(english.map(([, page]) => renderToStaticMarkup(page)).join("")).toContain("DeepSeek V4.1 Flash");
  } finally {
    vi.unstubAllGlobals();
  }
});
