import type { RunAgentInput } from "@ag-ui/client";
import { describe, expect, it } from "vitest";

import { extractEffectiveRunConfig } from "./run-input.js";

describe("extractEffectiveRunConfig protocol selection", () => {
  it("only accepts the known reasoning modes on general conversations", () => {
    for (const reasoningEffort of ["off", "high", "max"]) {
      const input = createInput({ sessionKind: "general", reasoningEffort });
      expect(extractEffectiveRunConfig(input).reasoningEffort).toBe(reasoningEffort);
      expect(extractEffectiveRunConfig(input, undefined, undefined, "datalab")).not.toHaveProperty("reasoningEffort");
    }
    expect(extractEffectiveRunConfig(createInput({
      sessionKind: "general", reasoningEffort: "invalid"
    }))).not.toHaveProperty("reasoningEffort");
  });

  it("parses an explicit protocol identity from run_config", () => {
    const config = extractEffectiveRunConfig(createInput({
      protocol: { id: "data-analysis", version: "1" }
    }));

    expect(config.protocol).toEqual({ protocolId: "data-analysis", protocolVersion: "1" });
  });

  it("rejects a partially specified explicit protocol", () => {
    expect(() => extractEffectiveRunConfig(createInput({
      protocol: { id: "data-analysis" }
    }))).toThrow("INVALID_PROTOCOL_SELECTION");
  });
});

const createInput = (runConfig: Record<string, unknown>): RunAgentInput => ({
  context: [],
  forwardedProps: { run_config: runConfig },
  messages: [],
  runId: "run-1",
  state: {},
  threadId: "thread-1",
  tools: []
});
