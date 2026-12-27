import { AbstractAgent, EventType, type BaseEvent, type RunAgentInput } from "@ag-ui/client";
import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNodeHttpEndpoint
} from "@copilotkit/runtime";
import {
  CONVERSATION_WORKING_MEMORY_CONFIG,
  createModelAnalysisContractGrounder,
  createTaskStateRuntime,
  createCustomEvent,
  parseAgentMemoryMode,
  resolveSkillCacheDir,
  type AgentMemoryMode,
  type TaskStateRuntime
} from "@datafoundry/agent-runtime";
import { LocalArtifactService, SessionOutputService } from "@datafoundry/artifacts";
import { type MeResponse, createEnvConfig, createErrorResult, createSuccessResult } from "@datafoundry/contracts";
import { LocalDataGateway } from "@datafoundry/data-gateway";
import { LocalFileAssetService } from "@datafoundry/files";
import { LocalKnowledgeService } from "@datafoundry/knowledge";
import {
  RunEventWriter,
  createMetadataStore,
  createPostgresMetadataStore,
  type UserRecord,
  type MetadataStore
} from "@datafoundry/metadata";
import {
  buildSkillResourcePayload,
  configResourceToSkillRecord,
  materializeSkillPackages,
  parseSkillPackage
} from "@datafoundry/skills";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Observable } from "rxjs";

import { handleConfigApiRequest } from "./config-api.js";
import { getPlatformOpsIndex } from "./platform-ops.js";
import { createAsyncMemoByKey, createStartupTimer } from "./async-memo.js";
import {
  builtinDtcGrowthFilterValueAliases,
  DTC_GROWTH_DATASOURCE_ID,
  ensureBuiltinDtcGrowthDatasource,
  ensureBuiltinTikTokShopDatasource
} from "./builtin-dtc-growth-datasource.js";
import { reclaimOrphanedQueuedAndRunningRuns } from "./stale-active-runs.js";
import { loadPasswordAuthConfig } from "./auth/config.js";
import { AuthService, type AuthIdentity } from "./auth/service.js";
import { ensureServerDefaultModelProfile } from "./model-profile-connection-status.js";
import { loadServerModelEnv, type ServerModelEnv } from "./server-model-env.js";
import {
  handleAuthApiRequest,
  isUnsafeMethod,
  resolvePasswordSessionIdentity,
  sendAuthError
} from "./auth/routes.js";
import { createMetadataContextPackageRecorder } from "./context-package-recorder.js";
import { MetadataProtocolStateStore } from "./protocol-state-store.js";
import { buildHelperContext } from "@datafoundry/agent-runtime";
import { replayPendingProtocolEvents } from "./protocol-event-recovery.js";
import {
  commitSessionIntentFromProtocolStartWithinTransaction,
  resolveSessionIntentForRun
} from "./session-intent.js";
import { assistantMessageIdFromEvent, completeProtocolRun } from "./protocol-run-completion.js";
import { persistCurrentUserMessage } from "./conversation-memory.js";
import { resolveEvidenceReferenceContext } from "./evidence-reference-context.js";
import { createRunAgentAssembly, createRunAgentContext } from "./run-agent-assembly.js";
import { MODEL_SERVICE_UNAVAILABLE, publicRunErrorEvent, reportRunError } from "./run-error-response.js";
import { RunCheckpointProjector } from "./run-checkpoint-projector.js";
import { TraceSectionCoordinator } from "./trace-section-coordinator.js";
import { trace } from "@opentelemetry/api";
import { resolveCheckpointResumeSeed } from "./run-checkpoint-resume.js";
import { resolveRunConfig } from "./run-config-resolver.js";
import { resolveRunIdentity } from "./run-identity-orchestrator.js";
import { createRunMemoryAssembly } from "./run-memory-assembly.js";
import { extractLastUserText, newRunSessionKind } from "./run-input.js";
import {
  buildHitlSuspendBridgeEvents,
  extractInteractionResume,
  InteractionRuntimeAdapter
} from "./interaction-runtime-adapter.js";
import { RunCancelRegistry } from "./run-cancel-registry.js";
import { HEARTBEAT_MS, RUN_LEASE_MS, RunLifecycle } from "./run-lifecycle.js";
import { closeMarketingStore, handleWorkerRequest } from "./modules/marketing/index.js";
import { RunEventPipeline } from "./run-event-pipeline.js";
import { RunFinalizer, createRunStatusDelta } from "./run-finalizer.js";
import { startSessionTitleTask } from "./session-title.js";
import { TaskPlanProjector } from "./task-plan-projector.js";
import { ToolCallResultBridge } from "./tool-call-result-bridge.js";

const COPILOTKIT_PATH = "/api/copilotkit";
const DEFAULT_WORKSPACE_ID = "default";
const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const BUILTIN_SKILL_ROOT = join(SERVER_DIR, "../../../packages/skills/builtin");
const skillCacheSignatures = new Map<string, string>();
const legacyDemoRemovedUsers = new Set<string>();
/** Set true only after createServer finishes required init (Mastra + builtins). */
let serverReady = false;
let startupTimings: Record<string, number> = {};
let startupTotalMs = 0;

const emitEarlyRunFailure = (
  subscriber: { complete(): void; next(event: BaseEvent): void },
  runId: string,
  message: string
): void => {
  const timestamp = Date.now();
  subscriber.next({ type: EventType.RUN_STARTED, runId, timestamp });
  subscriber.next(createRunStatusDelta("failed", { errorMessage: message, runId }));
  subscriber.next({ type: EventType.RUN_ERROR, message, timestamp });
  subscriber.complete();
};

const persistEarlyFailedUserMessage = async (input: {
  errorMessage: string;
  isResume: boolean;
  metadataStore: MetadataStore;
  runId: string;
  runInput: RunAgentInput;
  sessionId: string;
  userId: string;
  userInput: string;
}): Promise<void> => {
  if (input.isResume || !input.userInput.trim() ||
      await input.metadataStore.runs.find({ user_id: input.userId, run_id: input.runId })) {
    return;
  }
  try {
    await input.metadataStore.sessions.create({
      user_id: input.userId,
      id: input.sessionId,
      session_kind: newRunSessionKind(input.runInput)
    });
    // Only a successful new claim owns this failure. A repeated run ID must
    // never modify an existing attempt, even when config resolution fails.
    const execution = await RunLifecycle.claim(input.metadataStore, {
      user_id: input.userId,
      id: input.runId,
      session_id: input.sessionId,
      user_input: input.userInput,
      model_name: "unresolved"
    });
    await execution.transition({ status: "failed", errorMessage: input.errorMessage });
    const record = await persistCurrentUserMessage({
      currentUserText: input.userInput,
      repository: input.metadataStore.conversationMessages,
      runId: input.runId,
      runInput: input.runInput,
      sessionId: input.sessionId,
      userId: input.userId
    });
    await input.metadataStore.sessions.touchLastMessage({
      user_id: input.userId,
      session_id: input.sessionId,
      last_message_at: record.created_at
    });
  } catch (error) {
    // Keep the transport error visible even if best-effort history persistence fails.
    console.warn("[AgentVerse] failed to persist early failed user message", error);
  }
};

