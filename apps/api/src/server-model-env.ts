import { readFileSync, statSync } from "node:fs";
import { isDeepSeekFlashModel } from "./model-profile-connection-status.js";

export type ServerModelEnv = {
  LLM_PROVIDER?: string | undefined;
  LLM_BASE_URL?: string | undefined;
  LLM_MODEL?: string | undefined;
  LLM_API_KEY?: string | undefined;
};

type Environment = Readonly<Record<string, string | undefined>>;

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;

const chatBaseUrl = (input: unknown): string | undefined => {
  if (typeof input !== "string" || !URL.canParse(input)) return undefined;
  const url = new URL(input);
  const endpoint = /\/chat\/completions\/?$/u;
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !endpoint.test(url.pathname)) {
    return undefined;
  }
  return url.origin + url.pathname.replace(endpoint, "");
};

const resolveApiKey = (input: unknown, env: Environment): string | undefined => {
  if (typeof input !== "string") return undefined;
  const value = input.trim();
  const variable = /^\$\{([A-Z_][A-Z0-9_]*)\}$/iu.exec(value)?.[1];
  const key = variable ? (Object.hasOwn(env, variable) ? env[variable]?.trim() : undefined) : value;
  return key && !key.includes("${") && /^[\x21-\x7E]+$/u.test(key) ? key : undefined;
};

const readWorkBuddyModel = (path: string, env: Environment): ServerModelEnv | undefined => {
  try {
    const stats = statSync(path);
    if (!stats.isFile() || stats.size > 1024 * 1024) return undefined;
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/u, ""));
    const entries = Array.isArray(parsed) ? parsed : record(parsed)?.models;
    for (const entry of Array.isArray(entries) ? entries : []) {
      const model = record(entry);
      const id = typeof model?.id === "string" ? model.id.trim() : undefined;
      if (!id || !isDeepSeekFlashModel(id)) continue;
      const baseUrl = chatBaseUrl(model?.url);
      const apiKey = resolveApiKey(model?.apiKey, env);
      if (baseUrl && apiKey) {
        return {
          LLM_PROVIDER: "openai-compatible",
          LLM_BASE_URL: baseUrl,
          LLM_MODEL: id,
          LLM_API_KEY: apiKey,
        };
      }
    }
  } catch {
    // File and parse errors can include sensitive content. Report only a fixed diagnostic.
  }
  return undefined;
};

export const loadServerModelEnv = (env: Environment = process.env): ServerModelEnv => {
  const configured = {
    LLM_PROVIDER: env.LLM_PROVIDER,
    LLM_BASE_URL: env.LLM_BASE_URL,
    LLM_MODEL: env.LLM_MODEL,
    LLM_API_KEY: env.LLM_API_KEY,
  };
  const path = env.WORKBUDDY_MODEL_CONFIG?.trim();
  if (configured.LLM_API_KEY?.trim() || !path) return configured;

  const imported = readWorkBuddyModel(path, env);
  if (!imported) console.warn("[data-foundry] WORKBUDDY_MODEL_CONFIG does not provide a usable DeepSeek Flash model.");
  return imported ?? configured;
};
