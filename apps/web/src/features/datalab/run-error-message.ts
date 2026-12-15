import type { TranslateFn } from "../../i18n/types";
import { createTranslator } from "../../i18n/translate";

const translateEnglish = createTranslator("en");
const deepSeekMissingContextKey = "chatInput.deepSeekMissingContext";
const deepSeekMissingContextInEnglish = translateEnglish(deepSeekMissingContextKey);
const modelServiceUnavailableKey = "chatInput.modelServiceUnavailable";
const modelServiceUnavailableInEnglish = translateEnglish(modelServiceUnavailableKey);

/** Replace model service diagnostics while preserving other console text. */
export function formatModelServiceError(message: string, t: TranslateFn = translateEnglish): string {
  const normalized = message.trim().replace(/^(?:(?:Error|(?:AI_)?APICallError):\s*)+/iu, "");
  if (
    normalized === "MODEL_SERVICE_UNAVAILABLE" ||
    normalized === modelServiceUnavailableInEnglish ||
    /^Internal Server Error(?:\s*\(request_id\s*:[^)\r\n]+\))?$/iu.test(normalized)
  ) {
    return t(modelServiceUnavailableKey);
  }
  return message;
}

/** Map backend run failure codes to user-facing copy. */
export function formatRunErrorMessage(message?: string, t?: TranslateFn): string {
  if (!message?.trim()) {
    return "Agent run failed";
  }
  const trimmed = message.trim();
  const serviceMessage = formatModelServiceError(trimmed, t);
  if (serviceMessage !== trimmed) return serviceMessage;
  const timeoutMatch = /^(?:Error:\s*)?RUN_TIMEOUT:(\d+)$/u.exec(trimmed);
  if (timeoutMatch) {
    const seconds = Math.round(Number(timeoutMatch[1]) / 1000);
    return t
      ? t("chatInput.runTimedOut", { seconds })
      : `Run timed out after ${seconds}s. Deep analysis often needs several minutes — increase the LLM profile "Timeout (ms)" (try 300000–600000).`;
  }
  // Live state can contain the English timeout description from the reducer.
  const formattedTimeout = /^Run timed out after (\d+)s\./u.exec(trimmed);
  if (t && formattedTimeout) {
    return t("chatInput.runTimedOut", { seconds: Number(formattedTimeout[1]) });
  }
  if (
    trimmed === deepSeekMissingContextInEnglish ||
    (/\breasoning_content\b/iu.test(trimmed) &&
      /\bthinking mode\b/iu.test(trimmed) &&
      /\bmust be passed back\b/iu.test(trimmed))
  ) {
    return t ? t(deepSeekMissingContextKey) : deepSeekMissingContextInEnglish;
  }
  if (trimmed === "RUN_CANCELLED") {
    return "Run was cancelled.";
  }
  if (/^RUN_ALREADY_ACTIVE\b/u.test(trimmed)) {
    return "This chat already has an active run. Wait for it to finish, or interrupt it to take over.";
  }
  if (trimmed.startsWith("RUN_SUBSCRIBER_CLOSED")) {
    return "Run stopped because the connection closed. Retry the query or refresh the page.";
  }
  const providerConfigMatch = /^PROVIDER_CONFIG_MISSING:(.+)$/u.exec(trimmed);
  if (providerConfigMatch) {
    const profile = providerConfigMatch[1]?.trim() || "the selected model profile";
    return `Model provider configuration is missing for "${profile}". Check the model profile API key, base URL, and model name.`;
  }
  if (
    /randomUUID/i.test(trimmed) ||
    /secure context required/i.test(trimmed) ||
    (/is not a function/i.test(trimmed) && /crypto/i.test(trimmed))
  ) {
    return "This page is not a secure context (plain HTTP on a non-localhost host), so the browser blocked required Web APIs. Open the app via HTTPS or localhost, then retry.";
  }
  return trimmed;
}