export type CreateServerOptions = {
  conversationMemoryMode?: AgentMemoryMode | undefined;
  memoryExtractionTimeoutMs?: number | undefined;
  metadataStore?: MetadataStore;
  taskStateRuntime?: TaskStateRuntime;
};

export const createServer = async (options: CreateServerOptions = {}): Promise<Server> => {
  const timer = createStartupTimer();
  serverReady = false;

  const serverModelEnv = loadServerModelEnv();
  const envConfig = createEnvConfig(process.env);
  const authConfig = loadPasswordAuthConfig(process.env);
  const conversationMemoryMode =
    options.conversationMemoryMode
    ?? parseAgentMemoryMode(process.env.MASTRA_CONVERSATION_MEMORY_MODE, "working-memory-readonly");
  const metadataStore = await timer.measure("metadata_store", async () => {
    if (options.metadataStore) return options.metadataStore;
    if (process.env.AV_POSTGRES_URL) {
      return createPostgresMetadataStore(
        process.env.AV_POSTGRES_URL, envConfig.storage.secret_master_key, process.env.AV_PG_SCHEMA
      );
    }
    return await createMetadataStore({
      database_path: process.env.METADATA_DB_PATH ?? join(envConfig.storage.root_dir, "metadata", "workbench.sqlite"),
      ...(envConfig.storage.secret_master_key ? { secret_master_key: envConfig.storage.secret_master_key } : {})
    });
  });
  const fileAssetService = new LocalFileAssetService(metadataStore, {
    storageRoot: process.env.FILE_ASSET_STORAGE_ROOT ?? join(envConfig.storage.root_dir, "files")
  });
  const ensureBuiltinConfigResourcesOnce = createAsyncMemoByKey(
    (userId: string, workspaceId: string) =>
      ensureBuiltinConfigResources(fileAssetService, metadataStore, userId, workspaceId, serverModelEnv),
    (userId, workspaceId) => `${userId}:${workspaceId}`,
  );
  const dataGateway = new LocalDataGateway(metadataStore, {
    defaultLimit: envConfig.sql.default_limit,
    maxLimit: envConfig.sql.max_limit,
    timeoutMs: envConfig.sql.timeout_ms,
    workspaceId: DEFAULT_WORKSPACE_ID
  }, fileAssetService);
  const artifactService = new LocalArtifactService(metadataStore, fileAssetService);
  const sessionOutputService = new SessionOutputService(metadataStore, fileAssetService);
  const knowledgeService = new LocalKnowledgeService(metadataStore, {
    embedding: {
      provider: envConfig.embedding.provider,
      model: envConfig.embedding.model,
      base_url: envConfig.embedding.base_url,
      ...(envConfig.embedding.api_key ? { api_key: envConfig.embedding.api_key } : {})
    }
  });
  await knowledgeService.initializeSchema();
  const ownsTaskStateRuntime = options.taskStateRuntime === undefined;
  // Mastra init and builtin skill materialization are independent — overlap them.
  const taskStateRuntimePromise =
    options.taskStateRuntime
    ?? createTaskStateRuntime(
      process.env.MASTRA_STORAGE_PATH ?? join(envConfig.storage.root_dir, "mastra", "agent-state.sqlite"),
      { conversationMemoryMode }
    );
  const runCancelRegistry = new RunCancelRegistry();
  const authService = new AuthService(metadataStore, authConfig);

  const taskStateRuntime = await timer.measure("mastra_runtime", () => taskStateRuntimePromise);

  // An empty local registry says nothing about workers in other API instances.
  const reclaim = async () => await reclaimOrphanedQueuedAndRunningRuns({ metadataStore });
  const reclaimedActiveRuns = await timer.measure("stale_active_run_reclaim", reclaim);
  if (reclaimedActiveRuns > 0) {
    console.log(`[startup] stale active run reclaim: canceled=${reclaimedActiveRuns}`);
  }

  startupTimings = timer.timings();
  startupTotalMs = timer.totalMs();
  serverReady = true;
  console.log(
    `[startup] createServer ready in ${startupTotalMs}ms`,
    JSON.stringify(startupTimings),
  );

  const server = createHttpServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);

      if (await handleWorkerRequest(request, response, requestUrl.pathname)) return;
      if (request.method === "GET" && requestUrl.pathname === "/healthz") {
        sendJson(response, 200, createSuccessResult({ status: "ok" }));
        return;
      }

      if (request.method === "GET" && requestUrl.pathname === "/ready") {
        try {
          await metadataStore.db.prepare("SELECT 1").get();
        } catch {
          sendJson(response, 503, createErrorResult("INTERNAL_ERROR", "Metadata unavailable."));
          return;
        }
        if (!serverReady) {
          sendJson(response, 503, createErrorResult("INTERNAL_ERROR", "Server is still starting."));
          return;
        }
        sendJson(response, 200, createSuccessResult({
          status: "ready",
          startup_ms: startupTotalMs,
          phases: startupTimings,
        }));
        return;
      }

      if (request.method === "OPTIONS" && requestUrl.pathname.startsWith("/api/v1/")) {
        sendCorsPreflight(response);
        return;
      }

      if (requestUrl.pathname.startsWith("/api/v1/auth/")) {
        let identity: AuthIdentity | undefined;
        try {
          identity = await resolvePasswordSessionIdentity(authService, request);
        } catch {
          identity = undefined;
        }
        if (await handleAuthApiRequest(request, response, requestUrl.pathname, {
          authService,
          cookiePath: authConfig.cookiePath,
          cookieSecure: authConfig.cookieSecure,
          ...(identity ? { identity } : {})
        })) {
          return;
        }
      }

      const authContext = await resolveRequestAuth(request, authService);
      if (isUnsafeMethod(request.method)) {
        authService.validateCsrf(authContext.identity, headerString(request.headers["x-csrf-token"]));
      }
      await removeLegacyBuiltinDemoDataSourceOnce(metadataStore, authContext.user.id);
      await ensureBuiltinConfigResourcesOnce(
        authContext.user.id,
        authContext.workspaceId,
      );

      const configResponse = await handleConfigApiRequest(request, requestUrl.pathname, {
        dataGateway,
        fileAssetService,
        knowledgeService,
        metadataStore,
        runCancelRegistry,
        serverModelEnv,
        userId: authContext.user.id,
        workspaceId: authContext.workspaceId
      });
      if (configResponse) {
        if (Buffer.isBuffer(configResponse.body)) {
          response.writeHead(configResponse.status, {
            "Access-Control-Allow-Origin": "*",
            ...configResponse.headers
          });
          response.end(configResponse.body);
        } else {
          sendJson(response, configResponse.status, configResponse.body);
        }
        return;
      }

      if (isCopilotKitPath(requestUrl.pathname)) {
        if (request.method === "OPTIONS") {
          sendCorsPreflight(response);
          return;
        }

        await handleCopilotKitRequest({
          request,
          response,
          metadataStore,
          dataGateway,
          artifactService,
          sessionOutputService,
          fileAssetService,
          knowledgeService,
          taskStateRuntime,
          conversationMemoryMode,
          memoryExtractionTimeoutMs: options.memoryExtractionTimeoutMs
            ?? envConfig.memory.completed_extraction_timeout_ms,
          runCancelRegistry,
          serverModelEnv,
          user: authContext.user,
          workspaceId: authContext.workspaceId
        });
        return;
      }

      sendJson(response, 404, createErrorResult("RESOURCE_NOT_FOUND", "Route not found."));
    } catch (error) {
      if (error instanceof Error && error.name === "AuthError") {
        sendAuthError(response, error);
        return;
      }
      const message = error instanceof Error ? error.message : "Unknown server error";

      if (!response.headersSent) {
        if (message.startsWith("UNAUTHORIZED:")) {
          sendJson(response, 401, createErrorResult("UNAUTHORIZED", message.slice("UNAUTHORIZED:".length)));
          return;
        }
        if (message.startsWith("FORBIDDEN:")) {
          sendJson(response, 403, createErrorResult("FORBIDDEN", message.slice("FORBIDDEN:".length)));
          return;
        }
        sendJson(response, 500, createErrorResult("NOT_ENABLED", message));
        return;
      }

      response.destroy(error instanceof Error ? error : new Error(message));
    }
  });

  const sweep = setInterval(async () => {
    try { await reclaim(); } catch (error) { console.warn("[runtime] lease recovery failed", error); }
  }, RUN_LEASE_MS / 2).unref();
  const close = server.close.bind(server);
  let cleanup: Promise<void> | undefined;
  server.once("close", () => {
    clearInterval(sweep);
    cleanup = Promise.all([
      closeMarketingStore(),
      metadataStore.close(),
      ownsTaskStateRuntime ? taskStateRuntime.close() : undefined
    ]).then(() => {}, error => console.warn("[shutdown]", error));
  });
  // Wait for worker threads to release the database files before resolving close callbacks.
  server.close = callback => close(error => {
    if (callback) void (cleanup ?? Promise.resolve()).then(() => callback(error));
  });

  return server;
};

