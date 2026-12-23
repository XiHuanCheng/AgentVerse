import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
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

function setup() {
  const scope = { user_id: "operator", workspace_id: "store", kind: "model-profile", default_enabled: true };
  const list = vi.fn(async () => [
    { ...scope, id: "server-default", builtin: true, status: "untested" },
    { ...scope, id: "custom", status: "connected", secret_ref: "ref-1",
      payload: { modelName: "gpt-5", baseUrl: "https://gpt.example.test/v1" } }
  ]);
  const get = vi.fn(async () => ({ apiKey: "test" }));
  const context = {
    userId: scope.user_id, workspaceId: scope.workspace_id, metadataStore: { configResources: { list }, secrets: { get } },
    serverModelEnv: {
      LLM_PROVIDER: "deepseek", LLM_MODEL: "deepseek-flash",
      LLM_API_KEY: "test", LLM_BASE_URL: "https://flash.example.test/v1"
    }
  } as unknown as ConfigApiContext;
  const request = (body: object, method = "POST") =>
    handleConfigApiRequest(Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      method, url: path, headers: { "content-type": "application/json" }
    }) as IncomingMessage, path, context);
  return { request, list, get };
}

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

it("routes real SDK requests using trusted profiles and retries a malformed response on the same GPT profile", async () => {
  const { request, list, get } = setup();
  const calls: Array<{ url: string; model: string; data: unknown }> = [];
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const body = JSON.parse(String(init?.body));
    calls.push({ url: String(url), model: body.model, data: JSON.parse(body.messages[1].content) });
    const content = calls.length === 1 ? "{}" : JSON.stringify(draft);
    return Response.json({ id: "test", object: "chat.completion", model: body.model, created: 1,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
    });
  });
  try {
    await expect(request({ ...input, modelName: "other", baseUrl: "https://unused.example.test" })).resolves.toEqual({
      status: 200, body: { success: true, data: { ...draft, model: "gpt-5", mode: "standard" } }
    });
    await expect(request({ ...input, mode: "fast" })).resolves.toEqual({
      status: 200, body: { success: true, data: { ...draft, model: "deepseek-flash", mode: "fast" } }
    });
    const data = { site: "US", product, market };
    const gpt = { url: "https://gpt.example.test/v1/chat/completions", model: "gpt-5", data };
    expect(calls).toEqual([gpt, gpt, {
      url: "https://flash.example.test/v1/chat/completions", model: "deepseek-flash", data
    }]);
    expect(list).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith({ ref: "ref-1", workspace_id: "store", user_id: "operator" });
  } finally {
    fetch.mockRestore();
  }
});
