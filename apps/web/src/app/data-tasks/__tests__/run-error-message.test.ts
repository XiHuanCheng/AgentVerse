import { describe, expect, it } from "vitest";

import { formatRunErrorMessage } from "../run-error-message";
import { createTranslator } from "../../../i18n/translate";

describe("formatRunErrorMessage", () => {
  it("explains RUN_TIMEOUT with seconds and guidance", () => {
    expect(formatRunErrorMessage("RUN_TIMEOUT:60000")).toContain("60s");
    expect(formatRunErrorMessage("RUN_TIMEOUT:60000")).toContain("Timeout (ms)");
  });

  it("localizes wrapped and previously formatted timeout errors in the chat", () => {
    const t = createTranslator("zh-CN");
    const expected = "这次分析超过 60 秒，已停止。可以缩小问题范围后重试。";

    expect(formatRunErrorMessage("Error: RUN_TIMEOUT:60000", t)).toBe(expected);
    expect(formatRunErrorMessage(formatRunErrorMessage("RUN_TIMEOUT:60000"), t)).toBe(expected);
  });

  it("explains missing model provider configuration", () => {
    expect(formatRunErrorMessage("PROVIDER_CONFIG_MISSING:bad-model")).toBe(
      'Model provider configuration is missing for "bad-model". Check the model profile API key, base URL, and model name.',
    );
  });

  it("localizes a historic DeepSeek continuation error in provider and formatted messages", () => {
    const message = 'APICallError: The `reasoning_content` in the thinking mode must be passed back to the API.';
    const english = createTranslator("en");
    const chinese = createTranslator("zh-CN");
    const formatted = formatRunErrorMessage(message);

    expect(formatted).toBe(english("chatInput.deepSeekMissingContext"));
    expect(formatRunErrorMessage(message, chinese)).toBe(
      "DeepSeek 缺少上一步的分析信息，无法继续。请重试这个问题，或切换模型。",
    );
    expect(formatRunErrorMessage(formatted, chinese)).toBe(formatRunErrorMessage(message, chinese));
  });

  it.each([
    "MODEL_SERVICE_UNAVAILABLE",
    "Internal Server Error (request_id: 00000000-0000-4000-8000-000000000001)",
    "Error: AI_APICallError: Internal Server Error (request_id: provider-reference)",
  ])("shows customer copy for a model service failure: %s", (message) => {
    const english = createTranslator("en");
    const chinese = createTranslator("zh-CN");
    const formatted = formatRunErrorMessage(message);

    expect(formatted).toBe(english("chatInput.modelServiceUnavailable"));
    expect(formatRunErrorMessage(message, chinese)).toBe("模型服务暂时不可用，请稍后重试。");
    expect(formatRunErrorMessage(formatted, chinese)).toBe(chinese("chatInput.modelServiceUnavailable"));
  });

  it("passes through unknown messages", () => {
    expect(formatRunErrorMessage("Something broke")).toBe("Something broke");
  });

  it("explains missing crypto.randomUUID on insecure HTTP", () => {
    expect(
      formatRunErrorMessage("crypto.randomUUID is not a function"),
    ).toContain("secure context");
    expect(
      formatRunErrorMessage("Secure context required"),
    ).toContain("HTTPS");
  });

  it("falls back when message is empty", () => {
    expect(formatRunErrorMessage()).toBe("Agent run failed");
  });

  it("explains RUN_ALREADY_ACTIVE session locks", () => {
    expect(formatRunErrorMessage("RUN_ALREADY_ACTIVE:run-1")).toContain("active run");
  });
});
