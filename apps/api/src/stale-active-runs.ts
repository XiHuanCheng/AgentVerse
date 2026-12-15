import type { MetadataStore, RunRecord } from "@datafoundry/metadata";
import { RunLifecycle } from "./run-lifecycle.js";

/** Reads cannot infer ownership from a process-local map or mutate run history. */
export async function resolveLiveSessionActiveRun(input: {
  metadataStore: MetadataStore;
  sessionId: string;
  userId: string;
}): Promise<RunRecord | null> {
  return await input.metadataStore.runs.findActiveBySession({
    user_id: input.userId, session_id: input.sessionId
  }) ?? null;
}

/** Legacy unleased rows and expired owners only. Suspended approvals have no deadline. */
export async function reclaimOrphanedQueuedAndRunningRuns({ metadataStore }: { metadataStore: MetadataStore }): Promise<number> {
  let reclaimed = 0;
  for (const run of await metadataStore.runs.expired(Date.now())) {
    if ((await RunLifecycle.cancel(metadataStore, run, "STALE_ACTIVE_RUN_RECLAIMED", true)).length) reclaimed++;
  }
  return reclaimed;
}
