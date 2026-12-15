import { EventType, type BaseEvent } from "@ag-ui/client";
import { InteractionRuntimeAdapter, type InteractionResume } from "./interaction-runtime-adapter.js";
import { createMetadataStore, createVerifiedTestIdentity, type MetadataStore } from "@datafoundry/metadata";
import { mkdtempSync, rmSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, it } from "vitest";

import { handleConfigApiRequest, type ConfigApiContext } from "./config-api.js";
import { RunCancelRegistry } from "./run-cancel-registry.js";
import { RunLifecycle } from "./run-lifecycle.js";
import { RunEventPipeline } from "./run-event-pipeline.js";
import { ToolCallResultBridge } from "./tool-call-result-bridge.js";
import { reclaimOrphanedQueuedAndRunningRuns } from "./stale-active-runs.js";

let root: string;
let owner: MetadataStore;
let peer: MetadataStore;
let scope: { user_id: string; run_id: string };
let runCancelRegistry: RunCancelRegistry;
const session_id = "test-session";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "agentverse-runs-"));
  const options = { database_path: join(root, "metadata.sqlite") };
  owner = createMetadataStore(options);
  peer = createMetadataStore(options);
  scope = { user_id: createVerifiedTestIdentity(owner).userId, run_id: "test-run" };
  owner.sessions.create({ id: session_id, user_id: scope.user_id });
  runCancelRegistry = new RunCancelRegistry();
});

afterEach(() => {
  owner.close();
  peer.close();
  rmSync(root, { recursive: true, force: true });
});

function begin() {
  return RunLifecycle.claim(owner, {
    id: scope.run_id, user_id: scope.user_id, session_id, user_input: "Question"
  });
}

async function request(path: string, method = "GET") {
  const stream = Object.assign(Readable.from(method === "POST" ? [Buffer.from("{}")] : []), {
    method, url: path, headers: { "content-type": "application/json" }
  });
  const response = await handleConfigApiRequest(stream as IncomingMessage, path, {
    metadataStore: peer, userId: scope.user_id, runCancelRegistry
  } as ConfigApiContext);
  expect(response?.status).toBe(200);
  return (response?.body as { data: unknown }).data;
}

it("keeps both session reads side-effect free before a cancel handle exists", async () => {
  begin();
  const before = owner.runs.get(scope);
  const events = owner.runEvents.listByRun(scope);
  const activeRun = { activeRunId: scope.run_id, status: "running" };
  expect(await request("/api/v1/sessions")).toMatchObject({ sessions: [{ activeRun }] });
  expect(await request("/api/v1/sessions/" + session_id + "/conversation")).toMatchObject({ activeRun });
  expect(owner.runs.get(scope)).toEqual(before);
  expect(owner.runEvents.listByRun(scope)).toEqual(events);
});

it("cancels before registration, fencing off a delayed tool launch and terminal callback", async () => {
  const execution = begin();
  expect(await request("/api/v1/runs/" + scope.run_id + "/cancel", "POST")).toMatchObject({ canceled: true });
  expect(execution.isCurrent()).toBe(false);
  expect(execution.heartbeat()).toBe(false);
  expect(execution.transition({ status: "completed" })).toEqual([]);
  expect(owner.runs.get(scope)).toMatchObject({ status: "canceled", version: 1 });
  expect(owner.runEvents.listByRun(scope).filter(record => record.event_type === EventType.RUN_FINISHED)).toHaveLength(1);
});

it("preserves another API's live lease, rejects expired writes and reclaims once", () => {
  const execution = begin();
  const local = new RunCancelRegistry();
  local.register({ userId: scope.user_id, runId: scope.run_id, sessionId: session_id, cancel: () => {} });
  const reclaim = () => reclaimOrphanedQueuedAndRunningRuns({ metadataStore: peer });
  expect(reclaim()).toBe(0);
  expect(execution.heartbeat()).toBe(true);
  peer.db.exec("UPDATE runs SET lease_until_ms = 1");
  expect(execution.heartbeat()).toBe(false);
  expect(execution.transition({ status: "completed" })).toEqual([]);
  expect(reclaim()).toBe(1);
  expect(reclaim()).toBe(0);
  expect(owner.runs.get(scope)).toMatchObject({ status: "canceled", error_message: "STALE_ACTIVE_RUN_RECLAIMED" });
});

function approval(): InteractionResume {
  return {
    interrupt: {
      runId: scope.run_id, toolCallId: "approve-1", toolName: "submit_plan",
      args: { plan: "forecast" }, suspendPayload: { steps: ["review"] }, resumeSchema: { type: "boolean" }
    },
    response: true, fingerprint: "accept-1"
  };
}

function suspend(execution: RunLifecycle) {
  const adapter = new InteractionRuntimeAdapter(owner, scope.user_id, session_id, scope.run_id);
  const interrupt = { type: "mastra_suspend", ...approval().interrupt };
  const event = { type: EventType.CUSTOM, name: "on_interrupt", value: JSON.stringify(interrupt) };
  return execution.transition({
    status: "suspended",
    prepare: () => [adapter.capture(event as BaseEvent)!.event, event as BaseEvent]
  });
}

it("rolls back state, interaction and events together if journal insertion fails", () => {
  const execution = begin();
  owner.db.exec(`
    CREATE TRIGGER fail_delta BEFORE INSERT ON run_events
    WHEN NEW.event_type = 'STATE_DELTA'
    BEGIN SELECT RAISE(ABORT, 'injected journal failure'); END;
  `);
  expect(() => suspend(execution)).toThrow("injected journal failure");
  expect(peer.runs.get(scope)).toMatchObject({ status: "running", version: 0 });
  expect(peer.interactions.listPendingBySession(execution.attempt)).toHaveLength(0);
  expect(peer.runEvents.listByRun(scope)).toHaveLength(execution.started.length);
  expect(execution.isCurrent()).toBe(true);
});

