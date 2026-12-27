import { MODEL_ROUTES, ROUTE_MODELS } from "@datafoundry/contracts";
import type { createOpenAI } from "@ai-sdk/openai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createModelProviderFromConfig } from "./index.js";

type ChatModel = ReturnType<ReturnType<typeof createOpenAI>["chat"]>;

describe("Three model tiers", () => {
  afterEach(() => vi.restoreAllMocks());
  it.each(MODEL_ROUTES)("pins %s to its own key, host, model and options", async modelRoute => {
    const { baseUrl, modelName } = ROUTE_MODELS[modelRoute];
    const api_key = "test-" + modelRoute;
    const config = { provider: "openai-compatible", model: modelName, base_url: baseUrl, api_key };
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }]
    }));
    for (const other of MODEL_ROUTES.filter(other => other !== modelRoute)) {
      expect(() => createModelProviderFromConfig(config, { modelRoute: other })).toThrow("PROVIDER_CONFIG_MISSING");
    }
    expect(() => createModelProviderFromConfig({ ...config, base_url: baseUrl + "/elsewhere" }, { modelRoute }))
      .toThrow("PROVIDER_CONFIG_MISSING");
    expect(request).not.toHaveBeenCalled();
    const provider = createModelProviderFromConfig(config, { modelRoute });
    if (provider.kind !== "openai-compatible") throw new Error("expected chat provider");
    await (provider.model as ChatModel).doGenerate({
      prompt: [{ role: "user", content: [{ type: "text", text: "Test" }] }]
    });
    expect(request).toHaveBeenCalledOnce();
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe(baseUrl + "/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + api_key);
    expect(init?.redirect).toBe("error");
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe(modelName);
    expect(body.enable_thinking).toBe(modelRoute === "standard-qwen" ? false : undefined);
    expect(body).not.toHaveProperty("reasoning_effort");
    expect(body.thinking).toEqual(modelRoute !== "standard-qwen" ? { type: "disabled" } : undefined);
    if (modelRoute === "advanced") {
      expect(url).toBe("https://ark.cn-beijing.volces.com/api/v3/chat/completions");
      expect(body.model).toBe("doubao-seed-2-1-lite-260915");
      expect(body).not.toHaveProperty("temperature");
    }
  });
});

describe("Standard mode", () => {
  const glm = { provider: "openai-compatible", base_url: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4.7-flash", api_key: "unit-test-only" };

  it.each([
    { model: "glm-4.7-flashx" },
    { model: "glm-5.3-flash" },
    { base_url: "https://open.bigmodel.cn.example.test/api/paas/v4" },
    { base_url: "https://api.deepseek.com", model: "deepseek-flash" },
    { base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen3.7-plus" }
  ])("rejects changed configs before any call (%o)", override => {
    expect(() => createModelProviderFromConfig({ ...glm, ...override }, { modelRoute: "standard" }))
      .toThrow("PROVIDER_CONFIG_MISSING:glm-4.7-flash");
  });

  it("streams GLM on the exact endpoint without sending DeepSeek or Qwen options", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      'data: {"choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":null}]}\n\ndata: [DONE]\n\n',
      { headers: { "content-type": "text/event-stream" } }
    ));
    try {
      const profile = createModelProviderFromConfig({ ...glm, base_url: glm.base_url + "/" }, { modelRoute: "standard" });
      if (profile.kind === "mock") throw new Error("expected GLM model");
      const { stream } = await (profile.model as ChatModel).doStream({
        prompt: [{ role: "user", content: [{ type: "text", text: "Test" }] }]
      });
      const parts: unknown[] = [];
      await stream.pipeTo(new WritableStream({ write(part) { parts.push(part); } }));
      expect(parts).toContainEqual(expect.objectContaining({ type: "text-delta", delta: "ok" }));
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe(glm.base_url + "/chat/completions");
      expect(init?.redirect).toBe("error");
      const sent = JSON.parse(String(init?.body));
      expect(sent).toMatchObject({ model: glm.model, stream: true, thinking: { type: "disabled" } });
      expect(sent).not.toHaveProperty("enable_thinking");
      expect(sent).not.toHaveProperty("reasoning_effort");
    } finally {
      fetchMock.mockRestore();
    }
  });
});

it("streams Terra function calls with the official Responses API", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
    'data: {"type":"response.output_text.delta","item_id":"msg_1","output_index":0,"content_index":0,"delta":"ok"}\n\n',
    { headers: { "content-type": "text/event-stream" } }
  ));
  try {
    const provider = createModelProviderFromConfig({
      provider: "openai-compatible", model: "gpt-6.1-terra", base_url: "https://api.openai.com/v1/", api_key: "test"
    });
    if (provider.kind === "mock") throw new Error("Expected Terra model");
    const { stream } = await (provider.model as ChatModel).doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "How many orders?" }] }],
      tools: [{ type: "function", name: "count_orders", inputSchema: { type: "object", properties: {} } }]
    });
    const parts: unknown[] = [];
    await stream.pipeTo(new WritableStream({ write(part) { parts.push(part); } }));
    const [url, request] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(JSON.parse(String(request?.body))).toMatchObject({
      model: "gpt-6.1-terra", stream: true, store: false,
      tools: [{ type: "function", name: "count_orders" }]
    });
    expect(parts).toContainEqual(expect.objectContaining({ type: "text-delta", delta: "ok" }));
  } finally {
    fetchMock.mockRestore();
  }
});

describe("DeepSeek chat transport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["openai-compatible", "https://api.deepseek.com/v1", "deepseek-chat", true],
    ["deepseek", "https://gateway.example.test/v1", "custom-alias", true],
    ["openai-compatible", "https://gateway.example.test/v1", "deepseek-flash", true],
    ["openai-compatible", "https://gateway.example.test/v1", "deepseek-ai/DeepSeek-V4.1-Flash", true],
    ["openai-compatible", "https://api.deepseek.com.example.test/v1", "other-model", false],
    ["openai-compatible", "https://gateway.example.test/v1", "gpt-6.1-terra", false],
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
