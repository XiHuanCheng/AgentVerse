import { EventType, type BaseEvent } from "@ag-ui/client";
import { BAILIAN_BILLING_MESSAGE, isBailianArrearage } from "./model-profile-test.js";

export const MODEL_SERVICE_UNAVAILABLE = "MODEL_SERVICE_UNAVAILABLE";

const providerServerError = /^(?:(?:Error|(?:AI_)?APICallError):\s*)*(?:Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout)(?:\s*\(request[_ ]id:\s*[\w-]+\))?\.?$/iu;
const providerRequestId = /\brequest[_ ]id:\s*([a-z0-9_-]{1,128})\b/iu;

export function publicRunErrorMessage(message: string): string {
  return providerServerError.test(message.trim()) ? MODEL_SERVICE_UNAVAILABLE : message;
}

/** Log a provider failure with its correlation ID and expose a stable code to clients. */
export function reportRunError(error: unknown, runId: string): string {
  if (isBailianArrearage(error)) return BAILIAN_BILLING_MESSAGE;
  const message = error instanceof Error ? error.message : String(error);
  const statusCode = error instanceof Error && "statusCode" in error && typeof error.statusCode === "number"
    ? error.statusCode : undefined;
  const providerFailure = error instanceof Error && /^(?:AI_)?APICallError$/u.test(error.name)
    && statusCode !== undefined && statusCode >= 500 && statusCode < 600;
  const publicMessage = providerFailure ? MODEL_SERVICE_UNAVAILABLE : publicRunErrorMessage(message);
  if (publicMessage === MODEL_SERVICE_UNAVAILABLE && message !== MODEL_SERVICE_UNAVAILABLE) {
    console.warn("[AgentVerse] model service unavailable", {
      runId,
      statusCode,
      requestId: providerRequestId.exec(message)?.[1]
    });
  }
  return publicMessage;
}

/** Redact legacy failures when replaying persisted run events. */
export function publicRunErrorEvent(event: BaseEvent): BaseEvent {
  if (event.type === EventType.RUN_ERROR && "message" in event && typeof event.message === "string") {
    const message = publicRunErrorMessage(event.message);
    if (message !== event.message) {
      return { type: EventType.RUN_ERROR, message, timestamp: event.timestamp } as BaseEvent;
    }
  }
  if (event.type === EventType.STATE_DELTA && "delta" in event && Array.isArray(event.delta)) {
    return { ...event, delta: event.delta.map((operation) => {
      if (operation?.path !== "/errorMessage" || typeof operation.value !== "string") return operation;
      return { ...operation, value: publicRunErrorMessage(operation.value) };
    }) } as BaseEvent;
  }
  return event;
}
