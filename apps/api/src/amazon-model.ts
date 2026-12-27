import type { createOpenAI } from "@ai-sdk/openai";
import { matchesModelRoute, ROUTE_MODELS, type AppErrorCode, type ModelRoute as Mode } from "@datafoundry/contracts";
import type { ConfigResourceRecord } from "@datafoundry/metadata";
import { isServerLlmEnvConfigured, preferConnectedResourceId } from "./model-profile-connection-status.js";
import { BAILIAN_BILLING_MESSAGE, isBailianArrearage } from "./model-profile-test.js";
import type { ConfigApiContext } from "./routes/types.js";

type Context = Required<ConfigApiContext>;
type ChatModel = ReturnType<ReturnType<typeof createOpenAI>["chat"]>;
type Provider = { model: unknown; model_name: string };
type ResolveProvider = (profile: ConfigResourceRecord, context: Context) => Promise<Provider>;

export class AmazonModelError extends Error {
  constructor(readonly status: number, readonly code: AppErrorCode, message: string) {
    super(message);
  }
}

const missingModel = (mode: Mode) => new AmazonModelError(503, "PROVIDER_CONFIG_MISSING",
  `当前工作区没有可用的 ${ROUTE_MODELS[mode].label} 模型。请在模型设置中完成配置并测试连接。` +
  (mode === "advanced" ? "豆包需要火山方舟北京地域的 API Key。" : ""));

async function selectProfile(context: Context, mode: Mode) {
  const profiles = await context.metadataStore.configResources.list({
    workspace_id: context.workspaceId, user_id: context.userId, kind: "model-profile"
  });
  const ready = profiles.filter((profile) => {
    if (profile.user_id !== context.userId || profile.workspace_id !== context.workspaceId || profile.kind !== "model-profile") {
      return false;
    }
    if (profile.id === "server-default") {
      return profile.builtin && (profile.status === "connected" || profile.status === "untested")
        && isServerLlmEnvConfigured(context.serverModelEnv)
        && matchesModelRoute(mode, context.serverModelEnv.LLM_MODEL ?? "", context.serverModelEnv.LLM_BASE_URL ?? "");
    }
    // The display name is editable. Use exactly the model fields resolved by resolveProfileProvider.
    const model = [profile.payload.modelName, profile.payload.model]
      .find((value): value is string => typeof value === "string" && Boolean(value.trim()));
    const baseUrl = [profile.payload.baseUrl, profile.payload.base_url]
      .find((value): value is string => typeof value === "string" && Boolean(value.trim()));
    return profile.status === "connected" && !profile.payload.fallbackProfileId
      && matchesModelRoute(mode, model ?? "", baseUrl ?? "");
  });
  const preferredId = preferConnectedResourceId(ready.filter((profile) => profile.default_enabled))
    ?? preferConnectedResourceId(ready);
  return ready.find((profile) => profile.id === preferredId);
}

export function createAmazonGenerator(context: Context, resolveProvider: ResolveProvider) {
  // Resolve only after validation. A repair attempt must use the same provider as the first draft.
  let provider: Provider | undefined;
  return async (mode: Mode, instruction: string, data: unknown) => {
    if (!provider) {
      const profile = await selectProfile(context, mode);
      if (!profile) throw missingModel(mode);
      provider = await resolveProvider(profile, context).catch(() => { throw missingModel(mode); });
    }
    return generateAmazonText(provider, mode, instruction, data);
  };
}

export async function generateAmazonText(
  provider: Provider, mode: Mode, instruction: string, data: unknown
): Promise<{ text: string; model: string }> {
  const { baseUrl, label } = ROUTE_MODELS[mode];
  if (!matchesModelRoute(mode, provider.model_name, baseUrl)) throw missingModel(mode);
  const signal = AbortSignal.timeout(mode === "advanced" ? 85_000 : 55_000);
  try {
    const result = await (provider.model as ChatModel).doGenerate({
      prompt: [
        { role: "system", content: instruction },
        { role: "user", content: [{ type: "text", text: JSON.stringify(data) }] }
      ],
      responseFormat: { type: "json" },
      ...(mode === "fast" ? { temperature: 0.2 } : {}),
      maxOutputTokens: 4_096,
      abortSignal: signal
    });
    const text = result.content.flatMap((item) => item.type === "text" ? [item.text] : []).join("");
    return { text, model: provider.model_name };
  } catch (error) {
    // SDK errors may include the full prompt and the provider's response body.
    if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) {
      throw new AmazonModelError(504, "INTERNAL_ERROR", `${label} 生成 Listing 超时，请重试。`);
    }
    const status = error && typeof error === "object" && "statusCode" in error ? error.statusCode : undefined;
    if (mode === "standard-qwen" && isBailianArrearage(error)) {
      throw new AmazonModelError(422, "PROVIDER_TEST_FAILED", BAILIAN_BILLING_MESSAGE);
    }
    if (status === 401 || status === 403) throw missingModel(mode);
    if (status === 429) {
      throw new AmazonModelError(429, "PROVIDER_RATE_LIMITED", `${label} 请求过于频繁，请稍后重试。`);
    }
    throw new AmazonModelError(502, "INTERNAL_ERROR", `${label} 生成 Listing 失败，请检查模型连接后重试。`);
  }
}
