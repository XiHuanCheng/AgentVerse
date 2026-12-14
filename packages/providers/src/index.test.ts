import type { createOpenAI } from "@ai-sdk/openai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createModelProviderFromConfig } from "./index.js";

type ChatModel = ReturnType<ReturnType<typeof createOpenAI>["chat"]>;

describe("DeepSeek chat transport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["openai-compatible", "https://api.deepseek.com/v1", "deepseek-chat", true],
    ["deepseek", "https://gateway.example.test/v1", "custom-alias", true],
    ["openai-compatible", "https://gateway.example.test/v1", "deepseek-flash", true],
    ["openai-compatible", "https://gateway.example.test/v1", "deepseek-ai/DeepSeek-V4.1-Flash", true],
    ["openai-compatible", "https://api.deepseek.com.example.test/v1", "other-model", false],
    ["bailian", "https://dashscope.aliyuncs.com/compatible-mode/v1", "deepseek-v4-flash", false]
  ])("uses the appropriate thinking mode for %s at %s with %s", async (
    providerName, baseUrl, modelName, disableThinking
  ) => {
    const fetchChat = vi.fn(async (_input: Parameters<typeof fetch>[0], _init?: RequestInit) => Response.json({
      choices: [{ index: 0, message: { role: "assistant", content: "One order." }, finish_reason: "stop" }]
    }));
    vi.stubGlobal("fetch", fetchChat);
    const provider = createModelProviderFromConfig({
      provider: providerName,
      model: modelName,
      base_url: baseUrl,
      api_key: "test-key"
    }, { reasoningEffort: "high" });
    if (provider.kind !== "openai-compatible") throw new Error("Expected chat provider");

    const response = await ((provider.generalChatModel ?? provider.model) as ChatModel).doGenerate({
      prompt: [
        { role: "user", content: [{ type: "text", text: "How many orders?" }] },
        { role: "assistant", content: [{ type: "tool-call", toolCallId: "call_1", toolName: "count_orders", input: {} }] },
        {
          role: "tool",
          content: [{
            type: "tool-result",
            toolCallId: "call_1",
            toolName: "count_orders",
            output: { type: "json", value: { count: 1 } }
          }]
        }
      ],
      tools: [{ type: "function", name: "count_orders", inputSchema: { type: "object" } }]
    });

    const [url, request] = fetchChat.mock.calls[0] ?? [];
    expect(url).toBe(`${baseUrl}/chat/completions`);
    expect(typeof request?.body).toBe("string");
    const body = JSON.parse(String(request?.body));
    expect(body).toMatchObject({
      model: modelName,
      tools: [{ type: "function", function: { name: "count_orders" } }],
      messages: [
        { role: "user" },
        { role: "assistant", tool_calls: [{ id: "call_1" }] },
        { role: "tool", tool_call_id: "call_1", content: "{\"count\":1}" }
      ]
    });
    if (disableThinking) {
      expect(body.thinking).toEqual({ type: "disabled" });
    } else {
      expect(body).not.toHaveProperty("thinking");
    }
    expect(body).not.toHaveProperty("reasoning_effort");
    expect(response.content).toEqual([{ type: "text", text: "One order." }]);
  });

  it.each([
    ["deepseek-flash", "off", "disabled", undefined],
    ["deepseek-flash", "high", "enabled", "high"],
    ["deepseek-ai/DeepSeek-V4.1-Flash-1017", "max", "enabled", "max"],
    ["other-model", "max", undefined, undefined]
  ] as const)("applies only supported reasoning settings to %s with %s", async (
    model, effort, expectedThinking, expectedEffort
  ) => {
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_input: unknown, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Response.json({
        choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }]
      });
    });
    const provider = createModelProviderFromConfig({
      provider: "openai-compatible", model, base_url: "https://gateway.example.test/v1", api_key: "test-key"
    }, { reasoningEffort: effort });
    if (provider.kind !== "openai-compatible") throw new Error("Expected chat provider");
    for (const chat of [provider.generalChatModel ?? provider.model, provider.model]) {
      await (chat as ChatModel).doGenerate({
        prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }]
      });
    }
    expect(sent[0]?.thinking).toEqual(expectedThinking ? { type: expectedThinking } : undefined);
    expect(sent[0]?.reasoning_effort).toBe(expectedEffort);
    expect(sent[1]?.reasoning_effort).toBeUndefined();
    expect(sent[1]?.thinking).toEqual(model === "deepseek-flash" ? { type: "disabled" } : undefined);
  });
});
