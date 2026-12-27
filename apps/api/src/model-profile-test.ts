export const BAILIAN_BILLING_MESSAGE =
  "阿里云百炼拒绝了请求（Arrearage）。请检查该 API Key 所属账号的欠费与可用余额，处理后重新测试连接。";

export const isBailianArrearage = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const { code, data, message } = error as {
    code?: string; data?: { error?: { code?: string } }; message?: string;
  };
  return code === "Arrearage" || data?.error?.code === "Arrearage"
    || /\bArrearage\b|Access denied, please make sure your account is in good standing/i.test(message ?? "");
};

/** Normalize probe failures into stable PROVIDER_* messages for the config API. */
export const modelProfileTestFailureMessage = (error: unknown): string => {
  if (isBailianArrearage(error)) return "PROVIDER_TEST_FAILED:" + BAILIAN_BILLING_MESSAGE;
  const message = error instanceof Error ? error.message : String(error);
  const trimmed = message.trim() || "Model provider probe failed.";
  if (trimmed.startsWith("PROVIDER_CONFIG_MISSING:") || trimmed.startsWith("PROVIDER_TEST_FAILED:")) {
    return trimmed;
  }
  if (
    error instanceof Error
    && (error.name === "TimeoutError" || error.name === "AbortError" || /timed?\s*out|aborted/iu.test(trimmed))
  ) {
    return "PROVIDER_TEST_FAILED:Connection timed out while reaching the model provider.";
  }
  return `PROVIDER_TEST_FAILED:${trimmed}`;
};

/** Short success confirmation for connectivity test responses. */
export const modelProfileTestSuccessReason = (input: {
  model: string;
  response: string;
}): string => {
  const response = input.response.trim();
  if (response) {
    return `Model "${input.model}" responded successfully (${response}).`;
  }
  return `Model "${input.model}" responded successfully.`;
};

export const isRevisionConflictError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return message.startsWith("REVISION_CONFLICT:");
};
