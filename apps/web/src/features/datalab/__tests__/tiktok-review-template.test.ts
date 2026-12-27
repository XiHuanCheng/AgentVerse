import { describe, expect, it } from "vitest";
import { createTranslator } from "../../../i18n/translate";
import { tkAnalysis, tkTables } from "../operations/tiktok-data";

describe.each(["zh-CN", "en"] as const)("TikTok review template (%s)", locale => {
  const prompt = createTranslator(locale)("welcome.tkSqlPrompt");

  it("requests the single product detail tables without giving away the result", () => {
    for (const table of Object.keys(tkTables)) expect(prompt).toContain(table);
    expect(prompt).toContain(String(tkTables.performance.length));
    expect(prompt).not.toContain("sku_channel_weekly");
    expect(prompt).toMatch(/单品|single product/);
    expect(prompt).toMatch(/禁用“全店”|never “全店”/);
    expect(prompt).not.toContain(tkAnalysis.focus.creator);
    expect(prompt).not.toContain(tkAnalysis.focus.assetId);
  });

  it("keeps the short answer and the operator report separate from tool details", () => {
    expect(prompt).toMatch(/三句话|three sentences/);
    expect(prompt).toMatch(/实际少几单|actual orders lost/);
    expect(prompt).toMatch(/中文 Markdown|Chinese Markdown/);
    expect(prompt).toMatch(/七天复验|seven-day success/);
    expect(prompt).toMatch(/工具调用.*工作过程|tool calls.*work log/);
  });
});