type HandleCopilotKitRequestInput = {
  artifactService: LocalArtifactService;
  sessionOutputService: SessionOutputService;
  conversationMemoryMode: AgentMemoryMode;
  request: IncomingMessage;
  response: ServerResponse;
  metadataStore: MetadataStore;
  dataGateway: LocalDataGateway;
  fileAssetService: LocalFileAssetService;
  knowledgeService: LocalKnowledgeService;
  memoryExtractionTimeoutMs: number;
  runCancelRegistry: RunCancelRegistry;
  serverModelEnv: ServerModelEnv;
  taskStateRuntime: TaskStateRuntime;
  user: MeResponse;
  workspaceId: string;
};

const handleCopilotKitRequest = async ({
  request,
  response,
  metadataStore,
  dataGateway,
  artifactService,
  sessionOutputService,
  fileAssetService,
  conversationMemoryMode,
  knowledgeService,
  memoryExtractionTimeoutMs,
  runCancelRegistry,
  serverModelEnv,
  taskStateRuntime,
  user,
  workspaceId
}: HandleCopilotKitRequestInput): Promise<void> => {
  const runtime = new CopilotRuntime({
    agents: {
      dataFoundry: new DataFoundryAgUiAgent({
        dataGateway,
        artifactService,
        sessionOutputService,
        fileAssetService,
        conversationMemoryMode,
        knowledgeService,
        memoryExtractionTimeoutMs,
        metadataStore,
        runCancelRegistry,
        getServerModelEnv: () => serverModelEnv,
        taskStateRuntime,
        user,
        workspaceId,
        workspaceRoot: process.env.WORKSPACE_ROOT ?? join(process.env.STORAGE_ROOT_DIR ?? "storage", "workspaces")
      }) as never
    }
  });
  const endpointOptions = {
    endpoint: COPILOTKIT_PATH,
    runtime,
    serviceAdapter: new ExperimentalEmptyAdapter(),
    cors: {
      origin: "*"
    }
  } as unknown as Parameters<typeof copilotRuntimeNodeHttpEndpoint>[0];
  const endpoint = copilotRuntimeNodeHttpEndpoint(endpointOptions);

  // During asynchronous authentication Node may receive the entire body.
  // CopilotKit treats req.complete as consumed even when bytes are still buffered.
  if (request.complete && request.readableLength > 0) {
    Object.assign(request, { body: request.read() });
  }
  await endpoint(request, response);
};

type DataFoundryAgUiAgentInput = {
  artifactService: LocalArtifactService;
  sessionOutputService: SessionOutputService;
  conversationMemoryMode: AgentMemoryMode;
  dataGateway: LocalDataGateway;
  defaultDatasourceId?: string;
  fileAssetService: LocalFileAssetService;
  getServerModelEnv: () => ServerModelEnv;
  metadataStore: MetadataStore;
  knowledgeService: LocalKnowledgeService;
  memoryExtractionTimeoutMs: number;
  runCancelRegistry: RunCancelRegistry;
  taskStateRuntime: TaskStateRuntime;
  user: MeResponse;
  workspaceId: string;
  workspaceRoot: string;
};

class DataFoundryAgUiAgent extends AbstractAgent {
  private input: DataFoundryAgUiAgentInput;

  constructor(input: DataFoundryAgUiAgentInput) {
    super({
      agentId: "dataFoundry",
      description: "Read-only data analysis agent backed by Mastra and Data Gateway."
    });
    this.input = input;
  }

  clone(): DataFoundryAgUiAgent {
    const cloned = super.clone() as DataFoundryAgUiAgent;
    cloned.input = this.input;
    return cloned;
  }

