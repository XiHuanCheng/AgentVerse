import { EventType, type BaseEvent } from "@ag-ui/client";
import { createCustomEvent } from "@datafoundry/agent-runtime";
import type { RunEventEnvelope } from "@datafoundry/contracts";
import { RunEventWriter, type CreateRunInput, type MetadataStore, type RunRecord } from "@datafoundry/metadata";
import { randomUUID } from "node:crypto";
import { InteractionRuntimeAdapter, type InteractionResume } from "./interaction-runtime-adapter.js";

export const RUN_LEASE_MS = 30_000;
export const HEARTBEAT_MS = 2_000;
const newLease = () => ({ token: randomUUID(), untilMs: Date.now() + RUN_LEASE_MS });

export type RunStatus = RunRecord["status"];
export const createRunStatusDelta = (
  status: RunStatus,
  options: { errorMessage?: string | undefined; runId?: string | undefined } = {}
): BaseEvent => ({
  type: EventType.STATE_DELTA,
  ...(options.runId ? { runId: options.runId } : {}),
  delta: [
    { op: "add", path: "/runStatus", value: status },
    ...(options.errorMessage ? [{ op: "add", path: "/errorMessage", value: options.errorMessage }] : [])
  ],
  timestamp: Date.now()
} as BaseEvent);

type Transition = {
  status: "suspended" | "failed" | "canceled" | "completed";
  errorMessage?: string | undefined;
  terminalEvent?: BaseEvent;
  /** Executed only after the state CAS succeeds, within the same transaction. */
  prepare?: () => BaseEvent[];
};

function append(store: MetadataStore, run: RunRecord, events: BaseEvent[]): RunEventEnvelope[] {
  const writer = new RunEventWriter(store.runEvents);
  return events.map(event => writer.write({
    user_id: run.user_id, run_id: run.id, session_id: run.session_id, event
  }));
}

function startEvent(run: RunRecord): BaseEvent {
  return { type: EventType.RUN_STARTED, threadId: run.session_id, runId: run.id, timestamp: Date.now() };
}

function endEvent(run: RunRecord, status: Transition["status"], error?: string): BaseEvent {
  const scope = { threadId: run.session_id, runId: run.id, timestamp: Date.now() };
  if (status === "failed") return { ...scope, type: EventType.RUN_ERROR, message: error ?? "RUN_FAILED" };
  return { ...scope, type: EventType.RUN_FINISHED, ...(status === "canceled" ? { status: "cancelled" } : {}) };
}

/**
 * A lease belongs to one attempt, not a process. Never refresh this snapshot for a stale callback.
 * New -> running and suspended -> running acquire a fresh lease and journal START + state.
 * Running -> suspended journals the interaction, without the transport-only FINISHED.
 * Running -> completed/failed and active -> canceled journal a single terminal event.
 * Any lost CAS emits nothing. A failed append rolls back the interaction and state together.
 */
export class RunLifecycle {
  private constructor(
    private readonly store: MetadataStore,
    readonly attempt: RunRecord,
    readonly started: RunEventEnvelope[]
  ) {}

  static claim(store: MetadataStore, input: Omit<CreateRunInput, "lease" | "status">): RunLifecycle {
    return store.runs.transaction(() => {
      // This check must share the write lock with INSERT, even for different run IDs.
      const active = store.runs.findActiveBySession({ user_id: input.user_id, session_id: input.session_id });
      if (active) throw new Error(`RUN_ALREADY_ACTIVE:${active.id}`);
      const { run, created } = store.runs.claim({ ...input, status: "running", lease: newLease() });
      if (!created) throw new Error(`RUN_CLAIM_CONFLICT:${input.id}`);
      return new RunLifecycle(store, run, append(store, run, [
        startEvent(run), createRunStatusDelta("running", { runId: run.id })
      ]));
    });
  }

  static resume(store: MetadataStore, suspended: RunRecord, resume: InteractionResume): RunLifecycle {
    return store.runs.transaction(() => {
      const cancel = resume.response === false;
      if (suspended.status !== "suspended" || !store.runs.compareAndSet({
        expected: suspended, status: cancel ? "canceled" : "running",
        ...(!cancel ? { lease: newLease() } : {})
      })) throw new Error(`INTERACTION_NOT_RESUMABLE:${resume.interrupt.toolCallId}`);
      const run = store.runs.get({ user_id: suspended.user_id, run_id: suspended.id });
      const adapter = new InteractionRuntimeAdapter(store, run.user_id, run.session_id, run.id);
      const resolution = adapter.consume(resume);
      return new RunLifecycle(store, run, append(store, run, [
        startEvent(run), resolution, createRunStatusDelta(run.status, { runId: run.id }),
        ...(cancel ? [endEvent(run, "canceled")] : [])
      ]));
    });
  }

  static cancel(store: MetadataStore, expected: RunRecord, reason: string, reclaim = false): RunEventEnvelope[] {
    return new RunLifecycle(store, expected, []).commit({
      status: "canceled", errorMessage: reason
    }, reclaim ? "reclaim" : "cancel");
  }

  heartbeat(): boolean {
    const nowMs = Date.now();
    return this.store.runs.renew(this.attempt, nowMs, nowMs + RUN_LEASE_MS);
  }

  isCurrent(): boolean {
    return this.store.runs.owns(this.attempt, Date.now());
  }

  /** Prevent a late stream write from following a cross-instance cancellation. */
  appendEvent(event: BaseEvent): RunEventEnvelope | undefined {
    return this.store.runs.transaction(() =>
      this.isCurrent() ? append(this.store, this.attempt, [event])[0] : undefined
    );
  }

  /** A different API may have committed cancellation before this process heard about it. */
  cancellationEvents(): RunEventEnvelope[] {
    const scope = { user_id: this.attempt.user_id, run_id: this.attempt.id };
    if (this.store.runs.find(scope)?.status !== "canceled") return [];
    return new RunEventWriter(this.store.runEvents).replay(scope).slice(-2);
  }

  transition(input: Transition): RunEventEnvelope[] {
    return this.commit(input, "owner");
  }

  private commit(input: Transition, mode: "owner" | "cancel" | "reclaim"): RunEventEnvelope[] {
    const run = this.attempt;
    return this.store.runs.transaction(() => {
      if (!this.store.runs.compareAndSet({
        expected: run, status: input.status, mode, error_message: input.errorMessage
      })) return [];
      const events = input.prepare?.() ?? [];
      if (input.status === "canceled" || input.status === "failed") {
        for (const item of this.store.interactions.listPendingBySession(run)) {
          if (item.run_id !== run.id) continue;
          this.store.interactions.cancel({
            user_id: run.user_id, run_id: run.id, tool_call_id: item.tool_call_id,
            resume_fingerprint: `closed:${run.version}`
          });
          events.push(createCustomEvent("interaction.resolved", {
            interaction_id: item.id, run_id: run.id, status: "canceled",
            tool_call_id: item.tool_call_id, tool_name: item.tool_name
          }));
        }
      }
      events.push(createRunStatusDelta(input.status, { errorMessage: input.errorMessage, runId: run.id }));
      if (input.status !== "suspended") {
        events.push(input.terminalEvent ?? endEvent(run, input.status, input.errorMessage));
      }
      return append(this.store, run, events);
    });
  }
}
