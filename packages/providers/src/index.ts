import { createOpenAI } from "@ai-sdk/openai";
import {
  createEnvConfig,
  ROUTE_MODELS,
  matchesModelRoute,
  isDeepSeekFlashModel,
  isFreeStandardModel,
  type GeneralChatOptions,
  type ReasoningEffort
} from "@datafoundry/contracts";

export type ChatProviderConfig = {
  provider: string;
  model: string;
  base_url: string;
  api_key?: string;
};

export type EmbeddingProviderConfig = {
  provider: string;
  model: string;
  base_url: string;
  embedding_dim: number;
  output_type: "dense";
  api_key?: string;
};

export type ModelProvider =
  | {
      kind: "openai-compatible";
      model_name: string;
      model: unknown;
      /** Run-scoped chat model only. Title generation and other callers keep using model. */
      generalChatModel?: unknown;
      /** Capability and attachment state for this turn. The image itself stays in chatTransport. */
      generalChatImageInput?: "available" | "attached";
      prompt_compat?: ModelPromptCompatibility;
    }
  | {
      kind: "mock";
      model_name: string;
    };

export type ModelPromptCompatibility = {
  requires_non_empty_message_content?: boolean;
};

export const createModelProvider = (
  env: Record<string, string | undefined>, chat?: GeneralChatOptions
): ModelProvider => {
  const config = createEnvConfig(env);
  return createModelProviderFromConfig({
    provider: config.llm.provider,
    model: config.llm.model,
    base_url: config.llm.base_url,
    ...(config.llm.api_key ? { api_key: config.llm.api_key } : {})
  }, chat);
};

/** Create one model provider from a persisted model-profile configuration. */
export const createModelProviderFromConfig = (config: ChatProviderConfig, chat?: GeneralChatOptions): ModelProvider => {
  const providerName = normalizeChatProviderName(config.provider);
  const freeGlm = isFreeStandardModel(config.model, config.base_url);
  if (chat?.modelRoute && !matchesModelRoute(chat.modelRoute, config.model, config.base_url)) {
    throw new Error("PROVIDER_CONFIG_MISSING:" + ROUTE_MODELS[chat.modelRoute].modelName);
  }
  if (!providerName) {
    throw new Error(`PROVIDER_UNSUPPORTED:${config.provider}`);
  }

  if (!config.api_key) {
    return {
      kind: "mock",
      model_name: config.model
    };
  }

  const apiKey = config.api_key;
  const client = (transport?: typeof fetch) => createOpenAI({
    apiKey,
    baseURL: config.base_url,
    ...(transport ? { fetch: transport } : {})
  });
  const legacyEffort = isDeepSeekChat(config, providerName) ? "off" : undefined;
  const flash = providerName !== "bailian" && isDeepSeekFlashModel(config.model);
  if (chat?.image && !flash) throw new Error("CHAT_IMAGE_MODEL_UNSUPPORTED");
  const generalChatImageInput = chat && flash ? (chat.image ? "attached" : "available") : undefined;
  const promptCompat = resolvePromptCompatibility(config);
  const officialTerra = config.model === "gpt-6.1-terra"
    && /^https:\/\/api\.openai\.com\/v1\/?$/i.test(config.base_url);
  const officialRoute = freeGlm ? "standard"
    : matchesModelRoute("standard-qwen", config.model, config.base_url) ? "standard-qwen"
    : matchesModelRoute("advanced", config.model, config.base_url) ? "advanced" : undefined;
  const transport = officialRoute ? officialChatTransport(officialRoute)
    : legacyEffort ? chatTransport(legacyEffort) : undefined;

  return {
    kind: "openai-compatible",
    model_name: config.model,
    model: officialTerra
      ? terraResponses(client().responses(config.model))
      : client(transport).chat(config.model),
    ...(generalChatImageInput ? { generalChatImageInput } : {}),
    ...(flash && (chat?.reasoningEffort || chat?.image) ? {
      generalChatModel: client(chatTransport(chat.reasoningEffort ?? "off", chat.image)).chat(config.model)
    } : {}),
    ...(promptCompat ? { prompt_compat: promptCompat } : {})
  };
};

