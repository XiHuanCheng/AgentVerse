import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { createModelProviderFromProfile, probeModelProvider } from "@datafoundry/agent-runtime";
import { ROUTE_MODELS } from "@datafoundry/contracts";
import { expect, it, vi } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext } from "./config-api.js";

const path = "/api/v1/marketing/amazon-listing";
const product = {
  name: "Round table", category: "Furniture", scene: "Bedroom", sellingPoint: "Compact round top",
  sku: "TABLE-20", spec: "20 inch"
};
const market = [{ title: "Side table", bullets: ["Round"], positive: ["Fits well"], negative: ["Too small"] }];
const input = { mode: "standard", site: "US", operator: "zh", product, market };
const draft = {
  listing: {
    title: "Round side table 20 inch", bullets: ["One", "Two", "Three", "Four", "Five"],
    description: "A table for your bedroom.", images: "Show top view.", video: "Compare dimensions."
  },
  evidence: { focus: "圆形桌面", review: "评价提及尺寸", verify: "检查尺寸" },
  sources: { positive: "Fits well", negative: "Too small" }
};

const glmModel = "glm-4.7-flash";
const glmBase = "https://open.bigmodel.cn/api/paas/v4";
function setup(modelName = glmModel, baseUrl = glmBase) {
  const scope = { user_id: "operator", workspace_id: "store", kind: "model-profile", default_enabled: true };
  const list = vi.fn(async () => [
    { ...scope, id: "server-default", builtin: true, status: "untested" },
    { ...scope, id: "custom", status: "connected", secret_ref: "ref-1",
      payload: { modelName, baseUrl } }
  ]);
  const get = vi.fn(async () => ({ apiKey: "glm-only" }));
  const context = {
    userId: scope.user_id, workspaceId: scope.workspace_id, metadataStore: { configResources: { list }, secrets: { get } },
    serverModelEnv: {
      LLM_PROVIDER: "deepseek", LLM_MODEL: "deepseek-flash",
      LLM_API_KEY: "flash-only", LLM_BASE_URL: "https://api.deepseek.com/v1"
    }
  } as unknown as ConfigApiContext;
  const request = (body: object, method = "POST") =>
    handleConfigApiRequest(Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      method, url: path, headers: { "content-type": "application/json" }
    }) as IncomingMessage, path, context);
  return { request, list, get };
}

it("probes GLM with its own key and does not use a GPT profile for either mode", async () => {
  const provider = createModelProviderFromProfile({
    provider: "openai-compatible", model: glmModel, base_url: glmBase, api_key: "glm-only"
  });
  if (provider.kind === "mock") throw new Error("expected SDK model");
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({
    choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }]
  }));
  try {
    await expect(probeModelProvider(provider)).resolves.toEqual({ model: glmModel, text: "OK" });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(glmBase + "/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer glm-only");
    expect(JSON.parse(String(init?.body))).toMatchObject({ model: glmModel, max_tokens: 16, thinking: { type: "disabled" } });
    const { request, get } = setup("gpt-6.1-terra", "https://api.openai.com/v1");
    await expect(request(input)).resolves.toMatchObject({ status: 503 });
    expect(get).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    fetch.mockRestore();
  }
});

it.each(["advanced", "standard-qwen"] as const)("uses only the designated %s endpoint and its key", async mode => {
  const { modelName, baseUrl } = ROUTE_MODELS[mode];
  const { request, get } = setup(modelName, baseUrl);
  get.mockResolvedValue({ apiKey: mode + "-only" });
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({
    choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(draft) }, finish_reason: "stop" }]
  }));
  try {
    await expect(request(input)).resolves.toMatchObject({ status: 503 });
    expect(get).not.toHaveBeenCalled();
    await expect(request({ ...input, mode })).resolves.toMatchObject({
      status: 200, body: { success: true, data: { model: modelName, mode } }
    });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(baseUrl + "/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + mode + "-only");
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe(modelName);
    expect(body.response_format).toEqual({ type: "json_object" });
    if (mode === "advanced") {
      expect(body.model).toBe("doubao-seed-2-1-lite-260915");
      expect(body.thinking).toEqual({ type: "disabled" });
      expect(url).toBe("https://ark.cn-beijing.volces.com/api/v3/chat/completions");
    } else expect(body.enable_thinking).toBe(false);
  } finally {
    fetch.mockRestore();
  }
});