  run(runInput: RunAgentInput): Observable<BaseEvent> {
    return new Observable<BaseEvent>((subscriber) => {
      const interactionResume = extractInteractionResume(runInput);
      const runId = interactionResume?.interrupt.runId ?? runInput.runId;
      const span = trace.getTracer("agentverse.runtime").startSpan("agent.run", {
        attributes: { "run.id": runId, "run.resume": Boolean(interactionResume) }
      });
      subscriber.add(() => span.end());
      let claimed: RunLifecycle | undefined;
      const runAbortController = new AbortController();
      let terminalStarted = false;
      let destroyWorkspace: (() => Promise<void>) | undefined;
      const run = async (): Promise<void> => {
        const sessionId = runInput.threadId;
        // Operations threads only accept their versioned commands. Reject before even a
        // failed general/DataLab run can append a message to the shared session.
        if ((await getPlatformOpsIndex(this.input.metadataStore, {
          userId: this.input.user.id, workspaceId: this.input.workspaceId
        }, [sessionId])).has(sessionId)) {
          emitEarlyRunFailure(subscriber, runId, "请在跨境平台运营的 AI 助手中继续对话。");
          return;
        }
        // CopilotKit may send a fresh runId on resume; Mastra embeds runInput.runId in
        // on_interrupt payloads, so keep AG-UI identity aligned with the suspended run.
        const normalizedRunInput =
          runId === runInput.runId ? runInput : { ...runInput, runId };
        const userInput = extractLastUserText(normalizedRunInput) ?? "CopilotKit AG-UI run";
        let effectiveRunConfig;
        let mcpRuntime;
        let modelContextProfile;
        let modelProvider;
        let modelSettings;
        let reasoningModel;
        let runTimeoutMs;
        let selectedSkills;
        let skillSelection;
        try {
          ({
            effectiveRunConfig,
            mcpRuntime,
            modelContextProfile,
            modelProvider,
            modelSettings,
            reasoningModel,
            runTimeoutMs,
            selectedSkills,
            skillSelection
          } = await resolveRunConfig({
            ...(this.input.defaultDatasourceId
              ? { defaultDatasourceId: this.input.defaultDatasourceId }
              : {}),
            metadataStore: this.input.metadataStore,
            runInput: normalizedRunInput,
            serverModelEnv: this.input.getServerModelEnv(),
            userId: this.input.user.id,
            userInput,
            workspaceId: this.input.workspaceId
          }));
        } catch (error) {
          const message = reportRunError(error, runId);
          await persistEarlyFailedUserMessage({
            errorMessage: message,
            isResume: Boolean(interactionResume),
            metadataStore: this.input.metadataStore,
            runId,
            runInput: normalizedRunInput,
            sessionId,
            userId: this.input.user.id,
            userInput
          });
          emitEarlyRunFailure(subscriber, runId, message);
          return;
        }
        const runEventWriter = new RunEventWriter(this.input.metadataStore.runEvents);
        const identity = await resolveRunIdentity({
          effectiveRunConfig,
          ...(interactionResume ? { interactionResume } : {}),
          metadataStore: this.input.metadataStore,
          modelName: modelProvider.model_name,
          runEventWriter,
          runInput: normalizedRunInput,
          userId: this.input.user.id,
          userInput
        });
        if (identity.kind === "replay") {
          span.setAttribute("run.replay", true);
          identity.events.forEach((event) => subscriber.next(publicRunErrorEvent(event)));
          subscriber.complete();
          return;
        }
        const { execution, isResume, selectedDatasourceId } = identity;
        claimed = execution;
        execution.started.forEach(({ event }) => subscriber.next(event));

        // Start renewing before any asynchronous setup. Cancellation during this
        // window aborts setup and is rechecked before invoking the first tool.
        let onCancel = async (reason = "RUN_CANCELLED"): Promise<void> => {
          if (terminalStarted) return;
          terminalStarted = true;
          runAbortController.abort(new Error(reason));
          (await execution.cancellationEvents()).forEach(({ event }) => subscriber.next(event));
          subscriber.complete();
        };
        const unregisterCancel = this.input.runCancelRegistry.register({
          cancel: async reason => await onCancel(reason), runId, sessionId, userId: this.input.user.id
        });
        let renewing = false;
        const heartbeat = setInterval(async () => {
          if (renewing) return;
          renewing = true;
          try {
            const renewed = await execution.heartbeat().catch(error => {
              console.warn("[runtime] cannot renew lease", runId, error);
              return false;
            });
            if (!renewed) await onCancel("RUN_LEASE_LOST");
          } catch (error) {
            subscriber.error(error);
          } finally {
            renewing = false;
          }
        }, HEARTBEAT_MS).unref();
        subscriber.add(() => {
          clearInterval(heartbeat);
          unregisterCancel();
          if (!terminalStarted) {
            terminalStarted = true;
            runAbortController.abort(new Error("RUN_SUBSCRIBER_CLOSED"));
            void execution.transition({ status: "canceled", errorMessage: "RUN_SUBSCRIBER_CLOSED" })
              .catch(error => console.warn("[runtime] disconnect cleanup failed",runId,error));
            void destroyWorkspace?.().catch(() => undefined);
          }
        });
        const stopped = async (): Promise<boolean> => {
          if (terminalStarted || subscriber.closed) return true;
          if (await execution.isCurrent()) return false;
          await onCancel("RUN_LEASE_LOST");
          return true;
        };
        const checkpointResumeSeed = isResume ? undefined : await resolveCheckpointResumeSeed({
          metadataStore: this.input.metadataStore,
          runInput: normalizedRunInput,
          sessionId,
          userId: this.input.user.id
        });

        const generalChat = effectiveRunConfig.sessionKind === "general";
        const memoryAssembly = await createRunMemoryAssembly({
          conversationMemoryMode: generalChat ? "off" : this.input.conversationMemoryMode,
          generalChat,
          isResume,
          metadataStore: this.input.metadataStore,
          model: modelProvider.model,
          modelName: modelProvider.model_name,
          modelTemperature: modelSettings?.temperature,
          runId,
          runInput: normalizedRunInput,
          ...(selectedDatasourceId ? { selectedDatasourceId } : {}),
          sessionId,
          taskStateRuntime: this.input.taskStateRuntime,
          userId: this.input.user.id,
          userInput,
          evidenceRefs: effectiveRunConfig.evidenceRefs
        });
        if (await stopped()) return;
        const {
          conversationMemoryObserver,
          conversationMessages,
          longTermMemories
        } = memoryAssembly;
        const runContext = createRunAgentContext({
          effectiveRunConfig,
          modelProvider,
          runId,
          ...(selectedDatasourceId ? { selectedDatasourceId } : {}),
          sessionId,
          userId: this.input.user.id,
          userInput,
          workspaceId: this.input.workspaceId
        });
        const evidenceContext = await resolveEvidenceReferenceContext({
          evidenceRefs: effectiveRunConfig.evidenceRefs,
          metadataStore: this.input.metadataStore,
          sessionId,
          userId: this.input.user.id,
          workspaceId: this.input.workspaceId
        });
        const taskPlanProjector = new TaskPlanProjector(runContext);
        const toolCallResultBridge = new ToolCallResultBridge();
        const checkpointProjector = new RunCheckpointProjector(this.input.metadataStore, this.input.user.id);
        const traceSectionCoordinator = new TraceSectionCoordinator(
          this.input.metadataStore,
          modelProvider,
          this.input.user.id
        );
        const assertOwner = async () => {
          if (!await execution.isCurrent()) throw new Error(`RUN_LEASE_LOST:${runId}`);
        };
        const contextPackageRecorder = createMetadataContextPackageRecorder({
          metadataStore: this.input.metadataStore,
          runId,
          sessionId,
          userId: this.input.user.id
        });
        const persistedProtocolState = await this.input.metadataStore.protocolStates.latestByRun({
          user_id: this.input.user.id,
          run_id: runId
        });
        const persistedIntentBinding = await this.input.metadataStore.sessionIntents.findRunBinding({
          user_id: this.input.user.id,
          run_id: runId
        });
        if (persistedProtocolState && !persistedIntentBinding) {
          throw new Error(`RUN_INTENT_BINDING_REQUIRED:${runId}`);
        }
        const sessionIntent = await resolveSessionIntentForRun({
          metadataStore: this.input.metadataStore,
          userId: this.input.user.id,
          sessionId,
          runId
        });
        const protocolStateStore = new MetadataProtocolStateStore(
          this.input.metadataStore,
          this.input.user.id,
          {
            assertOwner,
            onCreateWithinTransaction: async ({ state, events }) => {
              await commitSessionIntentFromProtocolStartWithinTransaction({
                metadataStore: this.input.metadataStore,
                userId: this.input.user.id,
                sessionId,
                runId,
                userInput,
                ...(sessionIntent ? { expectedBaseRevisionId: sessionIntent.revisionId } : {}),
                state,
                events
              });
            }
          }
        );
        const interactionRuntime = new InteractionRuntimeAdapter(
          this.input.metadataStore,
          this.input.user.id,
          sessionId,
          runId
        );
        const eventPipeline = new RunEventPipeline({
          checkpointProjector,
          conversationMemoryObserver,
          execution,
          taskPlanProjector,
          traceSectionCoordinator,
          toolCallResultBridge,
          sink: (event) => subscriber.next(event)
        });
        const emit = async (event: BaseEvent): Promise<void> => {
          await eventPipeline.emit(event);
        };
        await replayPendingProtocolEvents({ runId, stateStore: protocolStateStore, emit });
        const classifierContext = buildHelperContext({
          ...(sessionIntent
            ? { sessionIntent: { protocolId: sessionIntent.protocolId, intentText: sessionIntent.intentText } }
            : {}),
          conversationSummary: (await this.input.metadataStore.conversationSummaries.latest({
            user_id: this.input.user.id,
            session_id: sessionId
          }))?.summary_text,
          recentQueries: recentUserQueries(conversationMessages),
          relevantMemories: longTermMemories.map((memory) => memory.content_text)
        });
        const filterValueAliases = effectiveRunConfig.enabledDatasourceIds.includes(DTC_GROWTH_DATASOURCE_ID)
          ? await builtinDtcGrowthFilterValueAliases(this.input.metadataStore, this.input.user.id)
          : [];
        const enabledKnowledgeBases = (await Promise.all(
          effectiveRunConfig.enabledKnowledgeIds.map(async (id) => {
            const resource = await this.input.metadataStore.configResources.find({
              id,
              workspace_id: this.input.workspaceId,
              user_id: this.input.user.id,
              kind: "knowledge-base"
            });
            if (!resource) return undefined;
            const description = typeof resource.payload.description === "string" && resource.payload.description.trim()
              ? resource.payload.description.trim()
              : undefined;
            return {
              id: resource.id,
              name: resource.name,
              ...(description ? { description } : {})
            };
          })
        )).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
        const agentAssembly = await createRunAgentAssembly({
          abortSignal: runAbortController.signal,
          ...(filterValueAliases.length > 0
            ? { analysisContractGrounder: createModelAnalysisContractGrounder(modelProvider, filterValueAliases) }
            : {}),
          contextPackageRecorder: {
            record: async snapshot => await this.input.metadataStore.runs.transaction(async () => {
              await assertOwner();
              await contextPackageRecorder.record(snapshot);
            })
          },
          contextPackageExists: async (reference) => Boolean(
            await this.input.metadataStore.contextPackageSnapshots.findByPackageRevision({
              user_id: this.input.user.id,
              package_id: reference.packageId,
              revision: reference.revision
            })
          ),
          dataGateway: this.input.dataGateway,
          artifactService: this.input.artifactService,
          sessionOutputService: this.input.sessionOutputService,
          effectiveRunConfig,
          ...(evidenceContext.items.length ? { evidenceContextItems: evidenceContext.items } : {}),
          fileAssetService: this.input.fileAssetService,
          emitter: { emit },
          ...(effectiveRunConfig.goal ? { goal: effectiveRunConfig.goal } : {}),
          ...(checkpointResumeSeed ? { initialContextPackage: checkpointResumeSeed.contextPackage } : {}),
          ...(identity.suspendedContext ? { initialContextPackage: identity.suspendedContext } : {}),
          ...(interactionResume ? { interactionResume } : {}),
          ...(enabledKnowledgeBases.length > 0 ? { enabledKnowledgeBases } : {}),
          knowledgeService: this.input.knowledgeService,
          longTermMemories,
          mcpRuntime,
          messages: conversationMessages,
          ...(modelContextProfile ? { modelContextProfile } : {}),
          modelProvider,
          protocolStateStore,
          ...(modelSettings ? { modelSettings } : {}),
          runContext,
          selectedSkills,
          skillSelection,
          ...(sessionIntent ? { sessionIntent } : {}),
          ...(classifierContext ? { classifierContext: classifierContext.text } : {}),
          taskStateRuntime: this.input.taskStateRuntime,
          userId: this.input.user.id,
          workspaceId: this.input.workspaceId,
          workspaceRoot: this.input.workspaceRoot
        });
        if (await stopped()) {
          await agentAssembly.destroyWorkspace().catch(() => undefined);
          return;
        }
        destroyWorkspace = agentAssembly.destroyWorkspace;
        const finalizer = new RunFinalizer({
          destroyWorkspace: agentAssembly.destroyWorkspace,
          emit,
          fileAssetService: this.input.fileAssetService,
          flushCompletedMemory: (flushInput) => memoryAssembly.flushCompletedMemory(flushInput),
          flushDraftsMemory: async () => {
            await memoryAssembly.flushDraftsMemory();
          },
          memoryExtractionTimeoutMs: this.input.memoryExtractionTimeoutMs,
          execution,
          deliverCommitted: async envelope => await eventPipeline.deliverCommitted(envelope),
          flushPendingResults: () => eventPipeline.flushPendingResults(),
          runId,
          sessionId,
          userId: this.input.user.id,
          sessionDir: agentAssembly.sessionDir,
          workspaceId: this.input.workspaceId
        });
        let subscription: { unsubscribe(): void } | undefined;
        let finalization: Promise<void> | undefined;
        let runTimeout: ReturnType<typeof setTimeout> | undefined;
        let sessionTitleStarted = false;
        let lastAssistantMessageId: string | undefined;
        /** toolCallIds that already emitted TOOL_CALL_START / END in this run (HITL bridge). */
        const startedToolCallIds = new Set<string>();
        const endedToolCallIds = new Set<string>();
        const clearRunTimeout = (): void => {
          if (runTimeout) {
            clearTimeout(runTimeout);
            runTimeout = undefined;
          }
        };
        const failRun = async (message: string, terminalEvent?: BaseEvent): Promise<void> => {
          if (terminalStarted) {
            return;
          }
          terminalStarted = true;
          runAbortController.abort(new Error(message));
          clearRunTimeout();
          unregisterCancel();
          await finalizer.fail({
            errorMessage: message,
            terminalEvent: terminalEvent ?? {
              type: EventType.RUN_ERROR,
              message,
              timestamp: Date.now()
            }
          });
        };
        onCancel = async (reason = "RUN_CANCELLED"): Promise<void> => {
          if (terminalStarted) {
            return;
          }
          terminalStarted = true;
          runAbortController.abort(new Error(reason));
          clearRunTimeout();
          unregisterCancel();
          subscription?.unsubscribe();
          finalization = finalizer.cancelRun({
            reason,
            terminalEvent: {
              type: EventType.RUN_FINISHED,
              status: "cancelled",
              timestamp: Date.now()
            } as BaseEvent
          });
          void finalization.then(() => subscriber.complete(), (error: unknown) => subscriber.error(error));
        };
        if (!generalChat && this.input.conversationMemoryMode === "working-memory-readonly") {
          await ensureConversationWorkingMemoryThread({
            resourceId: this.input.user.id,
            taskStateRuntime: this.input.taskStateRuntime,
            threadId: sessionId
          });
        }

        if (await stopped()) return;
        // RxJS does not await an async observer. Queue next, error and complete
        // together so that a terminal event cannot overtake an earlier write.
        let delivery = Promise.resolve();
        const enqueue = (handle: () => Promise<void>) => {
          delivery = delivery.then(handle).catch(async error => {
            try {
              await failRun(reportRunError(error, runId));
              subscriber.complete();
            } catch (writeError) {
              subscriber.error(writeError);
            }
          });
        };
        subscription = agentAssembly.mastraAgent.run({
          ...normalizedRunInput,
          ...(generalChat ? { context: [], tools: [], state: {}, forwardedProps: {} } : {}),
          runId,
          messages: agentAssembly.governedMessages
        }).subscribe({
          next: (event) => enqueue(async () => {
            if (terminalStarted) {
              return;
            }
            const assistantMessageId = assistantMessageIdFromEvent(event);
            if (assistantMessageId) {
              lastAssistantMessageId = assistantMessageId;
            }
            if (event.type === EventType.CUSTOM && event.name === "on_interrupt") {
              try {
                const suspended = await finalizer.suspend(async () => {
                  const requested = await interactionRuntime.capture(event);
                  if (!requested) throw new Error("INVALID_INTERACTION_INTERRUPT");
                  return buildHitlSuspendBridgeEvents({
                    interrupt: requested.interrupt,
                    interactionEvent: requested.event,
                    passthroughInterruptEvent: event,
                    state: { startedToolCallIds, endedToolCallIds }
                  });
                });
                if (!suspended) return await onCancel("RUN_LEASE_LOST");
                terminalStarted = true;
                clearRunTimeout();
                unregisterCancel();
                // This transport boundary closes CopilotKit's stream only.
                subscriber.next({ type: EventType.RUN_FINISHED, timestamp: Date.now() });
              } catch (error) {
                await failRun(reportRunError(error, runId));
              }
              return;
            }
            if (event.type === EventType.RUN_FINISHED) {
              if (await stopped()) return;
              const persistedAssistantMessage = lastAssistantMessageId
                ? undefined
                : await this.input.metadataStore.conversationMessages.findLatestAssistantByRun({
                    user_id: this.input.user.id,
                    session_id: sessionId,
                    run_id: runId
                  });
              if (terminalStarted || subscriber.closed) return;
              terminalStarted = true;
              clearRunTimeout();
              unregisterCancel();
              finalization = completeProtocolRun({
                finalizer,
                ...(agentAssembly.goalRuntime ? { goalRuntime: agentAssembly.goalRuntime } : {}),
                ...(lastAssistantMessageId ? { lastAssistantMessageId } : {}),
                ...(persistedAssistantMessage?.message_id
                  ? { persistedAssistantMessageId: persistedAssistantMessage.message_id }
                  : {}),
                protocol: agentAssembly.protocol,
                runId,
                terminalEvent: event
              });
              return;
            }
            if (event.type === EventType.RUN_ERROR) {
              const errorMessage = "message" in event && typeof event.message === "string"
                ? reportRunError(event.message, runId) : undefined;
              await failRun(errorMessage === MODEL_SERVICE_UNAVAILABLE ? errorMessage : "AG-UI run error", publicRunErrorEvent(event));
              return;
            }
            if (
              event.type === EventType.TOOL_CALL_START
              && typeof event.toolCallId === "string"
              && event.toolCallId.length > 0
            ) {
              startedToolCallIds.add(event.toolCallId);
            }
            if (
              event.type === EventType.TOOL_CALL_END
              && typeof event.toolCallId === "string"
              && event.toolCallId.length > 0
            ) {
              endedToolCallIds.add(event.toolCallId);
            }
            // The start event was already committed by claim/resume.
            if (event.type !== EventType.RUN_STARTED) await emit(event);

            if (event.type === EventType.RUN_STARTED) {
              await agentAssembly.flushProtocolEvents();
              await emit(createCustomEvent("run.config.resolved", {
                active_datasource_id: effectiveRunConfig.activeDatasourceId,
                active_skill_id: effectiveRunConfig.activeSkillId,
                enabled_datasource_ids: effectiveRunConfig.enabledDatasourceIds,
                file_ids: effectiveRunConfig.fileIds,
                enabled_knowledge_ids: effectiveRunConfig.enabledKnowledgeIds,
                enabled_mcp_server_ids: effectiveRunConfig.enabledMcpServerIds,
                selected_skill_ids: selectedSkills.map((skill) => skill.id),
                skill_mode: effectiveRunConfig.skillMode,
                requested_llm_profile_id: effectiveRunConfig.activeLlmProfileId,
                active_llm_profile_id: effectiveRunConfig.activeLlmProfileId,
                workspace_id: this.input.workspaceId,
                workspace: agentAssembly.workspace,
                ...(modelContextProfile
                  ? {
                      context_window: modelContextProfile.contextWindow,
                      input_budget: Math.max(
                        modelContextProfile.contextWindow
                          - modelContextProfile.outputReserve
                          - modelContextProfile.safetyMargin,
                        0
                      )
                    }
                  : {}),
                ...(reasoningModel !== undefined ? { reasoning_model: reasoningModel } : {}),
                ...(runTimeoutMs !== undefined ? { run_timeout_ms: runTimeoutMs } : {}),
                ...(effectiveRunConfig.mentioned
                  ? {
                      mentioned: {
                        db: effectiveRunConfig.mentioned.db,
                        kb: effectiveRunConfig.mentioned.kb,
                        mcp: effectiveRunConfig.mentioned.mcp,
                        skill: effectiveRunConfig.mentioned.skill,
                        ...(effectiveRunConfig.mentioned.excluded && effectiveRunConfig.mentioned.excluded.length > 0
                          ? { excluded: effectiveRunConfig.mentioned.excluded }
                          : {})
                      }
                    }
                  : {}),
                ...((effectiveRunConfig.pinnedPaths?.length ?? 0) > 0
                  ? { pinned_paths: effectiveRunConfig.pinnedPaths }
                  : {}),
                ...(effectiveRunConfig.evidenceRefs.length > 0
                  ? {
                      evidence_refs: effectiveRunConfig.evidenceRefs,
                      evidence_resolution: evidenceContext.diagnostics
                    }
                  : {}),
                ...(effectiveRunConfig.disabledByPolicy && effectiveRunConfig.disabledByPolicy.length > 0
                  ? { disabled_by_policy: effectiveRunConfig.disabledByPolicy }
                  : {}),
                ...(effectiveRunConfig.unavailableResources && effectiveRunConfig.unavailableResources.length > 0
                  ? { unavailable_resources: effectiveRunConfig.unavailableResources }
                  : {})
              }));
              await emit(createCustomEvent("skill.selection", {
                audit: skillSelection.audit,
                effective_tool_policy: skillSelection.effectiveToolPolicy,
                mode: effectiveRunConfig.skillMode,
                selected: selectedSkills.map((skill) => ({
                  id: skill.id,
                  name: skill.name,
                  revision: skill.revision,
                  tags: skill.tags
                }))
              }));
              await emit({
                type: EventType.STATE_SNAPSHOT,
                snapshot: {
                  selectedDatasourceId,
                  runId,
                  runStatus: "running",
                  sessionId
                },
                timestamp: Date.now()
              });
              if (!isResume && !sessionTitleStarted) {
                sessionTitleStarted = true;
                startSessionTitleTask({
                  // Late titles may update the session but cannot append after terminal events.
                  emit: async event => { if (!terminalStarted) await emit(event); },
                  metadataStore: this.input.metadataStore,
                  model: modelProvider.model,
                  modelTemperature: modelSettings?.temperature,
                  sessionId,
                  userId: this.input.user.id,
                  // Title the session by its recorded task, not by a weak follow-up:
                  // a branched session whose first message is "再次尝试" should carry
                  // its inherited intent as the title.
                  userInput: (await resolveSessionIntentForRun({
                    metadataStore: this.input.metadataStore,
                    userId: this.input.user.id,
                    sessionId
                  }))?.intentText ?? userInput
                });
              }
            }

          }),
          error: (error: unknown) => enqueue(async () => {
            const message = reportRunError(error instanceof Error ? error : "Unknown AG-UI agent error", runId);
            const event: BaseEvent = {
              type: EventType.RUN_ERROR,
              message,
              timestamp: Date.now()
            };
            await failRun(message, event);
            subscriber.complete();
          }),
          complete: () => enqueue(async () => {
            clearRunTimeout();
            unregisterCancel();
            if (!terminalStarted) await failRun("RUN_STREAM_ENDED_WITHOUT_TERMINAL");
            if (finalization) {
              void finalization.then(() => subscriber.complete(), (error: unknown) => subscriber.error(error));
              return;
            }
            subscriber.complete();
          })
        });

        if (!terminalStarted && runTimeoutMs !== undefined) {
          runTimeout = setTimeout(() => {
            runAbortController.abort(new Error(`RUN_TIMEOUT:${runTimeoutMs}`));
            subscription?.unsubscribe();
            void failRun(`RUN_TIMEOUT:${runTimeoutMs}`).then(
              () => subscriber.complete(), error => subscriber.error(error)
            );
          }, runTimeoutMs);
        }

        subscriber.add(() => {
          clearRunTimeout();
          subscription?.unsubscribe();
        });
      };

      run().catch(async (error: unknown) => {
        if (terminalStarted || subscriber.closed) return;
        const message = reportRunError(error, runId);
        if (!claimed) {
          emitEarlyRunFailure(subscriber, runId, message);
          return;
        }
        terminalStarted = true;
        runAbortController.abort(new Error(message));
        void destroyWorkspace?.().catch(() => undefined);
        try {
          const events = await claimed.transition({ status: "failed", errorMessage: message });
          (events.length ? events : await claimed.cancellationEvents()).forEach(({ event }) => subscriber.next(event));
          subscriber.complete();
        } catch (writeError) {
          subscriber.error(writeError);
        }
      });
    });
  }
}