// Verify the final request as well as the profile. Connection tests, titles and streams
// must stay on the selected provider and send only its own reasoning options.
const officialChatTransport = (route: "advanced" | "standard" | "standard-qwen"): typeof fetch => (input, init) => {
  const expected = ROUTE_MODELS[route];
  if (String(input) !== expected.baseUrl + "/chat/completions" || typeof init?.body !== "string") {
    throw new Error("PROVIDER_CONFIG_MISSING:" + expected.modelName);
  }
  const body = JSON.parse(init.body);
  if (body.model !== expected.modelName) throw new Error("PROVIDER_CONFIG_MISSING:" + expected.modelName);
  if (route === "standard") body.thinking = { type: "disabled" };
  if (route === "standard-qwen") body.enable_thinking = false;
  if (route === "advanced") {
    // Use Ark's sampling defaults and avoid spending output tokens on hidden reasoning.
    delete body.temperature;
    delete body.reasoning_effort;
    body.thinking = { type: "disabled" };
  }
  return fetch(input, { ...init, body: JSON.stringify(body), redirect: "error" });
};

type ResponsesModel = ReturnType<ReturnType<typeof createOpenAI>["responses"]>;

// Terra tools require Responses. The current SDK does not recognize GPT-6 as a
// reasoning model yet, so supply the same options for streaming and direct calls.
function terraResponses(model: ResponsesModel): ResponsesModel {
  const prepare = (options: Parameters<ResponsesModel["doGenerate"]>[0]) => {
    const { temperature, topP, providerOptions, ...rest } = options;
    return {
      ...rest,
      providerOptions: {
        ...providerOptions,
        openai: {
          // Reserve small connection checks and title budgets for visible text.
          ...(options.maxOutputTokens != null && options.maxOutputTokens <= 256
            ? { reasoningEffort: "none" }
            : options.responseFormat?.type === "json" ? { reasoningEffort: "low" } : {}),
          ...providerOptions?.openai,
          forceReasoning: true,
          store: false
        }
      }
    };
  };
  return {
    specificationVersion: model.specificationVersion,
    provider: model.provider,
    modelId: model.modelId,
    supportedUrls: model.supportedUrls,
    doGenerate: options => model.doGenerate(prepare(options)),
    doStream: options => model.doStream(prepare(options))
  };
}

const normalizeChatProviderName = (provider: string) => {
  const normalized = provider.trim().toLowerCase().replaceAll("_", "-");
  if (
    normalized === "openai-compatible"
    || normalized === "bailian"
    || normalized === "deepseek"
    || normalized === "openai"
  ) {
    return normalized;
  }

  return undefined;
};

type ChatProviderName = NonNullable<ReturnType<typeof normalizeChatProviderName>>;

const isDeepSeekChat = (config: ChatProviderConfig, provider: ChatProviderName): boolean => {
  const hostname = URL.canParse(config.base_url) ? new URL(config.base_url).hostname : undefined;
  return provider === "deepseek"
    || hostname === "api.deepseek.com"
    || (provider === "openai-compatible"
      && /^(?:deepseek-ai\/)?deepseek-(?:flash|v4(?:\.\d+)?-(?:flash|pro))$/iu.test(config.model.trim()));
};

const chatTransport = (
  effort: ReasoningEffort, image?: GeneralChatOptions["image"]
): typeof fetch => (input, init) => {
  if (typeof init?.body !== "string") {
    return fetch(input, init);
  }
  const body = JSON.parse(init.body) as Record<string, unknown>;
  // OpenAI chat does not replay reasoning_content on tool turns. Never enable
  // thinking for a tool request or for history carrying a tool call/result.
  const toolTurn = (Array.isArray(body.tools) && body.tools.length > 0)
    || (Array.isArray(body.messages) && body.messages.some((message) =>
      message?.role === "tool" || message?.tool_calls?.length));
  const enabled = effort !== "off" && !toolTurn;
  body.thinking = { type: enabled ? "enabled" : "disabled" };
  if (enabled) body.reasoning_effort = effort;
  else delete body.reasoning_effort;
  // Attach only at the provider boundary: Mastra's persisted context snapshots
  // and token budgeting must never receive the base64 payload.
  if (image) {
    const current = Array.isArray(body.messages) ? body.messages.at(-1) : undefined;
    if (toolTurn || current?.role !== "user") throw new Error("CHAT_IMAGE_MISSING_USER");
    current.content = [
      ...(Array.isArray(current.content) ? current.content : [{ type: "text", text: current.content }]),
      { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.data}` } }
    ];
  }
  return fetch(input, { ...init, body: JSON.stringify(body), redirect: "error" });
};

const resolvePromptCompatibility = (config: ChatProviderConfig): ModelPromptCompatibility | undefined => {
  const normalizedProvider = config.provider.trim().toLowerCase().replaceAll("_", "-");
  const normalizedBaseUrl = config.base_url.trim().toLowerCase();
  const requiresNonEmptyMessageContent =
    normalizedProvider === "bailian"
    || normalizedBaseUrl.includes("dashscope.aliyuncs.com");

  return requiresNonEmptyMessageContent
    ? { requires_non_empty_message_content: true }
    : undefined;
};
