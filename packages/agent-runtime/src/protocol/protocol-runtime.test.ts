import { describe, expect, it } from "vitest";

import { InMemoryProtocolStateStore } from "./in-memory-protocol-state-store.js";
import { ProtocolRuntime } from "./protocol-runtime.js";
import type { AgentProtocolDefinition, ContextPackageRef } from "./types.js";

const contextPackageRef: ContextPackageRef = { packageId: "context-1", revision: 3 };

describe("ProtocolRuntime", () => {
  it("awaits async event handlers and only acknowledges successful deliveries", async () => {
    const store = new InMemoryProtocolStateStore();
    const delivered: string[] = [];
    const runtime = new ProtocolRuntime(createDefinition(), store, {
      onEvent: async (event) => {
        await Promise.resolve();
        delivered.push(event.type);
        return event.type !== "protocol.phase.entered";
      }
    });
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });
    expect(delivered).toEqual(["protocol.run.started", "protocol.phase.entered"]);
    expect(store.pendingEvents("run-1").map((event) => event.type)).toEqual(["protocol.phase.entered"]);
  });

  it("starts a run in the protocol initial phase with its ContextPackage reference", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());

    const state = await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });

    expect(state).toMatchObject({
      protocolId: "test/protocol",
      protocolVersion: "1",
      runId: "run-1",
      segmentId: "segment-1",
      revision: 0,
      phase: "inspect",
      status: "active",
      contextPackageRef,
      actions: [],
      domain: { inspected: false }
    });
  });

  it("rejects an action that is not allowed in the current phase", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });

    await expect(runtime.assertActionAllowed({
      runId: "run-1",
      actionName: "data.query",
      actionInput: {}
    })).rejects.toThrow("ACTION_NOT_ALLOWED_IN_PHASE:inspect:data.query");
  });

  it("carries the allowed actions of the current phase in the rejection message", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });

    await expect(runtime.assertActionAllowed({
      runId: "run-1",
      actionName: "data.query",
      actionInput: {}
    })).rejects.toThrow("ACTION_NOT_ALLOWED_IN_PHASE:inspect:data.query:data.inspect");
  });

  it("rejects an action when a phase guard denies it", async () => {
    const definition = createDefinition();
    const inspectPhase = definition.phases.inspect;
    if (!inspectPhase) {
      throw new Error("TEST_PHASE_REQUIRED");
    }
    inspectPhase.actionGuards = {
      "data.inspect": [() => ({ allowed: false, reasonCode: "DATASOURCE_REQUIRED" })]
    };
    const runtime = new ProtocolRuntime(definition, new InMemoryProtocolStateStore());
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });

    await expect(runtime.assertActionAllowed({
      runId: "run-1",
      actionName: "data.inspect",
      actionInput: {}
    })).rejects.toThrow("PROTOCOL_GUARD_REJECTED:DATASOURCE_REQUIRED:data.inspect");
  });

  it("records a successful action and transitions using the reduced domain state", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });
    const outputContextPackageRef = { packageId: "context-1", revision: 4 };
    await beginInspect(runtime, "action-1");

    const state = await runtime.recordActionSuccess({
      runId: "run-1",
      segmentId: "segment-1",
      actionId: "action-1",
      actionName: "data.inspect",
      reduceDomain: () => ({ inspected: true }),
      outputContextPackageRef
    });

    expect(state).toMatchObject({
      revision: 2,
      phase: "query",
      domain: { inspected: true },
      contextPackageRef: outputContextPackageRef,
      actions: [{
        actionId: "action-1",
        actionName: "data.inspect",
        status: "succeeded",
        inputContextPackageRef: contextPackageRef,
        outputContextPackageRef
      }]
    });
  });

  it("commits a late result admitted in an earlier phase without regressing the current phase", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });
    await beginInspect(runtime, "action-1");
    await beginInspect(runtime, "action-2");
    await runtime.recordActionSuccess({
      runId: "run-1",
      segmentId: "segment-1",
      actionId: "action-1",
      actionName: "data.inspect",
      reduceDomain: () => ({ inspected: true }),
      outputContextPackageRef: { packageId: "context-1", revision: 4 }
    });

    const state = await runtime.recordActionSuccess({
      runId: "run-1",
      segmentId: "segment-1",
      actionId: "action-2",
      actionName: "data.inspect",
      reduceDomain: (domain) => domain,
      outputContextPackageRef: { packageId: "context-1", revision: 5 }
    });

    expect(state).toMatchObject({
      revision: 4,
      phase: "query",
      domain: { inspected: true },
      actions: [
        { actionId: "action-1", status: "succeeded" },
        { actionId: "action-2", status: "succeeded" }
      ]
    });
  });

  it("keeps the current ContextPackage reference when a result has the same revision", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());
    const current = { ...contextPackageRef, eventId: "current-event" };
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef: current });
    await beginInspect(runtime, "action-1");

    const state = await runtime.recordActionSuccess({
      runId: "run-1",
      segmentId: "segment-1",
      actionId: "action-1",
      actionName: "data.inspect",
      outputContextPackageRef: { ...contextPackageRef, eventId: "candidate-event" }
    });

    expect(state.contextPackageRef).toEqual(current);
  });

  it("rejects a result from a different ContextPackage lineage", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });
    await beginInspect(runtime, "action-1");

    await expect(runtime.recordActionSuccess({
      runId: "run-1",
      segmentId: "segment-1",
      actionId: "action-1",
      actionName: "data.inspect",
      outputContextPackageRef: { packageId: "context-stale", revision: contextPackageRef.revision }
    })).rejects.toThrow("PROTOCOL_CONTEXT_PACKAGE_MISMATCH:context-1:context-stale");
  });

  it("rejects a run whose ContextPackage reference is not resolvable", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());

    await expect(runtime.start({
      runId: "run-1",
      segmentId: "segment-1",
      contextPackageRef: { packageId: "", revision: -1 }
    })).rejects.toThrow("PROTOCOL_CONTEXT_REF_INVALID");
  });

  it("rejects a well-formed ContextPackage reference missing from durable storage", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore(), {
      contextPackageExists: async () => false
    });

    await expect(runtime.start({
      runId: "run-1",
      segmentId: "segment-1",
      contextPackageRef
    })).rejects.toThrow("PROTOCOL_CONTEXT_REF_NOT_FOUND:context-1@3");
  });

  it("records a terminal completion decision against the evaluated ContextPackage", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });
    const outputContextPackageRef = { packageId: "context-1", revision: 4 };
    await beginInspect(runtime, "action-1");
    await runtime.recordActionSuccess({
      runId: "run-1",
      segmentId: "segment-1",
      actionId: "action-1",
      actionName: "data.inspect",
      reduceDomain: () => ({ inspected: true }),
      outputContextPackageRef
    });

    const state = await runtime.proposeCompletion({
      runId: "run-1",
      segmentId: "segment-1",
      expectedRevision: 2
    });

    expect(state.status).toBe("terminal");
    expect(state.terminalDecision).toEqual({
      status: "completed",
      evaluatedContextPackageRef: outputContextPackageRef,
      evidenceRefs: []
    });
  });

  it("returns partial instead of completed when the completion rejection budget is exhausted", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore(), {
      maxCompletionRejections: 1
    });
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });

    const state = await runtime.proposeCompletion({
      runId: "run-1",
      segmentId: "segment-1",
      expectedRevision: 0
    });

    expect(state.status).toBe("terminal");
    expect(state.terminalDecision).toEqual({
      status: "partial",
      evaluatedContextPackageRef: contextPackageRef,
      missing: ["not done"],
      evidenceRefs: []
    });
  });

  it("emits ordered events for run start and initial phase entry", async () => {
    const events: Array<{ type: string; revision: number }> = [];
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore(), {
      onEvent: (event) => events.push({ type: event.type, revision: event.revision })
    });

    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });

    expect(events).toEqual([
      { type: "protocol.run.started", revision: 0 },
      { type: "protocol.phase.entered", revision: 0 }
    ]);
  });

  it("emits action, transition, and completion events in causal order", async () => {
    const events: string[] = [];
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore(), {
      onEvent: (event) => events.push(event.type)
    });
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });
    events.length = 0;
    await beginInspect(runtime, "action-1");
    await runtime.recordActionSuccess({
      runId: "run-1",
      segmentId: "segment-1",
      actionId: "action-1",
      actionName: "data.inspect",
      reduceDomain: () => ({ inspected: true }),
      outputContextPackageRef: { packageId: "context-1", revision: 4 }
    });
    await runtime.proposeCompletion({ runId: "run-1", segmentId: "segment-1", expectedRevision: 2 });

    expect(events).toEqual([
      "protocol.action.requested",
      "protocol.action.started",
      "protocol.action.succeeded",
      "protocol.state.updated",
      "protocol.phase.entered",
      "protocol.completion.proposed",
      "protocol.run.completed"
    ]);
  });

  it("rejects actions after the action budget is exhausted", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore(), { maxActions: 1 });
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });
    await beginInspect(runtime, "action-1");
    await runtime.recordActionSuccess({
      runId: "run-1",
      segmentId: "segment-1",
      actionId: "action-1",
      actionName: "data.inspect",
      reduceDomain: () => ({ inspected: true }),
      outputContextPackageRef: { packageId: "context-1", revision: 4 }
    });

    await expect(runtime.assertActionAllowed({
      runId: "run-1",
      actionName: "data.query",
      actionInput: {}
    })).rejects.toThrow("PROTOCOL_ACTION_BUDGET_EXHAUSTED:1");
  });

  it("returns partial when the time budget is exhausted", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore(), {
      deadlineMs: 1000,
      now: () => 1000
    });
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });

    const state = await runtime.proposeCompletion({
      runId: "run-1",
      segmentId: "segment-1",
      expectedRevision: 0
    });

    expect(state.terminalDecision).toMatchObject({
      status: "partial",
      missing: ["TIME_BUDGET_EXHAUSTED"]
    });
  });

  it("returns partial when the model ends with unmet completion requirements", async () => {
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore());
    await runtime.start({ runId: "run-1", segmentId: "segment-1", contextPackageRef });

    const state = await runtime.proposeCompletion({
      runId: "run-1",
      segmentId: "segment-1",
      expectedRevision: 0,
      forceTerminal: true
    });

    expect(state.terminalDecision).toMatchObject({
      status: "partial",
      missing: ["not done"]
    });
  });

  it("persists an explicit failed terminal decision without converting it to partial", async () => {
    const events: string[] = [];
    const runtime = new ProtocolRuntime(createDefinition(), new InMemoryProtocolStateStore(), {
      onEvent: (event) => events.push(event.type)
    });
    await runtime.start({ runId: "run-failed", segmentId: "segment-failed", contextPackageRef });
    events.length = 0;

    const state = await runtime.terminateFailure({
      runId: "run-failed",
      segmentId: "segment-failed",
      expectedRevision: 0,
      reasons: ["DATA_ACTIONS_REJECTED_BY_PROTOCOL"]
    });

    expect(state).toMatchObject({
      status: "terminal",
      terminalDecision: {
        status: "failed",
        reasons: ["DATA_ACTIONS_REJECTED_BY_PROTOCOL"]
      }
    });
    expect(events).toEqual(["protocol.completion.proposed", "protocol.run.failed"]);
  });
});

const createDefinition = (): AgentProtocolDefinition<{ inspected: boolean }> => ({
  id: "test/protocol",
  version: "1",
  initialPhase: "inspect",
  phases: {
    inspect: {
      allowedActions: ["data.inspect"],
      transitions: [{ targetPhase: "query", when: ({ state }) => state.inspected }]
    },
    query: { allowedActions: ["data.query"], transitions: [] }
  },
  createInitialState: () => ({ inspected: false }),
  completionPolicy: ({ contextPackageRef, state }) => state.inspected
    ? { status: "completed", evaluatedContextPackageRef: contextPackageRef, evidenceRefs: [] }
    : { status: "continue", reasons: ["not done"], allowedActions: ["data.inspect"] }
});

const beginInspect = async (runtime: ProtocolRuntime<{ inspected: boolean }>, actionId: string): Promise<void> => {
  await runtime.beginAction({
    runId: "run-1",
    segmentId: "segment-1",
    actionId,
    actionName: "data.inspect",
    actionInput: {}
  });
};
