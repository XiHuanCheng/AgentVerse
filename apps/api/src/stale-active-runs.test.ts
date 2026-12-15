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

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "agentverse-runs-"));
  const options = { database_path: join(root, "metadata.sqlite") };
  owner = await createMetadataStore(options);
  peer = await createMetadataStore(options);
  scope = { user_id: (await createVerifiedTestIdentity(owner)).userId, run_id: "test-run" };
  await owner.sessions.create({ id: session_id, user_id: scope.user_id });
  runCancelRegistry = new RunCancelRegistry();
});

afterEach(async () => {
  await owner.close();
  await peer.close();
  rmSync(root, { recursive: true, force: true });
});

async function begin() {
  return await RunLifecycle.claim(owner, {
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
  await begin();
  const before = await owner.runs.get(scope);
  const events = await owner.runEvents.listByRun(scope);
  const activeRun = { activeRunId: scope.run_id, status: "running" };
  expect(await request("/api/v1/sessions")).toMatchObject({ sessions: [{ activeRun }] });
  expect(await request("/api/v1/sessions/" + session_id + "/conversation")).toMatchObject({ activeRun });
  expect(await owner.runs.get(scope)).toEqual(before);
  expect(await owner.runEvents.listByRun(scope)).toEqual(events);
});

it("cancels before registration, fencing off a delayed tool launch and terminal callback", async () => {
  const execution = await begin();
  expect(await request("/api/v1/runs/" + scope.run_id + "/cancel", "POST")).toMatchObject({ canceled: true });
  expect(await execution.isCurrent()).toBe(false);
  expect(await execution.heartbeat()).toBe(false);
  expect(await execution.transition({ status: "completed" })).toEqual([]);
  expect(await owner.runs.get(scope)).toMatchObject({ status: "canceled", version: 1 });
  expect((await owner.runEvents.listByRun(scope)).filter(record => record.event_type === EventType.RUN_FINISHED)).toHaveLength(1);
});

it("preserves another API's live lease, rejects expired writes and reclaims once", async () => {
  const execution = await begin();
  const local = new RunCancelRegistry();
  local.register({ userId: scope.user_id, runId: scope.run_id, sessionId: session_id, cancel: () => {} });
  const reclaim = async () => await reclaimOrphanedQueuedAndRunningRuns({ metadataStore: peer });
  expect(await reclaim()).toBe(0);
  expect(await execution.heartbeat()).toBe(true);
  await peer.db.exec("UPDATE runs SET lease_until_ms = 1");
  expect(await execution.heartbeat()).toBe(false);
  expect(await execution.transition({ status: "completed" })).toEqual([]);
  expect(await reclaim()).toBe(1);
  expect(await reclaim()).toBe(0);
  expect(await owner.runs.get(scope)).toMatchObject({ status: "canceled", error_message: "STALE_ACTIVE_RUN_RECLAIMED" });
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

async function suspend(execution: RunLifecycle) {
  const adapter = new InteractionRuntimeAdapter(owner, scope.user_id, session_id, scope.run_id);
  const interrupt = { type: "mastra_suspend", ...approval().interrupt };
  const event = { type: EventType.CUSTOM, name: "on_interrupt", value: JSON.stringify(interrupt) };
  return await execution.transition({
    status: "suspended",
    prepare: async () => [(await adapter.capture(event as BaseEvent))!.event, event as BaseEvent]
  });
}

it("rolls back state, interaction and events together if journal insertion fails", async () => {
  const execution = await begin();
  await owner.db.exec(`
    CREATE TRIGGER fail_delta BEFORE INSERT ON run_events
    WHEN NEW.event_type = 'STATE_DELTA'
    BEGIN SELECT RAISE(ABORT, 'injected journal failure'); END;
  `);
  await expect(async () => await suspend(execution)).rejects.toThrow("injected journal failure");
  expect(await peer.runs.get(scope)).toMatchObject({ status: "running", version: 0 });
  expect(await peer.interactions.listPendingBySession(execution.attempt)).toHaveLength(0);
  expect(await peer.runEvents.listByRun(scope)).toHaveLength(execution.started.length);
  expect(await execution.isCurrent()).toBe(true);
});

it("keeps approvals after restart, validates identity and consumes each request once", async () => {
  const first = await begin();
  await suspend(first);
  await owner.close();
  owner = await createMetadataStore({ database_path: join(root, "metadata.sqlite") });
  expect(await reclaimOrphanedQueuedAndRunningRuns({ metadataStore: owner })).toBe(0);
  const suspended = await owner.runs.get(scope);
  expect(suspended).toMatchObject({ status: "suspended", version: 1 });
  expect((await owner.runEvents.listByRun(scope)).some(record => record.event_type === EventType.RUN_FINISHED)).toBe(false);
  const forged = approval();
  forged.interrupt.toolCallId = "not-pending";
  await expect(async () => await RunLifecycle.resume(owner, suspended, forged)).rejects.toThrow("INTERACTION_NOT_FOUND");
  const modified = approval();
  modified.interrupt.args = { plan: "forged" };
  await expect(async () => await RunLifecycle.resume(owner, suspended, modified)).rejects.toThrow("INTERACTION_IDENTITY_MISMATCH");
  expect(await owner.runs.get(scope)).toEqual(suspended);
  const resumed = await RunLifecycle.resume(owner, suspended, approval());
  expect(resumed.attempt).toMatchObject({ status: "running", version: 2 });
  expect(resumed.attempt.lease_token).not.toBe(first.attempt.lease_token);
  expect(await peer.runs.compareAndSet({ expected: first.attempt, status: "completed" })).toBe(false);
  await expect(async () => await RunLifecycle.resume(peer, suspended, approval())).rejects.toThrow("INTERACTION_NOT_RESUMABLE");
  expect(await owner.interactions.listPendingBySession(first.attempt)).toHaveLength(0);
  expect(await resumed.transition({ status: "completed" })).toHaveLength(2);
  expect((await owner.runEvents.listByRun(scope)).filter(record => JSON.parse(record.payload_json).name === "interaction.resolved")).toHaveLength(1);
});

it("closes pending interactions atomically on cancellation and rejects a late approval", async () => {
  const execution = await begin();
  await suspend(execution);
  const suspended = await owner.runs.get(scope);
  const path = "/api/v1/runs/" + scope.run_id + "/cancel";
  await request(path, "POST");
  const history = await owner.runEvents.listByRun(scope);
  await request(path, "POST");
  expect(await owner.interactions.listPendingBySession(suspended)).toHaveLength(0);
  expect((await owner.interactions.getByToolCall({ ...scope, tool_call_id: "approve-1" })).status).toBe("canceled");
  await expect(async () => await RunLifecycle.resume(owner, suspended, approval())).rejects.toThrow("INTERACTION_NOT_RESUMABLE");
  expect(await owner.runEvents.listByRun(scope)).toEqual(history);
});

it("ends a rejected approval without re-entering the executor", async () => {
  await suspend(await begin());
  const rejection = await RunLifecycle.resume(owner, await owner.runs.get(scope), { ...approval(), response: false });
  expect(await rejection.isCurrent()).toBe(false);
  expect(rejection.attempt).toMatchObject({ status: "canceled", version: 2 });
  expect((await owner.interactions.getByToolCall({ ...scope, tool_call_id: "approve-1" })).status).toBe("canceled");
});

it("does not let another producer overtake a slow checkpoint projection", async () => {
  const execution = await begin();
  const delivered: BaseEvent[] = [];
  const pipeline = new RunEventPipeline({
    execution,
    checkpointProjector: { observe: async envelope => {
      if (envelope.seq === 3) await new Promise(resolve => setTimeout(resolve, 60));
    } },
    conversationMemoryObserver: { observe: () => {} },
    taskPlanProjector: { observe: () => [] },
    toolCallResultBridge: new ToolCallResultBridge(),
    sink: event => delivered.push(event)
  });
  const inputs = ["session.title", "sql_audit"].map(name => ({ type: EventType.CUSTOM, name, value: {} }));
  await Promise.all(inputs.map(event => pipeline.emit(event)));
  expect(delivered).toEqual(inputs);
  const replay = await peer.runEvents.listByRun(scope);
  expect(replay.slice(-2).map(row => JSON.parse(row.payload_json))).toEqual(inputs);
});

it("replays committed events in order even if the stream fails after commit", async () => {
  const execution = await begin();
  const events = await execution.transition({ status: "completed" });
  const pipeline = new RunEventPipeline({
    execution,
    conversationMemoryObserver: { observe: () => {} },
    taskPlanProjector: { observe: () => [] },
    toolCallResultBridge: new ToolCallResultBridge(),
    sink: () => { throw new Error("disconnected"); }
  });
  await expect(pipeline.deliverCommitted(events[0]!)).rejects.toThrow("disconnected");
  const replay = await peer.runEvents.listByRun(scope);
  expect(replay.map(record => record.seq)).toEqual([1, 2, 3, 4]);
  expect(replay.map(record => JSON.parse(record.payload_json))).toEqual(
    [...execution.started, ...events].map(envelope => envelope.event)
  );
  expect((await peer.runs.get(scope)).status).toBe("completed");
  expect(await execution.appendEvent({ type: EventType.RUN_ERROR, message: "late" })).toBeUndefined();
  expect(await execution.transition({ status: "failed" })).toEqual([]);
  await expect(async () => await begin()).rejects.toThrow("RUN_CLAIM_CONFLICT");
  expect(await peer.runEvents.listByRun(scope)).toEqual(replay);
});

it("fences concurrent claims and makes timeouts terminal", async () => {
  const execution = await begin();
  await expect(async () => await RunLifecycle.claim(peer, {
    id: "run-two", user_id: scope.user_id, session_id, user_input: "another question"
  })).rejects.toThrow("RUN_ALREADY_ACTIVE");
  await execution.transition({ status: "failed", errorMessage: "RUN_TIMEOUT:1000" });
  expect(await execution.transition({ status: "completed" })).toEqual([]);
  expect(await peer.runs.get(scope)).toMatchObject({ status: "failed", error_message: "RUN_TIMEOUT:1000" });
  expect((await peer.runEvents.listByRun(scope)).at(-1)?.event_type).toBe(EventType.RUN_ERROR);
});

it("recovers legacy queued and running rows once, excluding suspended records", async () => {
  for (const status of ["running", "queued", "suspended"] as const) {
    await owner.runs.create({ user_id: scope.user_id, id: status, session_id, user_input: "legacy", status });
  }
  expect(await reclaimOrphanedQueuedAndRunningRuns({ metadataStore: peer })).toBe(2);
  expect(await reclaimOrphanedQueuedAndRunningRuns({ metadataStore: peer })).toBe(0);
  expect((await owner.runs.get({ ...scope, run_id: "suspended" })).status).toBe("suspended");
});
