import type { RunAgentInput } from "@ag-ui/client";
import { describe, expect, it } from "vitest";

import { extractEffectiveRunConfig } from "./run-input.js";

describe("extractEffectiveRunConfig protocol selection", () => {
  it("keeps the free-only Standard request on a general chat", () => {
    const input = createInput({ sessionKind: "general", activeLlmProfileId: "glm-id", standardMode: true });
    expect(extractEffectiveRunConfig(input)).toMatchObject({ activeLlmProfileId: "glm-id", modelRoute: "standard" });
    expect(extractEffectiveRunConfig(input, undefined, undefined, "datalab")).not.toHaveProperty("modelRoute");
  });

  it.each(["advanced", "standard", "standard-qwen", "fast"])("preserves %s only in general chat", modelRoute => {
    const input = createInput({ sessionKind: "general", modelRoute });
    expect(extractEffectiveRunConfig(input).modelRoute).toBe(modelRoute);
    expect(extractEffectiveRunConfig(input, undefined, undefined, "datalab")).not.toHaveProperty("modelRoute");
  });

  it("rejects unknown routes and preserves the free-only flag from older clients", () => {
    expect(() => extractEffectiveRunConfig(createInput({ sessionKind: "general", modelRoute: "auto" })))
      .toThrow("PROVIDER_CONFIG_MISSING");
    expect(extractEffectiveRunConfig(createInput({
      sessionKind: "general", modelRoute: "standard-qwen", standardMode: true
    })).modelRoute).toBe("standard");
  });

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

  it("allows workspace-enabled knowledge bases on general conversations while blocking unauthorized IDs and datasources", () => {
    const defaults = {
      enabledDatasourceIds: ["db-1"],
      enabledKnowledgeIds: ["kb-shop", "kb-policy"],
      enabledMcpServerIds: ["mcp-1"],
      enabledSkillIds: ["skill-1"]
    };
    const defaultGeneral = extractEffectiveRunConfig(
      createInput({ sessionKind: "general", enabledDatasourceIds: ["db-1"] }),
      "db-1",
      defaults,
      "general"
    );
    expect(defaultGeneral.enabledDatasourceIds).toEqual([]);
    expect(defaultGeneral.enabledMcpServerIds).toEqual([]);
    expect(defaultGeneral.enabledSkillIds).toEqual([]);
    expect(defaultGeneral.enabledKnowledgeIds).toEqual(["kb-shop", "kb-policy"]);

    const narrowed = extractEffectiveRunConfig(
      createInput({ sessionKind: "general", enabledKnowledgeIds: ["kb-policy", "unauthorized-kb"] }),
      undefined,
      defaults,
      "general"
    );
    expect(narrowed.enabledKnowledgeIds).toEqual(["kb-policy"]);

    const disabled = extractEffectiveRunConfig(
      createInput({ sessionKind: "general", enabledKnowledgeIds: [] }),
      undefined,
      defaults,
      "general"
    );
    expect(disabled.enabledKnowledgeIds).toEqual([]);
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
