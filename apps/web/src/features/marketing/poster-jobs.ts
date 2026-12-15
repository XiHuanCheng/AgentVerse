import type { MarketingJob } from "@datafoundry/contracts";
import { requestEnvelope } from "../../lib/config-api/client";
import { createClientId } from "../../workbench/workspace-state";
import type { Draft } from "./types";

export type PosterJob = MarketingJob<Draft>;
export type PosterList = { enabled: boolean; jobs: PosterJob[] };
export type PosterRequest = { idempotencyKey: string; draft: Draft };

const jobs = "/api/v1/marketing/jobs";
const endpoint = (id: string) => jobs + "/" + encodeURIComponent(id);

export const posterApi = {
  list: (signal: AbortSignal) => requestEnvelope<PosterList>(jobs, { cache: "no-store", signal }),
  get: (id: string, signal: AbortSignal) =>
    requestEnvelope<PosterJob>(endpoint(id), { cache: "no-store", signal }),
  submit: (request: PosterRequest, signal: AbortSignal) =>
    requestEnvelope<PosterJob>(jobs, { method: "POST", signal, body: JSON.stringify(request) }),
  action: (job: PosterJob, action: "cancel" | "retry" | "review", signal: AbortSignal) =>
    requestEnvelope<PosterJob>(endpoint(job.jobId) + "/" + action, {
      method: "POST", signal,
      body: JSON.stringify(action === "review" ? { artifactId: job.artifactId } : {}),
    }),
};

export function posterImage(job: PosterJob) {
  const url = endpoint(job.jobId) + "/artifact";
  return job.status === "completed" && job.artifactId && job.artifactUrl === url ? url : undefined;
}

export function posterPending(job: PosterJob) {
  return job.status === "queued" || job.status === "running";
}

// Only the unacknowledged request lives in the tab. Reusing its key makes a
// network retry safe even when the first response was lost during a reload.
export function prepareRequest(draft: Draft, previous?: PosterRequest): PosterRequest {
  if (previous && JSON.stringify(previous.draft) === JSON.stringify(draft)) return previous;
  return { draft, idempotencyKey: createClientId("poster") };
}

export function readIntent(key: string): PosterRequest | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as PosterRequest | null;
    const draft = value?.draft;
    if (draft?.kind === "image" && typeof draft.productId === "string" &&
        typeof draft.copyText === "string" && typeof value?.idempotencyKey === "string") return value;
  } catch { /* Storage may be unavailable in private windows. */ }
}

export function saveIntent(key: string, value?: PosterRequest) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch { /* The current in-memory request still retains its key. */ }
}
