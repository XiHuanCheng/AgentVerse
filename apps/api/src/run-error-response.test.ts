import { EventType, type BaseEvent } from "@ag-ui/client";
import { describe, expect, it, vi } from "vitest";

import { createRunStatusDelta } from "./run-finalizer.js";
import { MODEL_SERVICE_UNAVAILABLE, publicRunErrorEvent, publicRunErrorMessage, reportRunError } from "./run-error-response.js";

const requestId = "87fcf0a4-bb1b-4d77-bfea-b260dad7bef8";
const rawError = `Internal Server Error (request_id: ${requestId})`;

describe("public run errors", () => {
  it("explains a Model Studio billing rejection without exposing the request", () => {
    const failure = Object.assign(new Error("private prompt"), { data: { error: { code: "Arrearage" } } });
    const message = reportRunError(failure, "run-1");
    expect(message).toContain("百炼");
    expect(message).toContain("欠费");
    expect(message).not.toContain("private");
  });

  it("keeps the provider request ID in service diagnostics", () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      expect(reportRunError(new Error(rawError), "run-1")).toBe(MODEL_SERVICE_UNAVAILABLE);
      expect(log).toHaveBeenCalledWith("[AgentVerse] model service unavailable", expect.objectContaining({
        runId: "run-1",
        requestId
      }));
    } finally {
      log.mockRestore();
    }
  });

  it("redacts legacy terminal events and status deltas without mutating the stored events", () => {
    const terminal = { type: EventType.RUN_ERROR, message: rawError, timestamp: 1 } as BaseEvent;
    const delta = createRunStatusDelta("failed", { errorMessage: rawError, runId: "run-1" });

    expect(publicRunErrorMessage(rawError)).toBe(MODEL_SERVICE_UNAVAILABLE);
    expect(publicRunErrorEvent(terminal)).toMatchObject({ type: EventType.RUN_ERROR, message: MODEL_SERVICE_UNAVAILABLE });
    expect(publicRunErrorEvent(delta)).toMatchObject({
      type: EventType.STATE_DELTA,
      delta: [{ path: "/runStatus", value: "failed" }, { path: "/errorMessage", value: MODEL_SERVICE_UNAVAILABLE }]
    });
    expect(JSON.stringify([terminal, delta])).toContain(requestId);
    expect(publicRunErrorMessage("RUN_TIMEOUT:60000")).toBe("RUN_TIMEOUT:60000");
  });
});