it("keeps the selected Ark route on rate limiting despite an available DeepSeek profile", async () => {
  const { modelName, baseUrl } = ROUTE_MODELS.advanced;
  const { request, get } = setup(modelName, baseUrl);
  get.mockResolvedValue({ apiKey: "ark-only" });
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({
    error: { code: "RateLimitExceeded", message: "rate limited" }
  }, { status: 429 }));
  try {
    await expect(request({ ...input, mode: "advanced" })).resolves.toMatchObject({
      status: 429, body: { success: false, error: { code: "PROVIDER_RATE_LIMITED" } }
    });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toBe(baseUrl + "/chat/completions");
  } finally {
    fetch.mockRestore();
  }
});

it("does not contact a paid service if the free API is rate limited", async () => {
  const { request } = setup();
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({
    error: { code: "1302", message: "rate limited" }
  }, { status: 429 }));
  try {
    await expect(request(input)).resolves.toMatchObject({
      status: 429, body: { success: false, error: { code: "PROVIDER_RATE_LIMITED" } }
    });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toBe(glmBase + "/chat/completions");
  } finally {
    fetch.mockRestore();
  }
});

it("rejects invalid requests before accessing a provider and reports a missing model explicitly", async () => {
  const { request, list, get } = setup();
  await expect(request({}, "GET")).resolves.toMatchObject({ status: 405 });
  await expect(request({ ...input, mode: "other" })).resolves.toMatchObject({ status: 400 });
  await expect(request({ ...input, padding: "x".repeat(1024 * 1024) })).resolves.toMatchObject({ status: 413 });
  expect(list).not.toHaveBeenCalled();
  list.mockResolvedValueOnce([]);
  await expect(request(input)).resolves.toMatchObject({
    status: 503, body: { success: false, error: { code: "PROVIDER_CONFIG_MISSING" } }
  });
  expect(get).not.toHaveBeenCalled();
});

it("routes real SDK requests using trusted profiles and retries a malformed response on the same GLM profile, keeping both API keys separate", async () => {
  const { request, list, get } = setup();
  const calls: Array<{ url: string; model: string; data: unknown }> = [];
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const body = JSON.parse(String(init?.body));
    if (body.model === glmModel) {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer glm-only");
      expect(body).toMatchObject({ thinking: { type: "disabled" }, response_format: { type: "json_object" } });
      expect(body).not.toHaveProperty("enable_thinking");
      expect(init?.redirect).toBe("error");
    } else {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer flash-only");
      expect(body.thinking).toEqual({ type: "disabled" });
      expect(body).not.toHaveProperty("enable_thinking");
    }
    calls.push({ url: String(url), model: body.model, data: JSON.parse(body.messages[1].content) });
    const content = calls.length === 1 ? "{}" : JSON.stringify(draft);
    return Response.json({ id: "test", object: "chat.completion", model: body.model, created: 1,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
    });
  });
  try {
    await expect(request({ ...input, modelName: "other", baseUrl: "https://unused.example.test" })).resolves.toEqual({
      status: 200, body: { success: true, data: { ...draft, model: glmModel, mode: "standard" } }
    });
    await expect(request({ ...input, mode: "fast" })).resolves.toEqual({
      status: 200, body: { success: true, data: { ...draft, model: "deepseek-flash", mode: "fast" } }
    });
    const data = { site: "US", product, market };
    const glm = { url: glmBase + "/chat/completions", model: glmModel, data };
    expect(calls).toEqual([glm, glm, {
      url: "https://api.deepseek.com/v1/chat/completions", model: "deepseek-flash", data
    }]);
    expect(list).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith({ ref: "ref-1", workspace_id: "store", user_id: "operator" });
  } finally {
    fetch.mockRestore();
  }
});
