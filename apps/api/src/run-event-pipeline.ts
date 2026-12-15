import { EventType, type BaseEvent } from "@ag-ui/client";
import type { RunEventEnvelope } from "@datafoundry/contracts";
import type { RunLifecycle } from "./run-lifecycle.js";

import type { ConversationMemoryEventObserver } from "./conversation-memory.js";
import type { RunCheckpointProjector } from "./run-checkpoint-projector.js";
import type { TaskPlanProjector } from "./task-plan-projector.js";
import type { TraceSectionCoordinator } from "./trace-section-coordinator.js";
import type { ToolCallResultBridge } from "./tool-call-result-bridge.js";

type RunEventPipelineInput = {
  checkpointProjector?: Pick<RunCheckpointProjector, "observe">;
  conversationMemoryObserver: Pick<ConversationMemoryEventObserver, "observe">;
  execution: RunLifecycle;
  taskPlanProjector: Pick<TaskPlanProjector, "observe">;
  traceSectionCoordinator?: TraceSectionCoordinator;
  toolCallResultBridge: ToolCallResultBridge;
  sink(event: BaseEvent): void;
};

/** Persist, project, and deliver AG-UI run events in one ordered pipeline. */
export class RunEventPipeline {
  private readonly input: RunEventPipelineInput;
  private pending = Promise.resolve();
  /** toolCallIds that already delivered a TOOL_CALL_RESULT — later duplicates are dropped. */
  private readonly deliveredToolResults = new Set<string>();

  constructor(input: RunEventPipelineInput) {
    this.input = input;
  }

  // Tools, generated titles and the model stream can publish concurrently.
  // Keep the journal, projections and transport in the same order per run.
  private enqueue(operation: () => Promise<void>): Promise<void> {
    const task = this.pending.then(operation);
    this.pending = task.catch(() => {});
    return task;
  }

  emit(event: BaseEvent): Promise<void> {
    return this.enqueue(() => this.emitObserved(event, true));
  }

  private async emitObserved(event: BaseEvent, allowProjection: boolean): Promise<void> {
    await this.deliver(event);
    for (const payload of this.input.toolCallResultBridge.observe(event)) await this.deliver(payload);

    if (allowProjection) {
      for (const projected of this.input.taskPlanProjector.observe(event)) {
        await this.emitObserved(projected, false);
      }
    }
  }

  private async deliver(event: BaseEvent): Promise<void> {
    if (event.type === EventType.TOOL_CALL_RESULT) {
      const toolCallId = typeof event.toolCallId === "string" ? event.toolCallId : undefined;
      if (toolCallId) {
        if (this.deliveredToolResults.has(toolCallId)) {
          return;
        }
        this.deliveredToolResults.add(toolCallId);
      }
    }
    const envelope = await this.input.execution.appendEvent(event);
    if (envelope) {
      await this.projectAndSend(envelope);
    } else if (event.type === EventType.CUSTOM && "value" in event && event.value &&
      typeof event.value === "object" && "eventId" in event.value) {
      // An uncommitted protocol event must stay pending for recovery.
      throw new Error("RUN_LEASE_LOST");
    }
  }

  flushPendingResults(): Promise<void> {
    return this.enqueue(async () => {
      for (const payload of this.input.toolCallResultBridge.flushPendingResults()) await this.deliver(payload);
    });
  }

  /** Lifecycle events were journaled with the status change. Never append them again. */
  deliverCommitted(envelope: RunEventEnvelope): Promise<void> {
    return this.enqueue(() => this.projectAndSend(envelope));
  }

  private async projectAndSend(envelope: RunEventEnvelope): Promise<void> {
    const { event } = envelope;
    await this.input.checkpointProjector?.observe(envelope);
    // A canceled run must not launch another model request for a trace summary.
    if (event.type !== EventType.RUN_FINISHED || event.status !== "cancelled") {
      await this.input.traceSectionCoordinator?.observe(envelope);
    }
    this.input.conversationMemoryObserver.observe(event);
    this.input.sink(event);
  }
}