const isCopilotKitPath = (pathname: string): boolean =>
  pathname === COPILOTKIT_PATH || pathname.startsWith(`${COPILOTKIT_PATH}/`);

const sendCorsPreflight = (response: ServerResponse): void => {
  response.writeHead(204, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key, If-Match, X-CSRF-Token",
    "Access-Control-Max-Age": "86400"
  });
  response.end();
};

type RequestAuthContext = {
  identity: AuthIdentity;
  user: MeResponse;
  workspaceId: string;
};

const resolveRequestAuth = async (
  request: IncomingMessage,
  authService: AuthService
): Promise<RequestAuthContext> => {
  const identity = await resolvePasswordSessionIdentity(authService, request);
  return {
    identity,
    user: userRecordToMeResponse(identity.user),
    workspaceId: identity.workspace.id
  };
};

const ensureConversationWorkingMemoryThread = async (input: {
  resourceId: string;
  taskStateRuntime: TaskStateRuntime;
  threadId: string;
}): Promise<void> => {
  const existing = await input.taskStateRuntime.memory.getThreadById({
    resourceId: input.resourceId,
    threadId: input.threadId
  });
  if (existing) {
    return;
  }
  await input.taskStateRuntime.memory.createThread({
    memoryConfig: CONVERSATION_WORKING_MEMORY_CONFIG,
    resourceId: input.resourceId,
    saveThread: true,
    threadId: input.threadId
  });
};

