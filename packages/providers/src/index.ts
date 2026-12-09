import { createOpenAI } from "@ai-sdk/openai";
import { createEnvConfig } from "@datafoundry/contracts";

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
      prompt_compat?: ModelPromptCompatibility;
    }
  | {
      kind: "mock";
      model_name: string;
    };

export type ModelPromptCompatibility = {
  requires_non_empty_message_content?: boolean;
};

export const createModelProvider = (env: Record<string, string | undefined>): ModelProvider => {
  const config = createEnvConfig(env);
  return createModelProviderFromConfig({
    provider: config.llm.provider,
    model: config.llm.model,
    base_url: config.llm.base_url,
    ...(config.llm.api_key ? { api_key: config.llm.api_key } : {})
  });
};

/** Create one model provider from a persisted model-profile configuration. */
export const createModelProviderFromConfig = (config: ChatProviderConfig): ModelProvider => {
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

  const provider = createOpenAI({
    apiKey: config.api_key,
    baseURL: config.base_url,
    ...(isDeepSeekChat(config, providerName) ? { fetch: fetchDeepSeekChat } : {})
  });
  const promptCompat = resolvePromptCompatibility(config);

  return {
    kind: "openai-compatible",
    model_name: config.model,
    model: provider.chat(config.model),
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

// The OpenAI chat adapter does not replay the reasoning_content required on DeepSeek tool turns.
const fetchDeepSeekChat: typeof fetch = (input, init) => {
  if (typeof init?.body !== "string") {
    return fetch(input, init);
  }
  const body = JSON.parse(init.body) as Record<string, unknown>;
  return fetch(input, {
    ...init,
    body: JSON.stringify({ ...body, thinking: { type: "disabled" } })
  });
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
