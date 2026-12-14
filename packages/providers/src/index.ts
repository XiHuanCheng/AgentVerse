import { createOpenAI } from "@ai-sdk/openai";
import {
  createEnvConfig,
  isDeepSeekFlashModel,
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
  const createChat = (transport?: typeof fetch) => createOpenAI({
    apiKey,
    baseURL: config.base_url,
    ...(transport ? { fetch: transport } : {})
  }).chat(config.model);
  const legacyEffort = isDeepSeekChat(config, providerName) ? "off" : undefined;
  const flash = providerName !== "bailian" && isDeepSeekFlashModel(config.model);
  if (chat?.image && !flash) throw new Error("CHAT_IMAGE_MODEL_UNSUPPORTED");
  const generalChatImageInput = chat && flash ? (chat.image ? "attached" : "available") : undefined;
  const promptCompat = resolvePromptCompatibility(config);

  return {
    kind: "openai-compatible",
    model_name: config.model,
    model: createChat(legacyEffort ? chatTransport(legacyEffort) : undefined),
    ...(generalChatImageInput ? { generalChatImageInput } : {}),
    ...(flash && (chat?.reasoningEffort || chat?.image) ? {
      generalChatModel: createChat(chatTransport(chat.reasoningEffort ?? "off", chat.image))
    } : {}),
    ...(promptCompat ? { prompt_compat: promptCompat } : {})
  };
};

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
  return fetch(input, { ...init, body: JSON.stringify(body) });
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