const headerString = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const userRecordToMeResponse = (user: UserRecord): MeResponse => ({
  id: user.id,
  ...(user.email ? { email: user.email } : {}),
  ...(user.display_name ? { display_name: user.display_name } : {})
});

const sendJson = (response: ServerResponse, statusCode: number, body: unknown): void => {
  response.writeHead(statusCode, {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(body));
};

const BUILTIN_DEMO_DATASOURCE_ID = "api-duckdb-demo";

/** Drop previously auto-seeded builtin demo datasources; they are no longer injected by default. */
const removeLegacyBuiltinDemoDataSource = async (metadataStore: MetadataStore, userId: string): Promise<void> => {
  const current = await metadataStore.dataSources.find({
    user_id: userId,
    datasource_id: BUILTIN_DEMO_DATASOURCE_ID
  });
  if (!current) return;
  try {
    const config = JSON.parse(current.config_json) as Record<string, unknown>;
    if (config.builtin === true && config.mode === "demo") {
      await metadataStore.dataSources.delete({
        user_id: userId,
        datasource_id: BUILTIN_DEMO_DATASOURCE_ID
      });
    }
  } catch {
    // Ignore malformed legacy rows; leave non-demo datasources untouched.
  }
};

const removeLegacyBuiltinDemoDataSourceOnce = async (metadataStore: MetadataStore, userId: string): Promise<void> => {
  if (legacyDemoRemovedUsers.has(userId)) return;
  await removeLegacyBuiltinDemoDataSource(metadataStore, userId);
  legacyDemoRemovedUsers.add(userId);
};

const BUILTIN_SKILL_SOURCES = [
  { id: "data-analysis", path: join(BUILTIN_SKILL_ROOT, "data-analysis", "SKILL.md") }
] as const;

const ensureBuiltinConfigResources = async (
  fileAssetService: LocalFileAssetService,
  metadataStore: MetadataStore,
  userId: string,
  workspaceId: string,
  serverModelEnv: ServerModelEnv,
): Promise<void> => {
  const common = { workspace_id: workspaceId, user_id: userId };
  await ensureServerDefaultModelProfile(metadataStore, userId, workspaceId, serverModelEnv);
  const datasourceScope = { metadataStore, userId, workspaceId };
  await ensureBuiltinDtcGrowthDatasource(datasourceScope);
  await ensureBuiltinTikTokShopDatasource(datasourceScope);

  for (const source of BUILTIN_SKILL_SOURCES) {
    const content = readFileSync(source.path);
    const contentSha256 = createHash("sha256").update(content).digest("hex");
    const current = await metadataStore.configResources.find({ ...common, kind: "skill", id: source.id });
    const currentPackageRefId = stringRecordValue(current?.payload, "packageFileRefId");
    const currentContentSha256 = stringRecordValue(current?.payload, "builtinContentSha256");
    if (currentPackageRefId && currentContentSha256 === contentSha256 && current?.status === "valid") {
      continue;
    }
    const parsed = await parseSkillPackage({
      content,
      filename: "SKILL.md",
      mimeType: "text/markdown"
    });
    const packageRef = await fileAssetService.createRef({
      user_id: userId,
      workspace_id: workspaceId,
      filename: "SKILL.md",
      content,
      declared_mime_type: "text/markdown",
      source: "skill-package",
      metadata: { builtin: true, kind: "skill-package", skill: parsed.name, version: parsed.version }
    });
    await metadataStore.configResources.upsert({
      ...common,
      kind: "skill",
      id: source.id,
      name: parsed.name,
      description: parsed.description,
      payload: {
        ...buildSkillResourcePayload({
          fields: { packageSource: `builtin://${source.id}` },
          packageFileRefId: packageRef.ref.id,
          parsed
        }),
        builtinContentSha256: contentSha256,
        builtinSource: `builtin://${source.id}`
      },
      builtin: true,
      default_enabled: false,
      status: "valid"
    });
  }
  await materializeConfiguredSkillCache(fileAssetService, metadataStore, userId, workspaceId);
};

const materializeConfiguredSkillCache = async (
  fileAssetService: LocalFileAssetService,
  metadataStore: MetadataStore,
  userId: string,
  workspaceId: string
): Promise<void> => {
  const skills = (await metadataStore.configResources.list({
    workspace_id: workspaceId,
    user_id: userId,
    kind: "skill"
  })).map(configResourceToSkillRecord)
    .filter((skill) => skill.status === "valid" && Boolean(skill.packageFileRefId));
  const signature = skills.map((skill) => `${skill.id}:${skill.revision}:${skill.packageFileRefId}`).sort().join("|");
  const cacheKey = `${userId}:${workspaceId}`;
  if (skillCacheSignatures.get(cacheKey) === signature) {
    return;
  }
  if (skills.length === 0) {
    skillCacheSignatures.set(cacheKey, signature);
    return;
  }
  const workspaceRoot = process.env.WORKSPACE_ROOT ?? join(process.env.STORAGE_ROOT_DIR ?? "storage", "workspaces");
  const skillCacheDir = resolveSkillCacheDir({
    runContext: {
      user_id: userId,
      workspace_id: workspaceId,
      session_id: "skill-cache",
      run_id: "skill-cache",
      selected_datasource_id: "",
      enabled_datasource_ids: [],
      user_input: "",
      chat_mode: "server",
      model_name: "skill-cache"
    },
    workspaceRoot
  });
  await materializeSkillPackages({
    fileAssetService,
    runDir: skillCacheDir,
    skills,
    userId,
    workspaceId
  });
  skillCacheSignatures.set(cacheKey, signature);
};

const stringRecordValue = (record: Record<string, unknown> | undefined, key: string): string | undefined => {
  const value = record?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
};

const recentUserQueries = (messages: RunAgentInput["messages"]): string[] => {
  const queries = messages.flatMap((message) => {
    if (message.role !== "user" || message.id?.startsWith("memory-summary:")) return [];
    if (typeof message.content === "string") return [message.content.trim()];
    if (!Array.isArray(message.content)) return [];
    const text = message.content.flatMap((part) =>
      typeof part === "object" && part !== null && "type" in part && part.type === "text"
        && "text" in part && typeof part.text === "string"
        ? [part.text]
        : []).join("\n").trim();
    return text ? [text] : [];
  }).filter((query) => query.length > 0);
  return queries.slice(0, -1).slice(-2);
};
