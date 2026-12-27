import { noopObserve } from "@mastra/core/tools";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createToolObservationBoundary } from "../context/tool-observation/tool-observation-boundary.js";
import { ToolObservationDispatcher } from "../context/tool-observation/tool-observation-dispatcher.js";
import { createDataCommandTools, runDataCommand } from "./data-command.js";
import { GovernedToolFactory } from "./governed-tool-factory.js";
import { buildToolPlan } from "./tool-plan.js";

describe("local numeric CLI", () => {
  beforeEach(() => { vi.stubEnv("WORKSPACE_COMMAND_ENABLED", "true"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("returns governed command observations for successive comparisons and a signed net change", async () => {
    const run = { modelName: "test", resourceId: "user", sessionId: "session", runId: "run" };
    const { packager } = createToolObservationBoundary({ identity: run });
    const dispatcher = new ToolObservationDispatcher(packager, run);
    const observed: unknown[] = [];
    const governor = new GovernedToolFactory(dispatcher, result => { observed.push(result.rawResult); });
    const commands = governor.governTools(createDataCommandTools());
    const invoke = (command: string) => commands.run_data_command?.execute?.({ command }, { observe: noopObserve });
    const totals = await invoke("compare 240 5620 120 6833");
    expect(dispatcher.isGoverned(totals)).toBe(true);
    expect(totals).toMatchObject({
      ok: true, actualOrderChange: -120, conversionEffect: -171.800712, trafficEffect: 51.800712
    });
    expect(await invoke("compare 87 1975 31 2557")).toMatchObject({
      ok: true, actualOrderChange: -56, expectedCurrentOrders: 112.637468,
      previousRatePct: 4.405063, currentRatePct: 1.212358, conversionEffect: -81.637468
    });
    expect(await invoke("change -1130.25 -5032.81")).toMatchObject({ ok: true, change: -3902.56 });
    expect(observed).toHaveLength(3);
  });

  it("rejects arbitrary commands, flags, additional statements and invalid counts", async () => {
    for (const command of [
      "help", "change 1 2; echo 3", "change 1 2\nchange 3 4", "change 1 --version",
      "compare 87 0 31 2557", "compare 100 123 29 0", "compare -5 2 2 3", "change 3 Infinity"
    ]) {
      await expect(runDataCommand(command)).resolves.toMatchObject({ ok: false });
    }
  });

  it("respects skill denials, cancellation and the command execution switch", async () => {
    const plan = buildToolPlan({
      groups: [{ source: "data-command", tools: createDataCommandTools() }],
      skillPolicy: { deniedTools: ["run_data_command"] }
    });
    expect(plan.exposedTools).toEqual({});
    await expect(runDataCommand("change 2 1", AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    vi.stubEnv("WORKSPACE_COMMAND_ENABLED", "false");
    expect(createDataCommandTools()).toEqual({});
    await expect(runDataCommand("change 2 1")).rejects.toThrow("COMMAND_DISABLED");
  });
});
