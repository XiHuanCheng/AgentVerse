import type { ConfigResourceRecord } from "@datafoundry/metadata";
import { expect, it, vi } from "vitest";
import { createAmazonGenerator, generateAmazonText } from "./amazon-model.js";
import type { ConfigApiContext } from "./routes/types.js";

const scope = { workspace_id: "shop", user_id: "operator", kind: "model-profile" as const };
const flash = "deepseek-ai/deepseek-v4.1-flash-1017";
const profile = (id: string, modelName: string, overrides: Partial<ConfigResourceRecord> = {}): ConfigResourceRecord => ({
  ...scope, id, name: id, payload: { modelName }, builtin: id === "server-default", default_enabled: true,
  status: "connected", revision: 1, created_at: "", updated_at: "", ...overrides
});
const setup = (profiles: ConfigResourceRecord[], deploymentModel = flash) => {
  const list = vi.fn(async () => profiles);
  const context = {
    workspaceId: scope.workspace_id, userId: scope.user_id, metadataStore: { configResources: { list } },
    serverModelEnv: { LLM_MODEL: deploymentModel, LLM_BASE_URL: "https://example.test/v1", LLM_API_KEY: "test" }
  } as unknown as Required<ConfigApiContext>;
  const doGenerate = vi.fn(async () => ({
    content: [{ type: "reasoning", text: "private" }, { type: "text", text: "{" }, { type: "text", text: "}" }]
  }));
  const resolve = vi.fn(async (item: ConfigResourceRecord) => ({
    model_name: item.builtin ? deploymentModel : String(item.payload.modelName ?? item.payload.model),
    model: { doGenerate }
  }));
  const run = (mode: "fast" | "standard") =>
    createAmazonGenerator(context, resolve)(mode, "Return JSON", { product: "desk" });
  return { run, list, resolve, doGenerate };
};

it("uses the deployment Flash model in fast mode and the active connected GPT in standard mode", async () => {
  const { run, list, resolve, doGenerate } = setup([
    profile("alternate", "gpt-4o", { default_enabled: false }),
    profile("failed", "gpt-5", { status: "failed" }),
    profile("server-default", "server", { status: "untested" }),
    profile("active", "openai/gpt-5.1")
  ]);
  await expect(run("fast")).resolves.toEqual({ text: "{}", model: flash });
  await expect(run("standard")).resolves.toEqual({ text: "{}", model: "openai/gpt-5.1" });
  expect(list).toHaveBeenCalledWith(scope);
  expect(resolve.mock.calls.map(([item]) => item.id)).toEqual(["server-default", "active"]);
  expect(doGenerate).toHaveBeenNthCalledWith(1, expect.objectContaining({ temperature: 0.2 }));
  expect(doGenerate).toHaveBeenNthCalledWith(2, expect.not.objectContaining({ temperature: expect.anything() }));
  expect(doGenerate).toHaveBeenCalledWith(expect.objectContaining({
    prompt: [
      { role: "system", content: "Return JSON" },
      { role: "user", content: [{ type: "text", text: '{"product":"desk"}' }] }
    ],
    abortSignal: expect.any(AbortSignal), responseFormat: { type: "json" }
  }));
});

it("accepts another ready workspace GPT when the default model is Flash", async () => {
  const { run } = setup([
    profile("fast", flash),
    profile("custom", "", { default_enabled: false, payload: { model: "gpt-4.1-mini" } })
  ]);
  await expect(run("standard")).resolves.toMatchObject({ model: "gpt-4.1-mini" });
});

it("rejects unready, out-of-scope, mislabeled and wrong-family models without making any call", async () => {
  const { run, resolve } = setup([
    profile("server-default", "gpt-4o"), profile("untested", "gpt-4o", { status: "untested" }),
    profile("gpt-5", "another-llm"), profile("audio", "gpt-4o-audio-preview"),
    profile("other-user", "gpt-5", { user_id: "other" }), profile("other-shop", flash, { workspace_id: "other" }),
    profile("disabled", flash, { status: "disabled" }), profile("non-flash", "deepseek-chat")
  ], "");
  for (const mode of ["fast", "standard"] as const) {
    await expect(run(mode)).rejects.toMatchObject({ status: 503, code: "PROVIDER_CONFIG_MISSING" });
  }
  expect(resolve).not.toHaveBeenCalled();
});

it("does not use GPT when Flash is missing or a provider cannot be initialized", async () => {
  const { run, resolve, doGenerate } = setup([profile("standard", "gpt-5")]);
  await expect(run("fast")).rejects.toMatchObject({ status: 503 });
  resolve.mockRejectedValueOnce(new Error("PROVIDER_CONFIG_MISSING:secret-id"));
  await expect(run("standard")).rejects.toMatchObject({ status: 503, message: expect.stringContaining("GPT") });
  expect(doGenerate).not.toHaveBeenCalled();
});

it("checks the actual model again before sending any sample data", async () => {
  const doGenerate = vi.fn();
  await expect(generateAmazonText({ model: { doGenerate }, model_name: flash }, "standard", "JSON", {}))
    .rejects.toMatchObject({ status: 503 });
  expect(doGenerate).not.toHaveBeenCalled();
});

it.each([
  [new DOMException("private", "TimeoutError"), 504],
  [{ statusCode: 429, message: "private" }, 429],
  [{ statusCode: 401, message: "private" }, 503],
  [new Error("private"), 502]
] as const)("redacts a provider failure %j and returns HTTP %i", async (error, status) => {
  const { run, resolve, doGenerate } = setup([profile("fast", flash), profile("standard", "gpt-4o")]);
  doGenerate.mockRejectedValueOnce(error);
  await expect(run("standard")).rejects.toMatchObject({ status, message: expect.not.stringContaining("private") });
  expect(resolve).toHaveBeenCalledTimes(1);
  expect(doGenerate).toHaveBeenCalledTimes(1);
});
