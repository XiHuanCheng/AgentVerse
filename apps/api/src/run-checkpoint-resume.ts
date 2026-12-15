import type { RunAgentInput } from "@ag-ui/client";
import type { ContextPackage } from "@datafoundry/agent-runtime";
import type { CheckpointRecord, MetadataStore } from "@datafoundry/metadata";

import { resolveSessionLineage } from "./session-branching.js";

export type CheckpointResumeSeed = {
  checkpoint: CheckpointRecord;
  contextPackage: ContextPackage;
};

export async function resolveCheckpointResumeSeed(input: {
  metadataStore: MetadataStore;
  runInput: RunAgentInput;
  sessionId: string;
  userId: string;
}): Promise<CheckpointResumeSeed | undefined> {
  const checkpointId =
    checkpointIdFromRunInput(input.runInput) ??
    await checkpointIdFromEmptyBranchSession(input.metadataStore, input.userId, input.sessionId);
  if (!checkpointId) {
    return undefined;
  }

  const checkpoint = await input.metadataStore.checkpoints.get({
    user_id: input.userId,
    checkpoint_id: checkpointId
  });
  await assertCheckpointVisible({
    checkpoint,
    metadataStore: input.metadataStore,
    sessionId: input.sessionId,
    userId: input.userId
  });
  const snapshot = await input.metadataStore.contextPackageSnapshots.get({
    user_id: input.userId,
    id: checkpoint.context_package_id
  });
  return {
    checkpoint,
    contextPackage: parseContextPackage(snapshot.payload_json, snapshot.id)
  };
}

/** A resumed attempt continues the same package lineage. It cannot select a branch checkpoint. */
export async function resolveSuspendedContext(store: MetadataStore, userId: string, runId: string, sessionId: string): Promise<ContextPackage> {
  const scope = { user_id: userId, run_id: runId };
  const protocol = await store.protocolStates.latestByRun(scope);
  const snapshot = await store.contextPackageSnapshots.latestByRun(scope);
  if (!protocol || !snapshot || snapshot.session_id !== sessionId ||
      snapshot.package_id !== protocol.context_package_id || snapshot.revision < protocol.context_package_revision) {
    throw new Error(`MISSING_SUSPENDED_CONTEXT:${runId}`);
  }
  const context = parseContextPackage(snapshot.payload_json, snapshot.id);
  if (context.resourceId !== userId || context.sessionId !== sessionId || context.runId !== runId ||
      context.packageId !== snapshot.package_id || context.revision !== snapshot.revision) {
    throw new Error(`INVALID_SUSPENDED_CONTEXT:${runId}`);
  }
  return context;
}

function checkpointIdFromRunInput(runInput: RunAgentInput): string | undefined {
  const forwardedProps = recordValue(runInput.forwardedProps);
  const state = recordValue(runInput.state);
  return stringValue(forwardedProps?.checkpointId) ??
    stringValue(forwardedProps?.checkpoint_id) ??
    stringValue(state?.checkpointId) ??
    stringValue(state?.checkpoint_id);
}

async function checkpointIdFromEmptyBranchSession(
  metadataStore: MetadataStore,
  userId: string,
  sessionId: string
): Promise<string | undefined> {
  const branch = await metadataStore.sessionBranches.findByChild({
    user_id: userId,
    child_session_id: sessionId
  });
  if (!branch?.fork_checkpoint_id) {
    return undefined;
  }
  const childMessages = await metadataStore.conversationMessages.listBySessionRange({
    user_id: userId,
    session_id: sessionId
  });
  return childMessages.length === 0 ? branch.fork_checkpoint_id : undefined;
}

async function assertCheckpointVisible(input: {
  checkpoint: CheckpointRecord;
  metadataStore: MetadataStore;
  sessionId: string;
  userId: string;
}): Promise<void> {
  const lineage = await resolveSessionLineage({
    metadataStore: input.metadataStore,
    sessionId: input.sessionId,
    userId: input.userId
  });
  const visibleSessionIds = new Set(lineage.segments.map((segment) => segment.sessionId));
  if (!visibleSessionIds.has(input.checkpoint.session_id)) {
    throw new Error(`CHECKPOINT_NOT_VISIBLE:${input.checkpoint.id}`);
  }
}

function parseContextPackage(payloadJson: string, snapshotId: string): ContextPackage {
  const parsed = parseJson(payloadJson);
  if (!isContextPackage(parsed)) {
    throw new Error(`INVALID_CONTEXT_PACKAGE_SNAPSHOT:${snapshotId}`);
  }
  return parsed;
}

function isContextPackage(value: unknown): value is ContextPackage {
  const record = recordValue(value);
  return record?.version === 2 &&
    typeof record.packageId === "string" &&
    typeof record.revision === "number" &&
    Array.isArray(record.items) &&
    Array.isArray(record.groups);
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

function recordValue(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}
