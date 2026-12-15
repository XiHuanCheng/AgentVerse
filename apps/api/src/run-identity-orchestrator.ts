import type { BaseEvent, RunAgentInput } from "@ag-ui/client";
import { type MetadataStore, type RunEventWriter } from "@datafoundry/metadata";

import type { ContextPackage } from "@datafoundry/agent-runtime";
import { resolveSuspendedContext } from "./run-checkpoint-resume.js";
import type { InteractionResume } from "./interaction-runtime-adapter.js";
import {
  createRunRequestFingerprint,
  resolveExistingRun,
  validateParentRun
} from "./run-identity.js";
import type { EffectiveRunConfig } from "./run-input.js";
import { RunLifecycle } from "./run-lifecycle.js";

export type RunIdentityResolution =
  | {
      kind: "replay";
      events: BaseEvent[];
    }
  | {
      kind: "active";
      execution: RunLifecycle;
      suspendedContext?: ContextPackage;
      isResume: boolean;
      selectedDatasourceId?: string;
    };

type ResolveRunIdentityInput = {
  effectiveRunConfig: EffectiveRunConfig;
  interactionResume?: InteractionResume | undefined;
  metadataStore: MetadataStore;
  modelName: string;
  runEventWriter: RunEventWriter;
  runInput: RunAgentInput;
  userId: string;
  userInput: string;
};

/** Resolve run/session identity, replay idempotent runs, and claim or resume active work. */
export const resolveRunIdentity = async (input: ResolveRunIdentityInput): Promise<RunIdentityResolution> => {
  const sessionId = input.runInput.threadId;
  const runId = input.runInput.runId;
  const resume = input.interactionResume;
  const requestFingerprint = createRunRequestFingerprint(input.runInput, input.effectiveRunConfig);
  const existingRun = await input.metadataStore.runs.find({
    user_id: input.userId,
    run_id: runId
  });
  const selectedDatasourceId = resume && existingRun?.datasource_id
    ? existingRun.datasource_id
    : input.effectiveRunConfig.activeDatasourceId;
  const isResume = resume !== undefined && existingRun?.status === "suspended";

  if (resume && !existingRun) throw new Error(`INTERACTION_NOT_RESUMABLE:${runId}`);
  if (existingRun && !isResume) {
    if (resume) {
      const interaction = await input.metadataStore.interactions.getByToolCall({
        user_id: input.userId,
        run_id: runId,
        tool_call_id: resume.interrupt.toolCallId
      });
      if (interaction.status !== "resolved" || interaction.resume_fingerprint !== resume.fingerprint) {
        throw new Error(`INTERACTION_NOT_RESUMABLE:${resume.interrupt.toolCallId}`);
      }
    }
    return {
      kind: "replay",
      events: await resolveExistingRun({
        existingRun,
        requestFingerprint: resume ? existingRun.request_fingerprint ?? "" : requestFingerprint,
        runEventWriter: input.runEventWriter,
        sessionId
      })
    };
  }

  let execution: RunLifecycle;
  let suspendedContext: ContextPackage | undefined;
  if (isResume && resume && existingRun) {
    if (existingRun.session_id !== sessionId) throw new Error(`RUN_SESSION_MISMATCH:${runId}`);
    if (resume.response !== false) {
      suspendedContext = await resolveSuspendedContext(input.metadataStore, input.userId, runId, sessionId);
    }
    execution = await RunLifecycle.resume(input.metadataStore, existingRun, resume);
    if (execution.attempt.status === "canceled") {
      return { kind: "replay", events: execution.started.map(envelope => envelope.event) };
    }
  } else {
    await validateParentRun({
      metadataStore: input.metadataStore,
      parentRunId: input.runInput.parentRunId,
      sessionId,
      userId: input.userId
    });
    if (selectedDatasourceId) {
      await input.metadataStore.dataSources.get({
        user_id: input.userId,
        datasource_id: selectedDatasourceId
      });
    }
    await input.metadataStore.sessions.create({
      user_id: input.userId,
      id: sessionId,
      session_kind: input.effectiveRunConfig.sessionKind ?? "datalab",
      ...(selectedDatasourceId ? { selected_datasource_id: selectedDatasourceId } : {})
    });
    execution = await RunLifecycle.claim(input.metadataStore, {
      user_id: input.userId,
      id: runId,
      session_id: sessionId,
      ...(input.runInput.parentRunId ? { parent_run_id: input.runInput.parentRunId } : {}),
      request_fingerprint: requestFingerprint,
      user_input: input.userInput,
      model_name: input.modelName,
      ...(selectedDatasourceId ? { datasource_id: selectedDatasourceId } : {})
    });
  }

  return {
    kind: "active",
    execution,
    ...(suspendedContext ? { suspendedContext } : {}),
    isResume,
    ...(selectedDatasourceId ? { selectedDatasourceId } : {})
  };
};
