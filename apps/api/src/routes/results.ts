import { createErrorResult, createSuccessResult, type AppErrorCode } from "@datafoundry/contracts";
import type { ConfigApiResponse } from "./types.js";

export const ok = (data: unknown, status = 200): ConfigApiResponse => ({
  body: createSuccessResult(data),
  status
});
export const fail = (status: number, code: AppErrorCode, message: string): ConfigApiResponse => ({
  body: createErrorResult(code, message),
  status
});
export const methodNotAllowed = (): ConfigApiResponse => fail(405, "BAD_REQUEST", "Method not allowed.");