it("keeps approvals after restart, validates identity and consumes each request once", () => {
  const first = begin();
  suspend(first);
  owner.close();
  owner = createMetadataStore({ database_path: join(root, "metadata.sqlite") });
  expect(reclaimOrphanedQueuedAndRunningRuns({ metadataStore: owner })).toBe(0);
  const suspended = owner.runs.get(scope);
  expect(suspended).toMatchObject({ status: "suspended", version: 1 });
  expect(owner.runEvents.listByRun(scope).some(record => record.event_type === EventType.RUN_FINISHED)).toBe(false);
  const forged = approval();
  forged.interrupt.toolCallId = "not-pending";
  expect(() => RunLifecycle.resume(owner, suspended, forged)).toThrow("INTERACTION_NOT_FOUND");
  const modified = approval();
  modified.interrupt.args = { plan: "forged" };
  expect(() => RunLifecycle.resume(owner, suspended, modified)).toThrow("INTERACTION_IDENTITY_MISMATCH");
  expect(owner.runs.get(scope)).toEqual(suspended);
  const resumed = RunLifecycle.resume(owner, suspended, approval());
  expect(resumed.attempt).toMatchObject({ status: "running", version: 2 });
  expect(resumed.attempt.lease_token).not.toBe(first.attempt.lease_token);
  expect(peer.runs.compareAndSet({ expected: first.attempt, status: "completed" })).toBe(false);
  expect(() => RunLifecycle.resume(peer, suspended, approval())).toThrow("INTERACTION_NOT_RESUMABLE");
  expect(owner.interactions.listPendingBySession(first.attempt)).toHaveLength(0);
  expect(resumed.transition({ status: "completed" })).toHaveLength(2);
  expect(owner.runEvents.listByRun(scope).filter(record => JSON.parse(record.payload_json).name === "interaction.resolved")).toHaveLength(1);
});

it("closes pending interactions atomically on cancellation and rejects a late approval", async () => {
  const execution = begin();
  suspend(execution);
  const suspended = owner.runs.get(scope);
  const path = "/api/v1/runs/" + scope.run_id + "/cancel";
  await request(path, "POST");
  const history = owner.runEvents.listByRun(scope);
  await request(path, "POST");
  expect(owner.interactions.listPendingBySession(suspended)).toHaveLength(0);
  expect(owner.interactions.getByToolCall({ ...scope, tool_call_id: "approve-1" }).status).toBe("canceled");
  expect(() => RunLifecycle.resume(owner, suspended, approval())).toThrow("INTERACTION_NOT_RESUMABLE");
  expect(owner.runEvents.listByRun(scope)).toEqual(history);
});

it("ends a rejected approval without re-entering the executor", () => {
  suspend(begin());
  const rejection = RunLifecycle.resume(owner, owner.runs.get(scope), { ...approval(), response: false });
  expect(rejection.isCurrent()).toBe(false);
  expect(rejection.attempt).toMatchObject({ status: "canceled", version: 2 });
  expect(owner.interactions.getByToolCall({ ...scope, tool_call_id: "approve-1" }).status).toBe("canceled");
});

it("replays committed events in order even if the stream fails after commit", () => {
  const execution = begin();
  const events = execution.transition({ status: "completed" });
  const pipeline = new RunEventPipeline({
    execution,
    conversationMemoryObserver: { observe: () => {} },
    taskPlanProjector: { observe: () => [] },
    toolCallResultBridge: new ToolCallResultBridge(),
    sink: () => { throw new Error("disconnected"); }
  });
  expect(() => events.forEach(envelope => pipeline.deliverCommitted(envelope))).toThrow("disconnected");
  const replay = peer.runEvents.listByRun(scope);
  expect(replay.map(record => record.seq)).toEqual([1, 2, 3, 4]);
  expect(replay.map(record => JSON.parse(record.payload_json))).toEqual(
    [...execution.started, ...events].map(envelope => envelope.event)
  );
  expect(peer.runs.get(scope).status).toBe("completed");
  expect(execution.appendEvent({ type: EventType.RUN_ERROR, message: "late" })).toBeUndefined();
  expect(execution.transition({ status: "failed" })).toEqual([]);
  expect(() => begin()).toThrow("RUN_CLAIM_CONFLICT");
  expect(peer.runEvents.listByRun(scope)).toEqual(replay);
});

it("fences concurrent claims and makes timeouts terminal", () => {
  const execution = begin();
  expect(() => RunLifecycle.claim(peer, {
    id: "run-two", user_id: scope.user_id, session_id, user_input: "another question"
  })).toThrow("RUN_ALREADY_ACTIVE");
  execution.transition({ status: "failed", errorMessage: "RUN_TIMEOUT:1000" });
  expect(execution.transition({ status: "completed" })).toEqual([]);
  expect(peer.runs.get(scope)).toMatchObject({ status: "failed", error_message: "RUN_TIMEOUT:1000" });
  expect(peer.runEvents.listByRun(scope).at(-1)?.event_type).toBe(EventType.RUN_ERROR);
});

it("recovers legacy queued and running rows once, excluding suspended records", () => {
  for (const status of ["running", "queued", "suspended"] as const) {
    owner.runs.create({ user_id: scope.user_id, id: status, session_id, user_input: "legacy", status });
  }
  expect(reclaimOrphanedQueuedAndRunningRuns({ metadataStore: peer })).toBe(2);
  expect(reclaimOrphanedQueuedAndRunningRuns({ metadataStore: peer })).toBe(0);
  expect(owner.runs.get({ ...scope, run_id: "suspended" }).status).toBe("suspended");
});
