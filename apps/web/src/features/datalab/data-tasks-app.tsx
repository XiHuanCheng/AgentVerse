"use client";

import {
  CopilotChat,
  CopilotChatAssistantMessage,
  CopilotChatConfigurationProvider,
  CopilotChatInput,
  CopilotChatReasoningMessage,
  CopilotChatUserMessage,
  CopilotKit,
  useAgent,
  useAgentContext,
  useAttachments,
  useCopilotChatConfiguration,
  useCopilotKit,
  useFrontendTool,
  useRenderTool,
} from "@copilotkit/react-core/v2";
import { matchesModelRoute, MODEL_ROUTES, ROUTE_MODELS, type EvidenceRef } from "@datafoundry/contracts";
import nextDynamic from "next/dynamic";
import { Children, cloneElement, isValidElement, useCallback, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps, ComponentType, MouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { z } from "zod";
import {
  buildMentionResources,
  buildRunConfig,
  buildRunForwardedProps,
  buildAgentRunStatePatch,
  createChatSession,
  createClientId,
  createWorkspaceConfigItem,
  defaultSettingsForKind,
  applyAutoTitle,
  deleteChatSession,
  deriveSnippetTitle,
  emptyPerRunFileSelection,
  getDataChatHistory,
  isTaskThread,
  sortChatSessions,
  sessionRunnableDatasourceIds,
  togglePinChatSession,
  emptyPerRunSelection,
  fileMentionFromArtifact,
  fileMentionFromWorkspaceAsset,
  FILE_PREVIEW_MAX_BYTES,
  filterWorkspaceAssetFiles,
  getEnabledLlmItems,
  hasCapability,
  loadActiveLlmId,
  loadChatSessions,
  mergeServerChatSessions,
  mcpCategory,
  normalizeLlmSettings,
  normalizeMcpSettings,
  persistActiveLlmId,
  persistChatSessions,
  isWorkspaceConfigItemValid,
  renameChatSession,
  serverSessionDtoToChatSession,
  normalizeSkillSettings,
  parseSkillPackageFile,
  prunePerRunSelection,
  removePerRunFileMention,
  removePerRunMention,
  resolveActiveLlmProfileId,
  resolveActiveDatasourceId,
  resolveSendBlockReason,
  skillSettingsFromPackage,
  SKILL_PACKAGE_LOCAL_ONLY_KEYS,
  workspaceConfigItemDraftEquals,
  togglePerRunFileMention,
  togglePerRunMention,
  toggleSessionResource,
  isSessionResourceKindLocked,
  renderableConfigFields,
  resolveConfigFieldOptions,
  isFieldPending,
  isFieldDisabled,
  isSelectOptionPending,
  normalizeKbSettings,
  normalizeLlmSettingsExtended,
  visibleConfigFields,
  workspaceConfigItemStatusBadge,
} from "../../workbench/workspace-state";
import { configApi } from "../../lib/config-api/client";
import { ConfigApiError } from "../../lib/config-api";
import { mergeMessagesForStepContext, messageTextContent } from "./assistant-thought-content";
import { buildTurnActivity, separateAnswer, visibleAssistantText } from "./turn-activity";
import { TurnActivityView } from "./components/chat/TurnActivityView";
import { createChatTextareaKeyDownHandler } from "./chat-textarea-submit";
import { JobProgressBanner } from "./components/JobProgressBanner";
import {
  formatConfigTestError,
  formatConfigTestResult,
  type ConfigTestPresentation,
} from "./config-test-result";
import { useWorkspaceConfigApi } from "./hooks/use-workspace-config-api";
import type { DatasourceTypeDto, FileAssetRefDto, JobDto, KnowledgeDocumentDto } from "../../lib/config-api";
import type {
  CopilotChatAssistantMessageProps,
  JsonSerializable,
} from "@copilotkit/react-core/v2";
import type {
  ChatSession,
  DataArtifact,
  FileMentionResource,
  PerRunFileSelection,
  ParsedSkillPackage,
  PerRunMentionKind,
  PerRunSelection,
  SessionStartedHints,
  WorkspaceConfigItem,
  WorkspaceConfigKind,
  WorkspaceConfigStore,
} from "../../workbench/workspace-state";
import {
  removeEvidenceRef,
  uniqueEvidenceRefs,
} from "./evidence";
// Keep file viewers out of the initial chat bundle.
const WorkspaceFilePreview = nextDynamic(
  () => import("./components/task-console/WorkspaceFilePreview").then((m) => m.WorkspaceFilePreview),
  { ssr: false, loading: () => null },
);
const TraceOverlay = nextDynamic(
  () => import("./components/task-console/TraceOverlay").then((m) => m.TraceOverlay),
  { ssr: false, loading: () => null },
);
const WorkspaceFileAssetsPanel = nextDynamic(
  () => import("./components/task-console/WorkspaceFileAssetsPanel").then((m) => m.WorkspaceFileAssetsPanel),
  { ssr: false, loading: () => null },
);
const DemoKnowledge = nextDynamic(() => import("./knowledge/DemoKnowledge"), { ssr: false });
const DataLinkPanel = nextDynamic(
  () => import("./components/DataLinkPanel").then((m) => m.DataLinkPanel),
  { ssr: false, loading: () => null },
);
const OperationsPanel = nextDynamic(
  () => import("./operations/OperationsPanel"),
  { ssr: false },
);
const XhsWorkbenchPanel = nextDynamic(
  () => import("./components/XhsWorkbenchPanel"),
  { ssr: false, loading: () => null },
);
const DatasourceSchemaPreviewPopover = nextDynamic(
  () => import("./components/SchemaBrowserPanel").then((m) => m.DatasourceSchemaPreviewPopover),
  { ssr: false, loading: () => null },
);
const DatasourceExplorerPanel = nextDynamic(
  () => import("./components/DatasourceExplorerPanel").then((m) => m.DatasourceExplorerPanel),
  { ssr: false, loading: () => null },
);
const KnowledgeDocumentsPanel = nextDynamic(
  () => import("./components/KnowledgeDocumentsPanel").then((m) => m.KnowledgeDocumentsPanel),
  { ssr: false, loading: () => null },
);
const DatasourceTypeGallery = nextDynamic(
  () => import("./components/DatasourceTypeGallery").then((m) => m.DatasourceTypeGallery),
  { ssr: false, loading: () => null },
);
import { DatasourceTypeIcon } from "./components/DatasourceTypeIcon";
import { OperationsMenu, useOperationsNavigation, type OperationsNav } from "./operations/Navigation";
import { TikTokMonitorProvider, useTikTokIncident, MonitorNotice } from "./operations/TikTokMonitor";
import { TK_DATASOURCE_ID } from "./operations/tiktok-prompt";
import TikTokConversation from "./operations/TikTokConversation";
import type { ShellProps } from "../../workbench/contract";
import { DataLabGuide, History, ModuleLinks } from "../../workbench/Sidebar";
import {
  Activity, BookOpen, ChartNoAxesCombined, Cpu, Database, FolderInput, FolderOpen,
  Network, Plus, Store, Wrench,
} from "lucide-react";
import { ChatHeader } from "../../workbench/chat/ChatHeader";
import { latestReport, linkReportMentions, presentArtifacts, reportLinks } from "./artifact-presentation";
import { DataTaskChatInput } from "./components/chat/DataTaskChatInput";
import { ChatArtifactsPopover } from "./components/chat/ChatArtifactsPopover";
import {
  MockOperationsTranscript,
  useMockOperations,
} from "./components/chat/MockOperationsChat";
import { ShopReviewConversation } from "./components/chat/ShopReviewConversation";
import { ShopReviewDemoConversation } from "./components/chat/ShopReviewDemoConversation";
import { ShopReviewDemoExport } from "./components/chat/ShopReviewDemoExport";
import { DataMessageHeader, ChatMessageFeedbackProvider, ChatMessageTime, ChatReplyFeedback, CopyContentButton } from "../../workbench/chat/ChatMessageMeta";
import type { WorkspacePreviewTab } from "./components/task-console/WorkspaceFilePreview";
import { useFilePreviewTabs } from "./use-file-preview-tabs";
import type { MockOperationsReportDto } from "../../lib/config-api/mock-operations";
import type { ShopReviewReport } from "../../lib/config-api/shop-review";
import { QuickStartGuide } from "./components/guide/QuickStartGuide";
import {
  createChatStopHandler,
  performChatRunCancellation,
} from "./components/chat/chat-stop-handler";
import {
  CHAT_ATTACHMENT_ACCEPT,
  CHAT_ATTACHMENT_MAX_BYTES,
  buildMessageContent,
  createChatOnUpload,
  readFileAsBase64,
} from "./components/chat/chat-attachments";
import {
  createQueuedChatPrompt,
  deleteQueuedChatPrompt,
  editQueuedChatPrompt,
  isForeignSessionActiveRun,
  loadQueuedChatPrompts,
  markQueuedChatPromptInterrupting,
  parseAlreadyActiveRunId,
  persistQueuedChatPrompts,
  queuedPromptToRunInput,
  resolveQueuedSubmitMode,
  shouldShowRunningStopControl,
  takeNextQueuedChatPrompt,
  type QueuedChatPrompt,
} from "./components/chat/queued-chat-runs";
import {
  SessionBusyPrompt,
  SessionRemoteBusyBanner,
} from "./components/chat/SessionBusyPrompt";
import type { SessionActiveRunDto } from "../../lib/config-api/types";
import { scheduleChatTextareaResize } from "./components/chat/use-chat-textarea-autoresize";
import { invokeWithReportedError } from "./invoke-with-reported-error";
import { formatRunErrorMessage } from "./run-error-message";
import {
  DataTaskChatInputBindingsProvider,
  useDataTaskChatInputBindings,
} from "./components/chat/DataTaskChatInputBindingsContext";
import {
  BackendToolRuntimeProvider,
  useBackendToolPhase,
  useBackendToolResult,
} from "./backend-tool-runtime-context";
import {
  buildBackendToolPhaseMap,
  buildBackendToolResultMap,
  resolveToolDisplayStatus,
  toolDisplayStatusLabel,
  toolPendingHint,
  toolResultLooksLikeError,
  type CopilotToolStatus,
  type ToolDisplayStatus,
} from "./tool-call-display";
import {
  LiveRunEventSubscriber,
  LiveRunProvider,
  useConversationRestoreGate,
  useLiveRun,
} from "./use-data-foundry-run";
import {
  DataTaskUserBar,
  useDataTaskIdentity,
} from "../../workbench/identity";
import type { LiveRun } from "./live-run-state";
import { ToolFormattedParams, ToolFailureResult, ToolFormattedResult } from "./tool-result-format";
import { parseSchemaToolResult } from "./tool-result-normalize";
import {
  chatPaneClassName,
  getLeftPanelWidth,
  getWorkspaceGridTemplateColumns,
  LEFT_PANEL_MAX_WIDTH,
  LEFT_PANEL_MIN_WIDTH,
  maxDockableRightPanelWidth,
  RIGHT_PANEL_MIN_WIDTH,
} from "../../app/data-tasks/workspace-layout";
import { usePanelResize } from "./hooks/use-panel-resize";
import { useLeftPanelResize } from "./hooks/use-left-panel-resize";
import { useChatColumnWidth } from "./hooks/use-chat-column-width";
import { useWorkspaceResponsiveLayout } from "./hooks/use-workspace-responsive-layout";
import { useWorkspaceViewportWidth } from "./hooks/use-workspace-viewport-width";
import { PanelResizeHandle } from "./components/layout/PanelResizeHandle";
import {
  ChatInitializingState,
  DataTaskWelcomeScreen,
  type UseExamplePrompt,
} from "./components/chat/DataTaskWelcome";
import { SessionSchemaMenu } from "./components/chat/SessionResourceSummary";
import { SessionConversationRestore } from "./components/chat/SessionConversationRestore";
import { SessionConversationScrollRestore } from "./components/chat/SessionConversationScrollRestore";
import { SessionArtifactsRestore } from "./components/chat/SessionArtifactsRestore";
import { CollaborationInterruptHandler } from "./components/chat/CollaborationInterruptHandler";
import { RestoredInterruptHandler } from "./components/chat/RestoredInterruptHandler";
import { CollaborationPendingInterruptSlot } from "./components/chat/CollaborationPendingInterruptSlot";
import { usePendingCollaborationInterrupt } from "./components/chat/pending-collaboration-interrupt";
import {
  CollaborationChoiceBubble,
  CollaborationResponseBridge,
  CollaborationResponsesProvider,
  useThreadCollaborationResponsesForChat,
} from "./components/chat/collaboration-responses";
import { RichMarkdown } from "../../workbench/chat/ArtifactMarkdownPreview";
import {
  messageHostsPendingCollaborationSlot,
  shouldShowCollaborationRecapOnMessage,
} from "./collaboration-recap";
import {
  AgentMessageRenderSync,
  useAgentMessageRenderGeneration,
  useAgentMessageRenderSnapshot,
} from "./agent-message-render-sync";
import {
  resolveStepAssistantFlags,
} from "./step-assistant-state";
import { btnSecondaryClass, panelTitleClass } from "./ui-tokens";
import {
  buildDatasourceSettingsForType,
  summarizeDatasourceConnection,
} from "./datasource-metadata";
import { findCopilotChatScrollContainer } from "./chat-scroll";
import {
  setConversationScrollIntent,
  useChatAutoScrollMode,
} from "./conversation-branch-scroll";
import { useConversationBranchSnapshot } from "./conversation-branch-store";
import { resolveUserMessageBranchState } from "./conversation-branches";
import {
  getCollapsedWorkspaceRailCopy,
  getCollapsedWorkspacePreviewClassNames,
  getSessionListItemIconSlots,
  getWorkspaceResourceNavGroups,
  type WorkspaceResourceNavAction,
  type WorkspaceResourceNavGroup,
} from "./session-pane-ui";
import { useT } from "../../i18n/locale-context";
import {
  translateConfigField,
  translateConfigFieldOptions,
} from "../../i18n/config-labels";
import {
  getAgentRuntimeUrl,
  getBackendCapabilities,
  isResourcePanelSupported,
} from "../../lib/config-api";

const runtimeAgentId = "dataFoundry";
const sessionAgentIdPrefix = `${runtimeAgentId}:session:`;
const runtimeUrl = getAgentRuntimeUrl();

type CopilotSessionAgentRegistry = {
  getAgent: (agentId: string) => ({ threadId?: string } & Record<string, unknown>) | undefined;
  registerProxiedAgent: (params: { agentId: string; runtimeAgentId: string }) => unknown;
};

function dataTaskSessionAgentId(threadId: string): string {
  return `${sessionAgentIdPrefix}${encodeURIComponent(threadId)}`;
}

function threadIdFromDataTaskSessionAgentId(agentId: unknown): string | null {
  if (typeof agentId !== "string" || !agentId.startsWith(sessionAgentIdPrefix)) {
    return null;
  }
  try {
    return decodeURIComponent(agentId.slice(sessionAgentIdPrefix.length));
  } catch {
    return null;
  }
}

function reportDataFoundryRunError(
  error: unknown,
  threadId?: string | null,
  options?: { source?: "client" | "runtime" },
): void {
  const message = error instanceof Error ? error.message : String(error);
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(
    new CustomEvent("datafoundry-run-error", {
      detail: {
        message,
        threadId: threadId ?? null,
        source: options?.source ?? "runtime",
      },
    }),
  );
}

function useSessionAgentRegistry(threadIds: readonly string[]): boolean {
  const { copilotkit } = useCopilotKit();
  const threadKey = threadIds.join("\n");
  const [generation, setGeneration] = useState(0);

  useLayoutEffect(() => {
    const registry = copilotkit as unknown as CopilotSessionAgentRegistry;
    let registered = false;
    for (const threadId of threadIds) {
      const localAgentId = dataTaskSessionAgentId(threadId);
      const existing = registry.getAgent(localAgentId);
      if (existing) {
        existing.threadId = threadId;
        continue;
      }
      try {
        registry.registerProxiedAgent({ agentId: localAgentId, runtimeAgentId });
        const agent = registry.getAgent(localAgentId);
        if (agent) {
          agent.threadId = threadId;
        }
        registered = true;
      } catch (error) {
        if (!registry.getAgent(localAgentId)) {
          console.warn("[data-tasks] failed to register session agent", error);
        }
      }
    }
    if (registered) {
      setGeneration((current) => current + 1);
    }
  }, [copilotkit, threadKey]);

  return useMemo(() => {
    const registry = copilotkit as unknown as CopilotSessionAgentRegistry;
    return threadIds.every((threadId) => Boolean(registry.getAgent(dataTaskSessionAgentId(threadId))));
  }, [copilotkit, generation, threadKey]);
}

export type TaskSelection =
  | { type: "artifact"; id: string }
  | { type: "toolGroup"; id: string }
  | { type: "action"; id: string }
  | null;

export type WorkspaceConfigPanelKey = "db" | "kb" | "mcp" | "skill" | "llm";

const NEW_CONFIG_ITEM_ID = "__new__";

const DATASOURCE_CARD_GRID_CLASS =
  "grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),360px))]";

const CONFIG_CARD_PRIMARY_BUTTON_CLASS = "av-resource-action";

const CONFIG_DETAIL_MAX_WIDTH_CLASS = "max-w-3xl";

async function uploadChatDataFile(
  file: File,
  sessionId?: string | null,
): Promise<{ path: string; mimeType: string; size: number }> {
  return configApi.uploadChatFile(file, sessionId);
}

type PendingBusySubmit = {
  text: string;
  attachments: ReturnType<
    ReturnType<typeof useAttachments>["consumeAttachments"]
  >;
  forwardedProps: ReturnType<
    ReturnType<typeof useDataTaskChatInputBindings>["getRunForwardedProps"]
  >;
};

type SessionBusyDialogState = {
  activeRun: SessionActiveRunDto;
  pending: PendingBusySubmit;
};

function StableDataTaskChatInput({
  inputProps,
}: {
  inputProps: ComponentProps<typeof DataTaskChatInput>;
}) {
  const t = useT();
  const bindings = useDataTaskChatInputBindings();
  const { agent } = useAgent({ agentId: bindings.agentId });
  const { copilotkit } = useCopilotKit();
  const [queuedPrompts, setQueuedPrompts] = useState<QueuedChatPrompt[]>([]);
  const [draftText, setDraftText] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [remoteActiveRun, setRemoteActiveRun] = useState<SessionActiveRunDto | null>(null);
  const [sessionBusyDialog, setSessionBusyDialog] = useState<SessionBusyDialogState | null>(null);
  const [busyAction, setBusyAction] = useState<"idle" | "waiting" | "interrupting">("idle");
  const awaitingQueuedRunCompletionRef = useRef(false);
  const queuedRunSawActiveRef = useRef(false);

  const capabilities = useCallback(
    () => {
      if (!bindings.capabilitiesReady) {
        return { imageInput: false, fileUpload: false };
      }
      const caps = getBackendCapabilities();
      return {
        imageInput: caps["chat.imageInput"],
        fileUpload: caps["chat.fileUpload"],
      };
    },
    [bindings.capabilitiesReady],
  );
  const onUpload = useMemo(
    () =>
      createChatOnUpload({
        capabilities,
        readBase64: (file) => readFileAsBase64(file),
        uploadDataFile: (file) => uploadChatDataFile(file, bindings.activeThreadId),
      }),
    [bindings.activeThreadId, capabilities],
  );

  const attachmentsApi = useAttachments({
    config: {
      enabled: true,
      accept: CHAT_ATTACHMENT_ACCEPT,
      maxSize: CHAT_ATTACHMENT_MAX_BYTES,
      onUpload: onUpload as never,
      onUploadFailed: ({ message }) => {
        const error = new Error(message);
        setSubmitError(formatRunErrorMessage(message));
        reportDataFoundryRunError(error, bindings.activeThreadId, { source: "client" });
      },
    },
  });

  const reportRunError = useCallback((error: unknown) => {
    awaitingQueuedRunCompletionRef.current = false;
    queuedRunSawActiveRef.current = false;
    const message = error instanceof Error ? error.message : String(error);
    setSubmitError(formatRunErrorMessage(message));
    reportDataFoundryRunError(error, bindings.activeThreadId, { source: "client" });
  }, [bindings.activeThreadId]);

  const fetchForeignActiveRun = useCallback(async (): Promise<SessionActiveRunDto | null> => {
    const threadId = bindings.activeThreadId;
    if (!threadId) return null;
    const localRunActive =
      Boolean(agent?.isRunning) ||
      bindings.liveRunStatus === "running" ||
      bindings.liveRunStatus === "suspended";
    try {
      const response = await configApi.listSessions({ limit: 50 });
      const session = response.sessions.find(
        (item) => item.id === threadId || item.threadId === threadId,
      );
      const activeRun = session?.activeRun ?? null;
      if (isForeignSessionActiveRun(activeRun, bindings.liveRunRunId, localRunActive)) {
        return activeRun;
      }
      return null;
    } catch {
      return null;
    }
  }, [agent?.isRunning, bindings.activeThreadId, bindings.liveRunRunId, bindings.liveRunStatus]);

  const clearPerRunSelections = useCallback(() => {
    bindings.onClearPerRunMentions();
    bindings.onClearPerRunFileMentions();
    bindings.onClearEvidenceRefs();
    requestAnimationFrame(scheduleChatTextareaResize);
  }, [bindings]);

  const unlockOrReportActiveRunError = useCallback(
    async (error: unknown, pending?: PendingBusySubmit) => {
      const message = error instanceof Error ? error.message : String(error);
      const blockingRunId = parseAlreadyActiveRunId(message);
      if (!blockingRunId) {
        reportRunError(error);
        return;
      }

      const foreign = await fetchForeignActiveRun();
      if (foreign) {
        setRemoteActiveRun(foreign);
        if (pending) {
          setSessionBusyDialog({
            activeRun: foreign,
            pending,
          });
          setBusyAction("idle");
        }
        return;
      }

      // Metadata can retain queued/running/suspended after the worker died.
      // Cancel may 404 if the server already reclaimed the orphan — still retry once.
      try {
        await configApi.cancelRun(blockingRunId, "stale-active-run-unlock");
      } catch {
        // Ignore cancel failures; retry below if the lock is already gone.
      }
      setRemoteActiveRun(null);
      if (pending && agent) {
        // Message was already appended by the failed dispatch; only retry the run.
        agent.setState(buildAgentRunStatePatch(pending.forwardedProps, agent.state));
        void copilotkit
          .runAgent({ agent, forwardedProps: pending.forwardedProps })
          .catch(reportRunError);
        clearPerRunSelections();
        return;
      }
      reportRunError(error);
    },
    [agent, clearPerRunSelections, copilotkit, fetchForeignActiveRun, reportRunError],
  );

  const dispatchRun = useCallback(
    ({
      text,
      attachments,
      forwardedProps,
    }: {
      text: string;
      attachments: ReturnType<typeof attachmentsApi.consumeAttachments>;
      forwardedProps: ReturnType<typeof bindings.getRunForwardedProps>;
    }) => {
      const pending: PendingBusySubmit = { text, attachments, forwardedProps };
      invokeWithReportedError(() => {
        if (!agent) return;
        bindings.onUserMessageSubmitted(text);
        agent.setState(buildAgentRunStatePatch(forwardedProps, agent.state));
        if (attachments.length > 0) {
          const content = buildMessageContent(text, attachments);
          agent.addMessage({ id: createClientId("msg"), role: "user", content });
        } else {
          agent.addMessage({ id: createClientId("msg"), role: "user", content: text });
        }
        void copilotkit
          .runAgent({ agent, forwardedProps })
          .catch((error) => {
            void unlockOrReportActiveRunError(error, pending);
          });
      }, reportRunError);
    },
    [agent, bindings, copilotkit, reportRunError, unlockOrReportActiveRunError],
  );

  useEffect(() => {
    if (!bindings.stopActiveChatRunRef) {
      return;
    }
    bindings.stopActiveChatRunRef.current = inputProps.onStop;
  }, [bindings.stopActiveChatRunRef, inputProps.onStop]);

  useEffect(() => {
    const threadId = bindings.activeThreadId;
    setQueuedPrompts(loadQueuedChatPrompts(threadId));
    setSessionBusyDialog(null);
    setBusyAction("idle");
    setRemoteActiveRun(null);
    awaitingQueuedRunCompletionRef.current = false;
    queuedRunSawActiveRef.current = false;
  }, [bindings.activeThreadId]);

  useEffect(() => {
    persistQueuedChatPrompts(bindings.activeThreadId, queuedPrompts);
  }, [bindings.activeThreadId, queuedPrompts]);

  useEffect(() => {
    const threadId = bindings.activeThreadId;
    if (!threadId || !bindings.capabilitiesReady) {
      setRemoteActiveRun(null);
      return;
    }
    let cancelled = false;
    const refresh = async () => {
      const foreign = await fetchForeignActiveRun();
      if (!cancelled) {
        setRemoteActiveRun(foreign);
      }
    };
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    bindings.activeThreadId,
    bindings.capabilitiesReady,
    bindings.liveRunRunId,
    fetchForeignActiveRun,
    queuedPrompts.length,
  ]);

  const handleSubmitMessage = (value: string) => {
    setDraftText("");
    setSubmitError(null);
    invokeWithReportedError(() => {
      const forwardedProps = bindings.getRunForwardedProps();
      if (agent) {
        const blockReason = resolveSendBlockReason(
          bindings.workspaceConfig,
          bindings.activeLlmId,
          forwardedProps.datasourceId,
          t,
        );
        if (blockReason) {
          reportRunError(new Error(blockReason));
          return;
        }
      }
      const ready = attachmentsApi.consumeAttachments();
      if (agent) {
        const submitMode = resolveQueuedSubmitMode({
          agentIsRunning: Boolean(agent.isRunning),
          liveRunStatus: bindings.liveRunStatus,
        });
        if (submitMode === "queue") {
          setQueuedPrompts((current) => [
            ...current,
            createQueuedChatPrompt({
              id: createClientId("queue"),
              text: value,
              attachments: ready,
              forwardedProps,
              createdAt: Date.now(),
            }),
          ]);
          clearPerRunSelections();
          return;
        }

        void (async () => {
          const foreign = remoteActiveRun ?? (await fetchForeignActiveRun());
          if (foreign) {
            setRemoteActiveRun(foreign);
            setSessionBusyDialog({
              activeRun: foreign,
              pending: { text: value, attachments: ready, forwardedProps },
            });
            setBusyAction("idle");
            return;
          }
          dispatchRun({ text: value, attachments: ready, forwardedProps });
          clearPerRunSelections();
        })().catch(reportRunError);
        return;
      }
      inputProps.onSubmitMessage?.(value);
      clearPerRunSelections();
    }, reportRunError);
  };

  const handleBusyWait = useCallback(() => {
    if (!sessionBusyDialog) return;
    setBusyAction("waiting");
    setQueuedPrompts((current) => [
      ...current,
      createQueuedChatPrompt({
        id: createClientId("queue"),
        text: sessionBusyDialog.pending.text,
        attachments: sessionBusyDialog.pending.attachments,
        forwardedProps: sessionBusyDialog.pending.forwardedProps,
        createdAt: Date.now(),
      }),
    ]);
    setRemoteActiveRun(sessionBusyDialog.activeRun);
    setSessionBusyDialog(null);
    setBusyAction("idle");
    clearPerRunSelections();
  }, [clearPerRunSelections, sessionBusyDialog]);

  const handleBusyInterrupt = useCallback(() => {
    if (!sessionBusyDialog) return;
    const { activeRun, pending } = sessionBusyDialog;
    setBusyAction("interrupting");
    void (async () => {
      try {
        await configApi.cancelRun(activeRun.activeRunId, "user-requested-takeover");
        setRemoteActiveRun(null);
        setSessionBusyDialog(null);
        setBusyAction("idle");
        dispatchRun(pending);
        clearPerRunSelections();
      } catch (error) {
        setBusyAction("idle");
        reportRunError(error);
      }
    })();
  }, [clearPerRunSelections, dispatchRun, reportRunError, sessionBusyDialog]);

  const handleBusyDismiss = useCallback(() => {
    if (!sessionBusyDialog) return;
    setDraftText(sessionBusyDialog.pending.text);
    setSessionBusyDialog(null);
    setBusyAction("idle");
  }, [sessionBusyDialog]);

  const handleInputChange = useCallback(
    (value: string) => {
      setDraftText(value);
      if (submitError) setSubmitError(null);
      inputProps.onChange?.(value);
    },
    [inputProps, submitError],
  );
  const handleStop = useMemo(
    () =>
      createChatStopHandler({
        onCancelRun: bindings.onCancelRun,
        onStopFrontend: inputProps.onStop,
      }),
    [bindings.onCancelRun, inputProps.onStop],
  );

  useEffect(() => {
    if (!agent || queuedPrompts.length === 0) {
      return;
    }
    if (remoteActiveRun) {
      return;
    }
    const activeRun =
      Boolean(agent.isRunning) ||
      bindings.liveRunStatus === "running" ||
      bindings.liveRunStatus === "suspended";
    if (awaitingQueuedRunCompletionRef.current) {
      if (activeRun) {
        queuedRunSawActiveRef.current = true;
        return;
      }
      if (!queuedRunSawActiveRef.current) {
        return;
      }
      awaitingQueuedRunCompletionRef.current = false;
      queuedRunSawActiveRef.current = false;
    }
    if (activeRun) {
      return;
    }

    const next = takeNextQueuedChatPrompt(queuedPrompts);
    if (!next.prompt) return;
    awaitingQueuedRunCompletionRef.current = true;
    queuedRunSawActiveRef.current = false;
    setQueuedPrompts(next.queue);
    const runInput = queuedPromptToRunInput(next.prompt);
    dispatchRun(runInput);
  }, [agent, bindings.liveRunStatus, dispatchRun, queuedPrompts, remoteActiveRun]);

  const handleEditQueuedPrompt = useCallback((id: string, text: string) => {
    setQueuedPrompts((current) => editQueuedChatPrompt(current, id, text));
  }, []);

  const handleDeleteQueuedPrompt = useCallback((id: string) => {
    setQueuedPrompts((current) => deleteQueuedChatPrompt(current, id));
  }, []);

  const handleSendQueuedPromptNow = useCallback(
    (id: string) => {
      setQueuedPrompts((current) => markQueuedChatPromptInterrupting(current, id));
      void performChatRunCancellation({
        onCancelRun: bindings.onCancelRun,
        onStopFrontend: inputProps.onStop,
      });
    },
    [bindings.onCancelRun, inputProps.onStop],
  );

  const showStopControl = shouldShowRunningStopControl({
    agentIsRunning: Boolean(agent?.isRunning),
    liveRunStatus: bindings.liveRunStatus,
    draftText,
  });

  const sessionLockSlot = sessionBusyDialog ? (
    <SessionBusyPrompt
      activeRun={sessionBusyDialog.activeRun}
      busyAction={busyAction}
      onWait={handleBusyWait}
      onInterrupt={handleBusyInterrupt}
      onDismiss={handleBusyDismiss}
    />
  ) : remoteActiveRun && !showStopControl ? (
    <SessionRemoteBusyBanner activeRun={remoteActiveRun} />
  ) : null;

  return (
    <DataTaskChatInput
      {...inputProps}
      {...bindings}
      value={draftText}
      attachmentsApi={attachmentsApi}
      onChange={handleInputChange}
      onSubmitMessage={handleSubmitMessage}
      onStop={handleStop}
      isRunning={showStopControl}
      queuedPrompts={queuedPrompts}
      onEditQueuedPrompt={handleEditQueuedPrompt}
      onDeleteQueuedPrompt={handleDeleteQueuedPrompt}
      onSendQueuedPromptNow={handleSendQueuedPromptNow}
      submitError={submitError ?? bindings.liveRunErrorMessage}
      showDisclaimer={false}
      sessionLockSlot={sessionLockSlot}
    />
  );
}

// Credentials must never leave the browser through the AG-UI protocol.
// REST write paths submit credentials once; reads expose hasSecret only.
function activeLlmProfile(
  workspaceConfig: WorkspaceConfigStore,
  activeLlmId: string | null,
) {
  const enabled = getEnabledLlmItems(workspaceConfig);
  const item =
    enabled.find((entry) => entry.id === activeLlmId) ?? enabled[0] ?? null;
  if (!item) return null;
  const { apiKey, ...rest } = normalizeLlmSettings(item.settings);
  return {
    id: item.id,
    name: item.name,
    builtin: !!item.builtin,
    hasApiKey: Boolean(item.hasSecret) || apiKey.trim().length > 0,
    ...rest,
  };
}

function enabledSkillIds(workspaceConfig: WorkspaceConfigStore): string[] {
  return workspaceConfig.skill.map((item) => item.id);
}

const SECRET_SETTING_KEYS = [
  "apiKey",
  "api_key",
  "token",
  "secret",
  "password",
  "credentialsJson",
];

/**
 * Strips credential-like fields from every config item before the store is
 * embedded into AG-UI context. Secrets stay server-side via secretRef.
 */
function sanitizeWorkspaceConfig(
  workspaceConfig: WorkspaceConfigStore,
): WorkspaceConfigStore {
  const sanitizeItems = (
    items: WorkspaceConfigItem[],
    kind: WorkspaceConfigKind,
  ): WorkspaceConfigItem[] =>
    items.map((item) => {
      if (!item.settings) return item;
      const cleaned: Record<string, string> = {};
      for (const [key, value] of Object.entries(item.settings)) {
        if (SECRET_SETTING_KEYS.includes(key)) continue;
        if (
          kind === "skill" &&
          SKILL_PACKAGE_LOCAL_ONLY_KEYS.includes(
            key as (typeof SKILL_PACKAGE_LOCAL_ONLY_KEYS)[number],
          )
        ) {
          continue;
        }
        cleaned[key] = value;
      }
      if (kind === "skill") {
        cleaned.hasPackageContent = item.settings.packageContent?.trim()
          ? "true"
          : "false";
      }
      return { ...item, settings: cleaned };
    });
  return {
    db: sanitizeItems(workspaceConfig.db, "db"),
    kb: sanitizeItems(workspaceConfig.kb, "kb"),
    mcp: sanitizeItems(workspaceConfig.mcp, "mcp"),
    llm: sanitizeItems(workspaceConfig.llm, "llm"),
    skill: sanitizeItems(workspaceConfig.skill, "skill"),
  };
}

export function DataLab({ shell }: { shell: ComponentType<ShellProps> }) {
  const [copilotProperties, setCopilotProperties] = useState<Record<string, unknown>>(
    {},
  );
  const { authHeaders, scopeKey } = useDataTaskIdentity();

  useEffect(() => {
    setCopilotProperties({});
  }, [scopeKey]);

  return (
    <CopilotKit
      key={scopeKey}
      runtimeUrl={runtimeUrl}
      agent={runtimeAgentId}
      headers={() => authHeaders}
      useSingleEndpoint
      showDevConsole={false}
      enableInspector={false}
      properties={copilotProperties}
      onError={(event) => {
        const contextAgentId = (event as { context?: { agentId?: unknown } }).context?.agentId;
        const message =
          event instanceof Error
            ? event.message
            : String((event as { error?: unknown }).error ?? event);
        if (message.includes("Run ended without emitting a terminal event")) {
          return;
        }
        if (
          message.includes("data-workspace-metadata") &&
          message.includes("missing payload")
        ) {
          return;
        }
        console.error("[data-tasks]", event);
        window.dispatchEvent(
          new CustomEvent("datafoundry-run-error", {
            detail: {
              message,
              threadId: threadIdFromDataTaskSessionAgentId(contextAgentId),
            },
          }),
        );
      }}
    >
      <CollaborationResponsesProvider>
        <LiveRunProvider>
          <DataTaskWorkspace
            shell={shell}
            key={scopeKey}
            identityScopeKey={scopeKey}
            onCopilotPropertiesChange={setCopilotProperties}
          />
        </LiveRunProvider>
      </CollaborationResponsesProvider>
    </CopilotKit>
  );
}

// Scope the ordinary conversation to the read-only shop database, including follow-ups.
function tikTokChatConfig(store: WorkspaceConfigStore): ChatSession["config"] {
  return { disabled: {
    db: store.db.filter(item => item.id !== TK_DATASOURCE_ID).map(item => item.id),
    kb: store.kb.map(item => item.id),
    mcp: store.mcp.map(item => item.id),
    skill: [],
  } };
}

function DataTaskWorkspace({
  shell: Shell,
  identityScopeKey,
  onCopilotPropertiesChange,
}: {
  shell: ComponentType<ShellProps>;
  identityScopeKey: string;
  onCopilotPropertiesChange: (properties: Record<string, unknown>) => void;
}) {
  const t = useT();
  const defaultSessionTitle = t("session.defaultTitle");
  const {
    workspaceConfig,
    runDefaults,
    datasourceTypes,
    loading: workspaceLoading,
    capabilitiesReady,
    error: workspaceError,
    createItem,
    updateItem,
    deleteItem,
    testItem,
    introspectDatasource,
    reindexKnowledgeBase,
    uploadKnowledgeFile,
    listKnowledgeFiles,
    deleteKnowledgeFile,
    reindexKnowledgeFile,
    replaceSkillPackage,
    validateSkill,
    pollJob,
    cancelJob,
  } = useWorkspaceConfigApi();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const operations = useOperationsNavigation(identityScopeKey, useCallback((record) => {
    setSessions(current => {
      const existing = current.find(item => item.threadId === record.sessionId);
      return mergeServerChatSessions(current, [{
        id: record.sessionId, title: existing?.titleSource === "user" ? existing.title : record.title,
        titleSource: existing?.titleSource === "user" ? "user" : "llm",
        taskTemplate: "platform-ops-demo", updatedAt: record.updatedAt, lastMessageAt: record.updatedAt,
      }]);
    });
  }, []));
  const closeOperations = operations.close;
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [selection, setSelection] = useState<TaskSelection>(null);
  const [isTraceOpen, setIsTraceOpen] = useState(false);
  const [userSidebarCollapsed, setUserSidebarCollapsed] = useState(false);
  const [configPanel, setConfigPanel] = useState<WorkspaceConfigPanelKey | null>(
    null,
  );
  const [workspaceFilesPanelOpen, setWorkspaceFilesPanelOpen] = useState(false);
  const [xhsWorkbenchOpen, setXhsWorkbenchOpen] = useState(false);
  const [focusedRectification, setFocusedRectification] = useState<{ taskId: string; simulation: boolean }>();
  const [workspaceFileAssets, setWorkspaceFileAssets] = useState<FileAssetRefDto[]>([]);
  const localFileInput = useRef<HTMLInputElement>(null);
  const [localFileError, setLocalFileError] = useState<{ sessionId: string; message: string }>();
  const [promotedArtifactIds, setPromotedArtifactIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [activeLlmId, setActiveLlmId] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<JobDto | null>(null);
  const [configActionError, setConfigActionError] = useState<string | null>(null);
  const [sessionSyncError, setSessionSyncError] = useState<string | null>(null);
  const [runCancelBusy, setRunCancelBusy] = useState(false);
  // Layer-2 per-run override (data-tasks-workbench-design.md): `@`-selected capabilities for the next
  // run only. Cleared after each send so it never mutates workspace defaults.
  const [perRunSelection, setPerRunSelection] = useState<PerRunSelection>(
    emptyPerRunSelection,
  );
  const [perRunFiles, setPerRunFiles] = useState<PerRunFileSelection>(
    emptyPerRunFileSelection,
  );
  const [selectedEvidenceRefs, setSelectedEvidenceRefs] = useState<EvidenceRef[]>([]);
  const [draftPromptRequest, setDraftPromptRequest] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const consumeDraftPromptRequest = useCallback((id: number) => {
    setDraftPromptRequest((current) => (current?.id === id ? null : current));
  }, []);
  const clearDraftPromptRequest = useCallback(() => {
    setDraftPromptRequest(null);
  }, []);
  const [pendingBranchRun, setPendingBranchRun] = useState<PendingBranchRun | null>(null);
  const [pendingCheckpointResume, setPendingCheckpointResume] =
    useState<PendingCheckpointResume | null>(null);
  const stopActiveChatRunRef = useRef<(() => void) | undefined>(undefined);
  const [chatColumnWidth, setChatColumnWidth] = useState(1280);
  const [layoutHydrated, setLayoutHydrated] = useState(false);

  const activeSession = sessions.find(session => session.id === activeSessionId && isTaskThread(session))
    ?? sessions.find(isTaskThread) ?? null;
  const activeThreadId = activeSession?.threadId;
  const {
    current: filePreview,
    openTabs: openFileTabs,
    activate: activateFileTab,
    closeTab: closeFileTab,
    setSidebarOpen: setFileSidebarOpen,
    clearSession: clearSessionFilePreview,
  } = useFilePreviewTabs(activeThreadId);

  useEffect(() => {
    setLayoutHydrated(true);
  }, []);

  const togglePerRunMentionItem = useCallback(
    (kind: PerRunMentionKind, id: string) => {
      setPerRunSelection((current) => togglePerRunMention(current, kind, id));
    },
    [],
  );
  const removePerRunMentionItem = useCallback(
    (kind: PerRunMentionKind, id: string) => {
      setPerRunSelection((current) => removePerRunMention(current, kind, id));
    },
    [],
  );
  const clearPerRunMentions = useCallback(
    () => setPerRunSelection(emptyPerRunSelection()),
    [],
  );
  const togglePerRunFileMentionItem = useCallback((resource: FileMentionResource) => {
    setPerRunFiles((current) => togglePerRunFileMention(current, resource));
  }, []);
  const removePerRunFileMentionItem = useCallback((resource: FileMentionResource) => {
    setPerRunFiles((current) => removePerRunFileMention(current, resource));
  }, []);
  const clearPerRunFileMentions = useCallback(
    () => setPerRunFiles(emptyPerRunFileSelection()),
    [],
  );
  const addSelectedEvidenceRef = useCallback((ref: EvidenceRef) => {
    setSelectedEvidenceRefs((current) => uniqueEvidenceRefs([...current, ref]));
  }, []);
  const removeSelectedEvidenceRef = useCallback((id: string) => {
    setSelectedEvidenceRefs((current) => removeEvidenceRef(current, id));
  }, []);
  const clearSelectedEvidenceRefs = useCallback(() => {
    setSelectedEvidenceRefs([]);
  }, []);

  const layoutEnabled = !configPanel && !xhsWorkbenchOpen;
  const filePreviewBlocked = !layoutEnabled || Boolean(operations.location);
  const showFilePreview = !filePreviewBlocked && filePreview.isOpen;
  const {
    containerRef: gridRef,
    viewportWidth: workspaceViewportWidth,
    isViewportResizing,
  } = useWorkspaceViewportWidth(layoutEnabled);

  const {
    width: leftPanelWidth,
    isResizing: isLeftPanelResizing,
    onResizeStart: onLeftPanelResizeStart,
    resetWidth: resetLeftPanelWidth,
  } = useLeftPanelResize({
    enabled: layoutEnabled && !userSidebarCollapsed,
  });

  // Cap the right panel drag to what still fits *alongside the current left
  // sidebar* (chat squeezed to its minimum). This prevents widening it into the
  // responsive "close right first" path that made it vanish and reopen as a
  // floating drawer.
  // Viewport-derived upper bound: the right panel may grow until the chat column
  // reaches its absolute minimum, keeping that minimum constant across sizes.
  const rightPanelDockableMaxWidth = maxDockableRightPanelWidth(
    workspaceViewportWidth,
    getLeftPanelWidth(userSidebarCollapsed, leftPanelWidth),
  );
  const {
    width: rightPanelWidth,
    isResizing: isRightPanelResizing,
    onResizeStart: onRightPanelResizeStart,
    resetWidth: resetRightPanelWidth,
  } = usePanelResize({
    enabled: layoutEnabled,
    maxWidth: rightPanelDockableMaxWidth,
  });

  const {
    sidebarCollapsed,
    rightPanelOpen,
    isAutoLayout,
  } = useWorkspaceResponsiveLayout({
    viewportWidth: workspaceViewportWidth,
    userSidebarCollapsed,
    userRightPanelOpen: showFilePreview,
    rightPanelWidth,
    leftPanelWidth,
    enabled: layoutEnabled && layoutHydrated,
  });

  useEffect(() => {
    if (workspaceViewportWidth > 0) {
      setChatColumnWidth(workspaceViewportWidth);
    }
  }, [workspaceViewportWidth]);

  const toggleSidebar = useCallback(() => setUserSidebarCollapsed(!sidebarCollapsed), [sidebarCollapsed]);

  const openConfigPanel = useCallback((panel: WorkspaceConfigPanelKey) => {
    setWorkspaceFilesPanelOpen(false);
    closeOperations();
    setXhsWorkbenchOpen(false);
    setConfigPanel((current) => (current === panel ? null : panel));
  }, []);

  const openWorkspaceFilesPanel = useCallback(() => {
    setConfigPanel(null);
    closeOperations();
    setXhsWorkbenchOpen(false);
    setWorkspaceFilesPanelOpen((open) => !open);
  }, []);

  const closeWorkspaceFilesPanel = useCallback(() => {
    setWorkspaceFilesPanelOpen(false);
  }, []);

  const openXhsWorkbench = useCallback(() => {
    setConfigPanel(null);
    setWorkspaceFilesPanelOpen(false);
    setFocusedRectification(undefined);
    closeOperations();
    setXhsWorkbenchOpen((open) => !open);
  }, []);

  const openXhsRectification = (taskId: string, simulation = false) => {
    setConfigPanel(null);
    setWorkspaceFilesPanelOpen(false);
    setFileSidebarOpen(false);
    setFocusedRectification({ taskId, simulation });
    closeOperations();
    setXhsWorkbenchOpen(true);
  };

  const closeXhsWorkbench = useCallback(() => {
    closeOperations();
    setXhsWorkbenchOpen(false);
  }, []);

  useEffect(() => {
    const stored = loadChatSessions(identityScopeKey);
    const initial = stored.find(isTaskThread);
    if (initial) {
      setSessions(stored);
      setActiveSessionId(initial.id);
      return;
    }
    const first = createChatSession(defaultSessionTitle);
    setSessions([first, ...stored]);
    setActiveSessionId(first.id);
  }, [defaultSessionTitle, identityScopeKey]);

  useEffect(() => {
    let cancelled = false;
    async function loadHistory() {
      const sessions: Awaited<ReturnType<typeof configApi.listSessions>>["sessions"] = [];
      let cursor: string | undefined;
      do {
        const page = await configApi.listSessions({ limit: 100, cursor });
        if (cancelled) break;
        sessions.push(...page.sessions);
        cursor = page.nextCursor;
      } while (cursor);
      return { sessions };
    }
    void loadHistory()
      .then((response) => {
        if (cancelled) return;
        setHistoryReady(true);
        if (response.sessions.length === 0) {
          setSessions((current) => {
            if (current.length > 0) return current;
            const first = createChatSession(defaultSessionTitle);
            setActiveSessionId(first.id);
            return [first];
          });
          setSessionSyncError(null);
          return;
        }
        setSessions((current) => {
          const merged = mergeServerChatSessions(current, response.sessions);
          if (!merged.some(isTaskThread)) merged.push(createChatSession(defaultSessionTitle));
          setActiveSessionId((active) => {
            if (active && merged.some((session) => isTaskThread(session) && session.id === active)) return active;
            return merged.find(isTaskThread)?.id ?? null;
          });
          return merged;
        });
        setSessionSyncError(null);
      })
      .catch((error) => {
        if (!cancelled) {
          setSessionSyncError(error instanceof Error ? error.message : "Failed to load server sessions");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [defaultSessionTitle, identityScopeKey]);

  useEffect(() => {
    if (sessions.length > 0) persistChatSessions(sessions, identityScopeKey);
  }, [identityScopeKey, sessions]);

  useEffect(() => {
    if (workspaceLoading) return;
    const enabled = getEnabledLlmItems(workspaceConfig);
    const fallback = loadActiveLlmId(workspaceConfig, identityScopeKey, runDefaults?.activeLlmProfileId);
    const resolved = resolveActiveLlmProfileId(enabled, activeLlmId, fallback);
    if (resolved !== activeLlmId) {
      setActiveLlmId(resolved);
    }
  }, [workspaceConfig.llm, activeLlmId, runDefaults, workspaceLoading, workspaceConfig, identityScopeKey]);

  useEffect(() => {
    if (activeLlmId) persistActiveLlmId(activeLlmId, identityScopeKey);
  }, [activeLlmId, identityScopeKey]);

  const saveConfigItem = useCallback(
    async (kind: WorkspaceConfigKind, item: WorkspaceConfigItem) => {
      setConfigActionError(null);
      try {
        return await updateItem(kind, item);
      } catch (error) {
        setConfigActionError(
          error instanceof Error ? error.message : "Failed to save configuration",
        );
        throw error;
      }
    },
    [updateItem],
  );

  const addConfigItem = useCallback(
    async (
      kind: WorkspaceConfigKind,
      payload: {
        name: string;
        description: string;
        enabled?: boolean;
        settings?: Record<string, string>;
      },
      skillFile?: File,
    ) => {
      const created = createWorkspaceConfigItem(
        kind,
        payload.name,
        payload.description,
      );
      if (payload.enabled !== undefined) created.enabled = payload.enabled;
      if (payload.settings) {
        created.settings = { ...created.settings, ...payload.settings };
      }
      setConfigActionError(null);
      try {
        const createdId = await createItem(kind, created, skillFile);
        if (kind === "llm") {
          setActiveLlmId(createdId);
        }
        return createdId;
      } catch (error) {
        setConfigActionError(
          error instanceof Error ? error.message : "Failed to create configuration",
        );
        throw error;
      }
    },
    [createItem],
  );

  const activeAgentId = activeThreadId ? dataTaskSessionAgentId(activeThreadId) : runtimeAgentId;
  const monitor = useTikTokIncident(identityScopeKey, { location: operations.location, open: openOperations });
  const chatThreads = useMemo(() => getDataChatHistory(sessions), [sessions]);
  // An empty local draft needs a thread for the composer, but isn't a recent task yet.
  const dataChatHistory = useMemo(() => {
    const history = chatThreads.filter(s => s.lastMessageAt != null || s.titleSource !== "default"
      || s.taskTemplate || s.pinned || s.title !== defaultSessionTitle);
    return monitor?.session ? sortChatSessions([monitor.session, ...history]) : history;
  }, [chatThreads, defaultSessionTitle, monitor?.session]);
  const sessionThreadIds = useMemo(() => chatThreads.map((session) => session.threadId), [chatThreads]);
  const sessionAgentsReady = useSessionAgentRegistry(sessionThreadIds);
  const activeDatasourceId = resolveActiveDatasourceId(
    workspaceConfig,
    activeSession,
    perRunSelection,
    runDefaults?.activeDatasourceId,
  );

  const enabledLlmOptions = useMemo(
    () => getEnabledLlmItems(workspaceConfig),
    [workspaceConfig],
  );

  const mentionResources = useMemo(
    () => buildMentionResources(workspaceConfig, activeSession),
    [workspaceConfig, activeSession],
  );
  const workspaceFileMentionResources = useMemo(
    () => filterWorkspaceAssetFiles(workspaceFileAssets).map(fileMentionFromWorkspaceAsset),
    [workspaceFileAssets],
  );

  const { liveRun, sessionUsage, runningThreadIds } = useLiveRun(activeThreadId);
  const sessionLabel = activeSession?.titleSource === "default" || activeSession?.title === t("session.defaultTitle")
    ? undefined
    : activeSession?.title;
  const visibleArtifacts = useMemo(
    () => presentArtifacts(liveRun.artifacts, sessionLabel, t("filePreview.queryResult")),
    [liveRun.artifacts, sessionLabel, t],
  );
  const displayRun = useMemo(
    () => visibleArtifacts === liveRun.artifacts ? liveRun : { ...liveRun, artifacts: visibleArtifacts },
    [liveRun, visibleArtifacts],
  );
  const { isThreadRestored, setThreadRestoring } = useConversationRestoreGate();
  const agentRenderSnapshot = useAgentMessageRenderSnapshot();
  const sessionStartedHints = useMemo<SessionStartedHints>(
    () => ({
      runCount: sessionUsage.runCount,
      messageCount: agentRenderSnapshot.messageCount,
      hasRunHistory: (liveRun.runHistory?.length ?? 0) > 0,
    }),
    [
      agentRenderSnapshot.messageCount,
      liveRun.runHistory?.length,
      sessionUsage.runCount,
    ],
  );

  const toggleSessionResourceItem = useCallback(
    (kind: PerRunMentionKind, id: string) => {
      if (!activeSessionId) return;
      const session = sessions.find((item) => item.id === activeSessionId) ?? null;
      if (isSessionResourceKindLocked(session, kind, sessionStartedHints)) {
        return;
      }
      setSessions((current) =>
        current.map((session) =>
          session.id === activeSessionId
            ? toggleSessionResource(session, kind, id)
            : session,
        ),
      );
    },
    [activeSessionId, sessionStartedHints, sessions],
  );

  // Drop @ picks for resources removed from workspace or disabled in session.
  useEffect(() => {
    setPerRunSelection((current) =>
      prunePerRunSelection(workspaceConfig, activeSession, current),
    );
  }, [workspaceConfig, activeSession]);
  useEffect(() => {
    if (!capabilitiesReady || !hasCapability("conversation.title")) return;
    const sessionTitle = liveRun.sessionTitle;
    if (!sessionTitle) return;
    setSessions((current) =>
      applyAutoTitle(current, sessionTitle.sessionId, sessionTitle.title, "llm"),
    );
  }, [capabilitiesReady, liveRun.sessionTitle]);
  const refreshWorkspaceFileAssets = useCallback(async () => {
    if (!capabilitiesReady || !hasCapability("files")) {
      setWorkspaceFileAssets([]);
      return;
    }
    const response = await configApi.listWorkspaceFiles({
      scope: "workspace",
      origin: ["uploaded", "saved"],
    });
    setWorkspaceFileAssets(filterWorkspaceAssetFiles(response.files ?? []));
  }, [capabilitiesReady]);
  useEffect(() => {
    if (!capabilitiesReady || !hasCapability("files")) {
      setWorkspaceFileAssets([]);
      return;
    }
    let cancelled = false;
    void refreshWorkspaceFileAssets()
      .then(() => {
        if (!cancelled) {
          // refreshWorkspaceFileAssets already updated state.
        }
      })
      .catch(() => {
        if (!cancelled) setWorkspaceFileAssets([]);
      });
    return () => {
      cancelled = true;
    };
  }, [capabilitiesReady, refreshWorkspaceFileAssets]);
  const sessionArtifactFileMentionResources = useMemo(
    () => visibleArtifacts.map(fileMentionFromArtifact).filter((file): file is FileMentionResource => Boolean(file)),
    [visibleArtifacts],
  );
  const fileMentionResources = useMemo(
    () => [...sessionArtifactFileMentionResources, ...workspaceFileMentionResources],
    [sessionArtifactFileMentionResources, workspaceFileMentionResources],
  );

  const backendToolPhases = useMemo(
    () => buildBackendToolPhaseMap(liveRun.toolCalls),
    [liveRun.toolCalls],
  );
  const backendToolRuntime = useMemo(
    () => ({
      phases: backendToolPhases,
      results: buildBackendToolResultMap(liveRun.toolCalls),
    }),
    [backendToolPhases, liveRun.toolCalls],
  );

  const cancelCurrentRun = useCallback(async () => {
    if (!liveRun.runId) {
      return;
    }
    const cancellable =
      liveRun.runStatus === "running" ||
      liveRun.runStatus === "suspended";
    if (!cancellable) {
      return;
    }
    setRunCancelBusy(true);
    setConfigActionError(null);
    try {
      await configApi.cancelRun(liveRun.runId, "user-requested");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to cancel run";
      setConfigActionError(message);
      throw error instanceof Error ? error : new Error(message);
    } finally {
      setRunCancelBusy(false);
    }
  }, [liveRun.runId, liveRun.runStatus]);

  const stopActiveRun = useCallback(async () => {
    await performChatRunCancellation({
      onCancelRun: cancelCurrentRun,
      onStopFrontend: () => stopActiveChatRunRef.current?.(),
      throwOnCancelFailure: true,
    });
  }, [cancelCurrentRun]);

  useEffect(() => {
    if (pendingBranchRun && activeThreadId && pendingBranchRun.sessionId !== activeThreadId) {
      setPendingBranchRun(null);
    }
  }, [activeThreadId, pendingBranchRun]);

  const createSession = useCallback(() => {
    const next = createChatSession(defaultSessionTitle);
    setSessions((current) => sortChatSessions([next, ...current]));
    setActiveSessionId(next.id);
    setSelection(null);
    setConfigPanel(null);
    setWorkspaceFilesPanelOpen(false);
    closeOperations();
    setXhsWorkbenchOpen(false);
    setDraftPromptRequest(current => ({ id: (current?.id ?? 0) + 1, text: "" }));
  }, [closeOperations, defaultSessionTitle]);

  const renameSession = useCallback((sessionId: string, title: string) => {
    setSessions((current) => renameChatSession(current, sessionId, title));
    void configApi.patchSessionTitle(sessionId, title)
      .then((updated) => {
        setSessions((current) =>
          current.map((session) => {
            if (session.id !== sessionId && session.threadId !== sessionId) return session;
            const server = serverSessionDtoToChatSession({
              id: session.id,
              threadId: session.threadId,
              title: updated.title,
              titleSource: updated.titleSource,
              updatedAt: updated.updatedAt,
            });
            return {
              ...session,
              title: server.title,
              titleSource: server.titleSource,
              updatedAt: server.updatedAt,
            };
          }),
        );
        setSessionSyncError(null);
      })
      .catch((error) => {
        setSessionSyncError(error instanceof Error ? error.message : "Failed to sync session rename");
      });
  }, []);

  const switchConversationBranch = useCallback((
    sessionId: string,
    options?: { preserveScroll?: boolean },
  ) => {
    if (options?.preserveScroll) {
      const scrollTop = findCopilotChatScrollContainer()?.scrollTop ?? 0;
      setConversationScrollIntent({ kind: "preserve", scrollTop });
    } else {
      setConversationScrollIntent({ kind: "bottom" });
    }
    setActiveSessionId(sessionId);
    setSelection(null);
    setIsTraceOpen(false);
    setConfigPanel(null);
    setWorkspaceFilesPanelOpen(false);
    closeOperations();
    setXhsWorkbenchOpen(false);
    clearDraftPromptRequest();
  }, [clearDraftPromptRequest]);

  const createBranchRewrite = useCallback(async ({ runId, text }: BranchRewriteRequest) => {
    if (!activeThreadId) return;
    const created = await configApi.createSessionBranch(activeThreadId, { runId });
    const branchSession = serverSessionDtoToChatSession(created.session);
    setSessions((current) => {
      const withoutDuplicate = current.filter((session) => session.id !== branchSession.id);
      return sortChatSessions([branchSession, ...withoutDuplicate]);
    });
    setPendingBranchRun({ sessionId: branchSession.threadId, text });
    switchConversationBranch(branchSession.id);
  }, [activeThreadId, switchConversationBranch]);

  const createCheckpointBranch = useCallback(async (checkpointId: string) => {
    if (!activeThreadId) return;
    const created = await configApi.createSessionBranch(activeThreadId, { checkpointId });
    const branchSession = serverSessionDtoToChatSession(created.session);
    setSessions((current) => {
      const withoutDuplicate = current.filter((session) => session.id !== branchSession.id);
      return sortChatSessions([branchSession, ...withoutDuplicate]);
    });
    setPendingCheckpointResume({ sessionId: branchSession.threadId, checkpointId });
    switchConversationBranch(branchSession.id);
    setDraftPromptRequest((current) => ({
      id: (current?.id ?? 0) + 1,
      text: "",
    }));
  }, [activeThreadId, switchConversationBranch]);

  const deleteSession = useCallback(
    (sessionId: string) => {
      const target = sessions.find((session) => session.id === sessionId);
      const serverSessionId = target?.threadId ?? sessionId;
      if (serverSessionId === operations.location?.sessionId) closeOperations();
      if (activeSessionId === sessionId) setXhsWorkbenchOpen(false);
      let previousSessions: ChatSession[] | null = null;
      let previousActiveSessionId: string | null = activeSessionId;

      setSessions((current) => {
        previousSessions = current;
        const next = deleteChatSession(current, sessionId);
        if (!next.some(isTaskThread)) {
          const fallback = createChatSession(defaultSessionTitle);
          setActiveSessionId(fallback.id);
          return [fallback,...next];
        }
        if (activeSessionId === sessionId) {
          setActiveSessionId(next.find(isTaskThread)?.id ?? null);
        }
        return next;
      });
      setSelection(null);

      void configApi.deleteSession(serverSessionId)
        .then((result) => {
          const deletedIds = new Set(result.deletedSessionIds ?? [serverSessionId]);
          deletedIds.forEach(clearSessionFilePreview);
          setSessions((current) => {
            const filtered = current.filter(
              (session) => !deletedIds.has(session.id) && !deletedIds.has(session.threadId),
            );
            if (filtered.length === current.length) return current;
            if (!filtered.some(isTaskThread)) {
              const fallback = createChatSession(defaultSessionTitle);
              setActiveSessionId(fallback.id);
              return [fallback,...filtered];
            }
            setActiveSessionId((active) => {
              if (active && filtered.some((session) => isTaskThread(session) && session.id === active)) return active;
              return filtered.find(isTaskThread)?.id ?? null;
            });
            return filtered;
          });
          setSessionSyncError(null);
        })
        .catch((error) => {
          if (error instanceof ConfigApiError && error.status === 404) {
            setSessionSyncError(null);
            return;
          }
          if (previousSessions) {
            setSessions(previousSessions);
            setActiveSessionId(previousActiveSessionId);
          }
          setSessionSyncError(
            error instanceof Error ? error.message : "Failed to delete session on server",
          );
        });
    },
    [activeSessionId, clearSessionFilePreview, defaultSessionTitle, sessions, operations.location?.sessionId, closeOperations],
  );

  const togglePinSession = useCallback((sessionId: string) => {
    setSessions((current) => {
      const next = sortChatSessions(togglePinChatSession(current, sessionId));
      const pinned = next.find((session) => session.id === sessionId)?.pinned;
      if (pinned) {
        requestAnimationFrame(() => {
          document
            .getElementById(`session-item-${sessionId}`)
            ?.scrollIntoView({ block: "nearest" });
        });
      }
      return next;
    });
  }, []);

  const applyFirstUserMessageTitle = useCallback((text: string) => {
    if (!activeSessionId) return;
    const now = Date.now();
    setSessions((current) =>
      current.map((session) => {
        if (session.id !== activeSessionId) return session;
        const titled =
          session.titleSource === "default"
            ? applyAutoTitle(
                [session],
                activeSessionId,
                deriveSnippetTitle(text),
                "auto-snippet",
              )[0]!
            : session;
        return {
          ...titled,
          lastMessageAt: now,
          updatedAt: now,
        };
      }),
    );
  }, [activeSessionId]);

  const handleUserMessageSubmitted = useCallback((text: string) => {
    applyFirstUserMessageTitle(text);
    setPendingCheckpointResume((current) =>
      current?.sessionId === activeThreadId ? null : current,
    );
  }, [activeThreadId, applyFirstUserMessageTitle]);

  const agentContext = useMemo<JsonSerializable>(
    () =>
      JSON.parse(
        JSON.stringify({
          activeSession: activeSession
            ? { id: activeSession.id, title: activeSession.title }
            : null,
          ...(activeDatasourceId ? { datasourceId: activeDatasourceId } : {}),
          enabledSkillIds: enabledSkillIds(workspaceConfig),
          activeLlmId,
          activeLlm: activeLlmProfile(workspaceConfig, activeLlmId),
          workspaceConfig: sanitizeWorkspaceConfig(workspaceConfig),
          liveRun: {
            runStatus: liveRun.runStatus,
            plan: liveRun.plan,
            audits: liveRun.audits,
            artifacts: liveRun.artifacts,
          },
          selection,
        }),
      ) as JsonSerializable,
    [activeSession, activeDatasourceId, activeLlmId, liveRun, selection, workspaceConfig],
  );


  const runConfigPayload = useMemo(
    () =>
      buildRunConfig(workspaceConfig, {
        activeLlmId,
        defaultDatasourceId: runDefaults?.activeDatasourceId,
        session: activeSession,
        perRunSelection,
        perRunFiles,
        evidenceRefs: selectedEvidenceRefs,
      }),
    [
      activeLlmId,
      activeSession,
      perRunFiles,
      perRunSelection,
      runDefaults?.activeDatasourceId,
      selectedEvidenceRefs,
      workspaceConfig,
    ],
  );

  const activeCheckpointResumeId =
    pendingCheckpointResume && pendingCheckpointResume.sessionId === activeThreadId
      ? pendingCheckpointResume.checkpointId
      : undefined;

  const runForwardedProps = useMemo(
    () => buildRunForwardedProps(activeDatasourceId, runConfigPayload, activeCheckpointResumeId),
    [activeCheckpointResumeId, activeDatasourceId, runConfigPayload],
  );

  const runConfigInputsRef = useRef({
    workspaceConfig,
    activeLlmId,
    activeSession,
    perRunSelection,
    perRunFiles,
    selectedEvidenceRefs,
    activeDatasourceId,
    runDefaultsActiveDatasourceId: runDefaults?.activeDatasourceId,
    activeThreadId,
    pendingCheckpointResume,
  });
  runConfigInputsRef.current = {
    workspaceConfig,
    activeLlmId,
    activeSession,
    perRunSelection,
    perRunFiles,
    selectedEvidenceRefs,
    activeDatasourceId,
    runDefaultsActiveDatasourceId: runDefaults?.activeDatasourceId,
    activeThreadId,
    pendingCheckpointResume,
  };

  const getRunForwardedProps = useCallback(() => {
    const inputs = runConfigInputsRef.current;
    const runConfig = buildRunConfig(inputs.workspaceConfig, {
      activeLlmId: inputs.activeLlmId,
      defaultDatasourceId: inputs.runDefaultsActiveDatasourceId,
      session: inputs.activeSession,
      perRunSelection: inputs.perRunSelection,
      perRunFiles: inputs.perRunFiles,
      evidenceRefs: inputs.selectedEvidenceRefs,
    });
    const checkpointId =
      inputs.pendingCheckpointResume && inputs.pendingCheckpointResume.sessionId === inputs.activeThreadId
        ? inputs.pendingCheckpointResume.checkpointId
        : undefined;
    return buildRunForwardedProps(inputs.activeDatasourceId, runConfig, checkpointId);
  }, []);

  useLayoutEffect(() => {
    onCopilotPropertiesChange(runForwardedProps);
  }, [onCopilotPropertiesChange, runForwardedProps]);

  // Kept for CopilotKit forwardedProps compatibility; backend also consumes
  // `run_config` via effectiveRunConfig merge.
  useAgentContext({
    description: "datasource_id",
    value: activeDatasourceId ?? "",
  });
  // Forward-compatible single run config (config-management-api.md §5).
  // Backend merges this with workspace defaults into effectiveRunConfig.
  useAgentContext({
    description: "run_config",
    value: runConfigPayload,
  });
  // General workspace state for debugging / richer context (secrets stripped).
  useAgentContext({
    description: "Current data task workspace state",
    value: agentContext,
  });

  const chatInputBindings = useMemo(
    () => ({
      activeLlmId,
      llmOptions: enabledLlmOptions,
      onActiveLlmChange: setActiveLlmId,
      onOpenLlmConfig: () => openConfigPanel("llm"),
      mentionResources,
      perRunSelection,
      onTogglePerRunMention: togglePerRunMentionItem,
      onRemovePerRunMention: removePerRunMentionItem,
      onClearPerRunMentions: clearPerRunMentions,
      fileMentionResources,
      perRunFiles,
      onTogglePerRunFileMention: togglePerRunFileMentionItem,
      onRemovePerRunFileMention: removePerRunFileMentionItem,
      onClearPerRunFileMentions: clearPerRunFileMentions,
      selectedEvidenceRefs,
      onRemoveEvidenceRef: removeSelectedEvidenceRef,
      onClearEvidenceRefs: clearSelectedEvidenceRefs,
      workspaceConfig,
      activeSession,
      sessionStartedHints,
      onToggleSessionResource: toggleSessionResourceItem,
      draftPromptRequest,
      onDraftPromptConsumed: consumeDraftPromptRequest,
      chatColumnWidth,
      agentId: activeAgentId,
      activeThreadId: activeThreadId ?? null,
      capabilitiesReady,
      onUserMessageSubmitted: handleUserMessageSubmitted,
      liveRunStatus: liveRun.runStatus,
      liveRunRunId: liveRun.runId ?? null,
      liveRunErrorMessage: liveRun.errorMessage ?? null,
      onCancelRun: cancelCurrentRun,
      stopActiveRun,
      stopActiveChatRunRef,
      cancelRunBusy: runCancelBusy,
      getRunForwardedProps,
    }),
    [
      activeLlmId,
      activeAgentId,
      activeSession,
      activeThreadId,
      capabilitiesReady,
      draftPromptRequest,
      consumeDraftPromptRequest,
      handleUserMessageSubmitted,
      cancelCurrentRun,
      stopActiveRun,
      chatColumnWidth,
      enabledLlmOptions,
      openConfigPanel,
      mentionResources,
      perRunSelection,
      perRunFiles,
      fileMentionResources,
      togglePerRunMentionItem,
      removePerRunMentionItem,
      clearPerRunMentions,
      togglePerRunFileMentionItem,
      removePerRunFileMentionItem,
      clearPerRunFileMentions,
      selectedEvidenceRefs,
      removeSelectedEvidenceRef,
      clearSelectedEvidenceRefs,
      toggleSessionResourceItem,
      sessionStartedHints,
      workspaceConfig,
      liveRun.errorMessage,
      liveRun.runId,
      liveRun.runStatus,
      runCancelBusy,
      getRunForwardedProps,
    ],
  );

  const conversationBranchActions = useMemo<ConversationBranchActions>(
    () => ({
      onCreateBranchRewrite: createBranchRewrite,
      onSwitchBranch: switchConversationBranch,
    }),
    [createBranchRewrite, switchConversationBranch],
  );

  const chatInput = useMemo(
    () =>
      function BoundDataTaskChatInput(
        inputProps: ComponentProps<typeof DataTaskChatInput>,
      ) {
        return <StableDataTaskChatInput inputProps={inputProps} />;
      },
    [],
  );

  useFrontendTool(
    {
      name: "selectDataSession",
      description: "Switch the visible data task session in the UI.",
      parameters: z.object({
        sessionId: z.string().describe("Session ID to activate"),
      }),
      handler: async ({ sessionId }) => {
        const target = sessions.find((session) => session.id === sessionId);
        if (!target) return `Session not found: ${sessionId}`;
        selectDataSession(target.id);
        return `Selected: ${target.title}`;
      },
      followUp: false,
    },
    [sessions],
  );

  const handleSelectToolAction = useCallback((toolCallId: string) => {
    setSelection({ type: "action", id: toolCallId });
    setIsTraceOpen(true);
  }, []);

  const openArtifact = useCallback((artifact: DataArtifact) => {
    if (!activeThreadId) return;
    openFileTabs([{
      id: `artifact:${artifact.id}`,
      kind: "artifact",
      artifact,
      sessionId: activeThreadId,
      runId: artifact.runId ?? liveRun.runId,
    }]);
    setSelection({ type: "artifact", id: artifact.id });
  }, [activeThreadId, liveRun.runId, openFileTabs]);

  const report = latestReport(visibleArtifacts, liveRun.runId);
  const openedReports = useRef(new Map<string, string>());
  useEffect(() => {
    if (!activeThreadId || !report || filePreviewBlocked || workspaceFilesPanelOpen) return;
    if (liveRun.runStatus === "running" || liveRun.runStatus === "suspended") return;
    // Only a newly generated version or first restore may override a manual collapse.
    const key = JSON.stringify([report.id, report.fileId, report.version]);
    if (openedReports.current.get(activeThreadId) === key) return;
    openedReports.current.set(activeThreadId, key);
    openArtifact(report);
  }, [activeThreadId, report, filePreviewBlocked, workspaceFilesPanelOpen, liveRun.runStatus, openArtifact]);

  const openMockReport = (report: MockOperationsReportDto) => {
    openFileTabs([{
      id: `mock-report:${report.id}`,
      kind: "html",
      title: report.title,
      filename: report.filename,
      html: report.html,
    }]);
  };

  const openShopReviewReport = (report: ShopReviewReport) => {
    openFileTabs([{
      id: `shop-review:${report.id}`,
      kind: "html",
      title: report.title,
      filename: report.filename,
      html: report.html,
    }]);
  };

  const openLocalFilePicker = () => localFileInput.current?.click();
  const readLocalFiles = async (files: File[]) => {
    if (!activeThreadId || !files.length) return;
    setLocalFileError(undefined);
    const results = await Promise.allSettled(files.map(async (file): Promise<WorkspacePreviewTab> => {
      if (file.size > FILE_PREVIEW_MAX_BYTES) throw new Error(t("filePreview.tooLarge", { name: file.name }));
      if (!/\.(?:html?|md|markdown|txt)$/iu.test(file.name)) throw new Error(t("filePreview.unsupported"));
      const content = await file.text();
      const identity = { id: createClientId("preview"), title: file.name, filename: file.name };
      return /\.html?$/iu.test(file.name)
        ? { ...identity, kind: "html", html: content }
        : { ...identity, kind: "text", content };
    }));
    openFileTabs(results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
    const error = results.find((result) => result.status === "rejected");
    if (error) {
      setLocalFileError({
        sessionId: activeThreadId,
        message: error.reason instanceof Error ? error.reason.message : t("filePreview.loadFailed"),
      });
    }
  };

  const mentionArtifactFile = useCallback((artifact: DataArtifact) => {
    const fileMention = fileMentionFromArtifact(artifact);
    if (!fileMention) return;
    setPerRunFiles((current) => togglePerRunFileMention(current, fileMention));
  }, []);

  const promoteArtifactToWorkspace = useCallback(
    async (artifact: DataArtifact) => {
      await configApi.promoteArtifact(artifact.id);
      setPromotedArtifactIds((current) => {
        const next = new Set(current);
        next.add(artifact.id);
        return next;
      });
      await refreshWorkspaceFileAssets();
    },
    [refreshWorkspaceFileAssets],
  );
  const sidePanelError = workspaceError ?? configActionError ?? sessionSyncError;
  const previewTabs = filePreview.tabs.map((tab) => {
    if (tab.kind !== "artifact") return tab;
    const current = visibleArtifacts.find((artifact) => artifact.id === tab.artifact.id);
    return current && current !== tab.artifact ? { ...tab, artifact: current } : tab;
  });

  const returnToShopReview = async (threadId: string, taskTemplate?: "shop-review-demo") => {
    let session = sessions.find((item) => item.threadId === threadId);
    if (!session) {
      const conversation = await configApi.getSessionConversation(threadId, 1);
      const serverSession = {
        id: conversation.sessionId,
        threadId: conversation.sessionId,
        title: conversation.title,
        titleSource: conversation.titleSource,
        updatedAt: conversation.updatedAt,
        taskTemplate,
      };
      session = serverSessionDtoToChatSession(serverSession);
      setSessions((current) => mergeServerChatSessions(current, [serverSession]));
    }
    if (!taskTemplate) sessionStorage.setItem("datalab.shopReview.thread", threadId);
    switchConversationBranch(session.id);
  };

  const leaveData = useCallback(() => setIsTraceOpen(false), []);
  function openOperations(where: Parameters<OperationsNav["open"]>[0]) {
    setSelection(null);
    setIsTraceOpen(false);
    setConfigPanel(null);
    setWorkspaceFilesPanelOpen(false);
    setXhsWorkbenchOpen(false);
    operations.open(where);
  }
  const selectDataSession = (sessionId: string) => {
    if (monitor?.session?.id === sessionId) {
      monitor.open("chat");
      return;
    }
    const selected = sessions.find(session => session.id === sessionId);
    if (selected?.taskTemplate === "platform-ops-demo") {
      openOperations({view: "overview", sessionId: selected.threadId});
      return;
    }
    setActiveSessionId(sessionId);
    if (!isThreadRestored(sessionId)) setThreadRestoring(sessionId, true);
    setConversationScrollIntent({ kind: "bottom" });
    setSelection(null);
    setIsTraceOpen(false);
    setConfigPanel(null);
    setWorkspaceFilesPanelOpen(false);
    closeOperations();
    setXhsWorkbenchOpen(false);
    clearDraftPromptRequest();
  };
  const rightResizeHandle = (label: string) => (
    <PanelResizeHandle
      edge="left"
      width={rightPanelWidth}
      minWidth={RIGHT_PANEL_MIN_WIDTH}
      maxWidth={rightPanelDockableMaxWidth}
      label={label}
      isResizing={isRightPanelResizing}
      onResizeStart={onRightPanelResizeStart}
      onReset={resetRightPanelWidth}
    />
  );
  return (
    <Shell models={getEnabledLlmItems(workspaceConfig)} modelId={activeLlmId}
      onModel={setActiveLlmId} loading={workspaceLoading}
      sidebarWidth={leftPanelWidth} toggleData={toggleSidebar} dataSearch={() => setUserSidebarCollapsed(false)} leaveData={leaveData}
      unavailableShortcuts={(["files", "kb", "skill", "mcp"] as const).filter(target =>
        !capabilitiesReady || !(target === "files" ? hasCapability("files") : isResourcePanelSupported(target)))}
      openShortcut={target => {
        setUserSidebarCollapsed(false);
        if (target === "task") {
          createSession();
          return;
        }
        closeOperations();
        setXhsWorkbenchOpen(false);
        setWorkspaceFilesPanelOpen(target === "files");
        setConfigPanel(target === "files" ? null : target);
      }}
      dataSessions={dataChatHistory} onDataSession={(id) => {
        setUserSidebarCollapsed(false);
        selectDataSession(id);
      }}
      configure={() => {
        setWorkspaceFilesPanelOpen(false);
        closeOperations();
        setXhsWorkbenchOpen(false);
        setConfigPanel("llm");
      }}>
    <TikTokMonitorProvider value={monitor}>
    <DataLabGuide><MonitorNotice/></DataLabGuide>
    <BackendToolRuntimeProvider runtime={backendToolRuntime}>
      <DataTaskToolRenderers onSelectToolAction={handleSelectToolAction} />
      <div
        data-guide-id="workspace-layout"
        ref={gridRef}
        className={[
          "grid h-full min-h-0 grid-rows-1 overflow-hidden text-foreground",
          isRightPanelResizing ||
          isLeftPanelResizing ||
          isAutoLayout ||
          isViewportResizing
            ? ""
            : "transition-[grid-template-columns] duration-300",
        ].join(" ")}
        style={{
          gridTemplateColumns: getWorkspaceGridTemplateColumns({
            isConfigPanelOpen: filePreviewBlocked,
            isRightPanelOpen: showFilePreview && rightPanelOpen,
            sidebarCollapsed,
            rightPanelWidth,
            leftPanelWidth,
          }),
        }}
      >
      <SessionPane
        activeSessionId={monitor?.inChat ? monitor.session?.id ?? null : operations.location ? operations.location.sessionId ?? null : activeSession?.id ?? null}
        activeConfigPanel={configPanel}
        activeFilesPanel={workspaceFilesPanelOpen}
        activeXhsWorkbench={xhsWorkbenchOpen}
        collapsed={sidebarCollapsed}
        leftPanelWidth={leftPanelWidth}
        isLeftPanelResizing={isLeftPanelResizing}
        onLeftPanelResizeStart={onLeftPanelResizeStart}
        onResetLeftPanelWidth={resetLeftPanelWidth}
        sessionCount={dataChatHistory.length}
        runningThreadIds={runningThreadIds}
        capabilitiesReady={capabilitiesReady}
        onOpenConfigPanel={openConfigPanel}
        operationsNav={{
          location: operations.location,
          open: openOperations,
          xhsActive: xhsWorkbenchOpen,
          openXhs: openXhsWorkbench,
        }}
        onOpenXhsWorkbench={openXhsWorkbench}
        onToggleCollapse={toggleSidebar}
        onSelectSession={selectDataSession}
        onRenameSession={(id, title) => id === monitor?.session?.id ? monitor.rename(title) : renameSession(id, title)}
        onDeleteSession={(id) => {
          if (id !== monitor?.session?.id) return deleteSession(id);
          monitor.remove();
          if (monitor.inChat) closeOperations();
        }}
        onTogglePinSession={id => id === monitor?.session?.id ? monitor.togglePin() : togglePinSession(id)}
        workspaceConfig={workspaceConfig}
        quickStartGuide={!operations.location &&
          <DataLabGuide>
            <QuickStartGuide
              workspaceConfig={workspaceConfig}
              liveRun={liveRun}
              hasSubmittedTask={
                agentRenderSnapshot.messageCount > 0 ||
                liveRun.runStatus !== "idle" ||
                sessionUsage.runCount > 0
              }
              onOpenConfigPanel={openConfigPanel}
              onUseExampleQuery={(text) =>
                setDraftPromptRequest((current) => ({
                  id: (current?.id ?? 0) + 1,
                  text,
                }))
              }
            />
          </DataLabGuide>
        }
      />

      {operations.location?.monitor === "chat" ? (
        <TikTokConversation onBack={() => { closeOperations(); if (!activeSession) createSession(); }}/>
      ) : operations.location ? (
        <OperationsPanel
          key={operations.visit}
          initial={operations.location}
          panelWidth={rightPanelWidth}
          resizeHandle={rightResizeHandle(t("sidebar.resizeOperationsAssistant"))}
          onLocation={operations.update}
          onRemember={operations.remember}
          history={historyReady ? sessions : undefined}
          models={getEnabledLlmItems(workspaceConfig)}
          modelId={activeLlmId}
          onModel={setActiveLlmId}
          loading={workspaceLoading}
          configure={() => openConfigPanel("llm")}
          onBack={() => { closeOperations(); if (!activeSession) createSession(); }}
        />
      ) : xhsWorkbenchOpen ? (
        <XhsWorkbenchPanel
          onBack={closeXhsWorkbench}
          focusedRectificationId={focusedRectification?.taskId}
          initialDemo={focusedRectification?.simulation}
          onBackToReview={returnToShopReview}
        />
      ) : workspaceFilesPanelOpen ? (
        <WorkspaceFilesLibraryPanel
          sessionId={activeThreadId}
          onBack={closeWorkspaceFilesPanel}
          onFilesChange={setWorkspaceFileAssets}
          onPreviewFile={(file) => openFileTabs([{ id: `workspace:${file.id}`, kind: "workspace", file }])}
        />
      ) : configPanel ? (
        <div className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-surface">
          {sidePanelError && (
            <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
              {sidePanelError}
            </div>
          )}
          <JobProgressBanner
            job={activeJob}
            onCancel={(jobId) =>
              cancelJob(jobId).then((job) => setActiveJob(job))
            }
            onDismiss={() => setActiveJob(null)}
          />
          <WorkspaceConfigPanel
            panel={configPanel}
            items={workspaceConfig[configPanel]}
            workspaceConfig={workspaceConfig}
            datasourceTypes={datasourceTypes}
            loading={workspaceLoading || !capabilitiesReady}
            onAdd={(payload, skillFile) => addConfigItem(configPanel, payload, skillFile)}
            onBack={() => setConfigPanel(null)}
            onSwitchPanel={setConfigPanel}
            onOpenOperations={openOperations}
            onQuote={(text) => {
              createSession();
              setDraftPromptRequest({ id: Date.now(), text });
            }}
            onSaveItem={(item) => saveConfigItem(configPanel, item)}
            onDeleteItem={(itemId) => deleteItem(configPanel, itemId)}
            onTestItem={(itemId) => testItem(configPanel, itemId)}
            onIntrospect={
              configPanel === "db"
                ? async (itemId) => {
                    const job = await introspectDatasource(itemId);
                    setActiveJob(job);
                    const finished = await pollJob(job.id, setActiveJob);
                    setActiveJob(finished);
                  }
                : undefined
            }
            onReindex={
              configPanel === "kb"
                ? async (itemId) => {
                    const job = await reindexKnowledgeBase(itemId);
                    setActiveJob(job);
                    const finished = await pollJob(job.id, setActiveJob);
                    setActiveJob(finished);
                  }
                : undefined
            }
            onUploadKnowledgeFile={
              configPanel === "kb"
                ? (itemId, file) => uploadKnowledgeFile(itemId, file)
                : undefined
            }
            onListKnowledgeFiles={
              configPanel === "kb"
                ? (itemId) => listKnowledgeFiles(itemId)
                : undefined
            }
            onDeleteKnowledgeFile={
              configPanel === "kb"
                ? (itemId, documentId) => deleteKnowledgeFile(itemId, documentId)
                : undefined
            }
            onRetryKnowledgeFile={
              configPanel === "kb"
                ? (itemId, documentId) => reindexKnowledgeFile(itemId, documentId).then(() => undefined)
                : undefined
            }
            onReplaceSkill={
              configPanel === "skill"
                ? (itemId, file) => replaceSkillPackage(itemId, file)
                : undefined
            }
            onValidateSkill={
              configPanel === "skill"
                ? (itemId) => validateSkill(itemId)
                : undefined
            }
          />
        </div>
      ) : (
        <>
      <DataTaskChatInputBindingsProvider value={chatInputBindings}>
      <ConversationBranchActionsContext.Provider value={conversationBranchActions}>
      <ToolActionSelectionContext.Provider value={handleSelectToolAction}>
      <ChatArtifactOpenContext.Provider value={openArtifact}>
      <div className="relative z-10 min-h-0 min-w-0 overflow-hidden">
      <ChatPane
        activeThreadId={activeThreadId}
        sessionAgentsReady={sessionAgentsReady}
        sessions={sessions}
        title={activeSession?.title ?? "Data Tasks"}
        workspaceConfig={workspaceConfig}
        activeSession={activeSession}
        liveRunStatus={liveRun.runStatus}
        liveRun={displayRun}
        runningThreadIds={runningThreadIds}
        chatInput={chatInput}
        onOpenLocalFiles={openLocalFilePicker}
        onOpenWorkspaceFiles={openWorkspaceFilesPanel}
        fileSidebarOpen={showFilePreview}
        onToggleFileSidebar={() => {
          if (!showFilePreview && !filePreview.tabs.length && report) openArtifact(report);
          else setFileSidebarOpen(!showFilePreview);
        }}
        localFileError={localFileError?.sessionId === activeThreadId ? localFileError?.message : undefined}
        onViewMockReport={openMockReport}
        onViewShopReviewReport={openShopReviewReport}
        onOpenXhsRectification={openXhsRectification}
        onChatColumnWidthChange={setChatColumnWidth}
        onUseExamplePrompt={(text, template) => {
          const demo = template === "shop-review-demo";
          if (template || activeSession?.taskTemplate === "shop-review-demo") {
            setSessions(current => current.map(session => {
              if (session.id !== activeSessionId) return session;
              return {
                ...session,
                taskTemplate: demo ? "shop-review-demo" : undefined,
                title: session.titleSource === "user" ? session.title
                  : demo ? t("shopReviewDemo.title") : defaultSessionTitle,
                config: template === "tiktok-sql" ? tikTokChatConfig(workspaceConfig) : session.config,
              };
            }));
          }
          if (demo) {
            clearDraftPromptRequest();
            return;
          }
          setDraftPromptRequest((current) => ({
            id: (current?.id ?? 0) + 1,
            text,
          }));
        }}
        capabilitiesReady={capabilitiesReady}
        pendingBranchRun={pendingBranchRun}
        onPendingBranchRunDispatched={() => setPendingBranchRun(null)}
        getRunForwardedProps={getRunForwardedProps}
        onUserMessageSubmitted={handleUserMessageSubmitted}
      />
      </div>
      </ChatArtifactOpenContext.Provider>
      </ToolActionSelectionContext.Provider>
      </ConversationBranchActionsContext.Provider>
      </DataTaskChatInputBindingsProvider>

        </>
      )}

      <input
        ref={localFileInput}
        type="file"
        multiple
        hidden
        accept=".html,.htm,.md,.markdown,.txt,text/html,text/plain,text/markdown"
        aria-label={t("filePreview.openFiles")}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void readLocalFiles(files);
        }}
      />
      {showFilePreview ? (
        <div className={rightPanelOpen ? "relative isolate flex h-full min-h-0 min-w-0" : "contents"}>
          {rightPanelOpen && rightResizeHandle(t("filePreview.resize"))}
          <WorkspaceFilePreview
            key={activeThreadId}
            tabs={previewTabs}
            activeId={filePreview.activeId}
            drawer={!rightPanelOpen}
            onActivate={activateFileTab}
            onCloseTab={closeFileTab}
            onCollapse={() => setFileSidebarOpen(false)}
            onOpenFiles={openLocalFilePicker}
            onReferenceEvidence={addSelectedEvidenceRef}
            onMentionArtifact={mentionArtifactFile}
            onPromoteArtifact={promoteArtifactToWorkspace}
            onArtifactExportJob={setActiveJob}
            promotedArtifactIds={promotedArtifactIds}
          />
        </div>
      ) : null}

      <TraceOverlay
        artifacts={visibleArtifacts}
        liveRun={displayRun}
        sessionId={activeThreadId ?? undefined}
        isOpen={isTraceOpen}
        focusedEventId={selection?.type === "action" ? selection.id : undefined}
        onClose={() => setIsTraceOpen(false)}
        onCreateCheckpointBranch={createCheckpointBranch}
        onSelectArtifact={(artifactId) => {
          const artifact = visibleArtifacts.find((item) => item.id === artifactId);
          if (artifact) openArtifact(artifact);
          setIsTraceOpen(false);
        }}
        onSelectEvent={(eventId) => setSelection({ type: "action", id: eventId })}
      />
    </div>
    </BackendToolRuntimeProvider>
    </TikTokMonitorProvider>
    </Shell>
  );
}

function DataTaskToolRenderers({
  onSelectToolAction,
}: {
  onSelectToolAction: (toolCallId: string) => void;
}) {
  useRenderTool(
    {
      name: "inspect_schema",
      parameters: z.object({
        datasource_id: z.string().optional(),
        table_names: z.array(z.string()).optional(),
      }),
      render: ({ name, parameters, result, status, toolCallId }) => (
        <SchemaToolCard
          toolCallId={toolCallId}
          name={name}
          parameters={parameters}
          result={result}
          status={status}
          onSelectToolAction={onSelectToolAction}
        />
      ),
    },
    [onSelectToolAction],
  );

  useRenderTool(
    {
      name: "run_sql_readonly",
      parameters: z.object({
        sql: z.string().optional(),
        limit: z.number().optional(),
      }),
      render: ({ name, parameters, result, status, toolCallId }) => (
        <SqlToolCard
          toolCallId={toolCallId}
          name={name}
          parameters={parameters}
          result={result}
          status={status}
          onSelectToolAction={onSelectToolAction}
        />
      ),
    },
    [onSelectToolAction],
  );

  useRenderTool({
    name: "*",
    render: ({ name, parameters, result, status, toolCallId }) => (
      <GenericToolCard
        toolCallId={toolCallId}
        name={name}
        parameters={parameters}
        result={result}
        status={status}
        onSelectToolAction={onSelectToolAction}
      />
    ),
  });

  return null;
}

function useEffectiveToolResult(
  toolCallId: string | undefined,
  copilotResult?: string,
): string | undefined {
  const backendResult = useBackendToolResult(toolCallId);
  return copilotResult ?? backendResult;
}

function useResolvedToolDisplayStatus(
  toolCallId: string | undefined,
  copilotStatus: CopilotToolStatus,
  copilotResult?: string,
): ToolDisplayStatus {
  const effectiveResult = useEffectiveToolResult(toolCallId, copilotResult);
  const backendPhase = useBackendToolPhase(toolCallId);
  return resolveToolDisplayStatus({
    copilotStatus,
    backendPhase,
    hasResult: !!effectiveResult,
    resultIsError: toolResultLooksLikeError(effectiveResult),
  });
}

type ToolStatus = CopilotToolStatus;

function ToolCallSplitLayout({
  toolCallId,
  onSelectToolAction,
  children,
}: {
  toolCallId?: string;
  onSelectToolAction?: (toolCallId: string) => void;
  children: ReactNode;
}) {
  const selectable = Boolean(toolCallId && onSelectToolAction);
  const handleActivate = () => {
    if (toolCallId && onSelectToolAction) {
      onSelectToolAction(toolCallId);
    }
  };
  const handleContainerClick = (event: MouseEvent) => {
    if (!selectable) return;
    const target = event.target as HTMLElement;
    if (
      target.closest(
        "button, a, input, select, textarea, label, [data-no-tool-select]",
      )
    ) {
      return;
    }
    handleActivate();
  };

  const enhancedChildren = Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    if (child.type !== ToolInvocationCard && child.type !== ToolResultCard) {
      return child;
    }
    return cloneElement(child as React.ReactElement<{ onActivate?: () => void }>, {
      onActivate: selectable ? handleActivate : undefined,
    });
  });

  return (
    <div
      data-testid={selectable ? "selectable-tool-card" : undefined}
      className={[
        "mb-3 grid gap-2 last:mb-0",
        selectable
          ? "cursor-pointer rounded-xl ring-offset-2 transition-colors duration-150 hover:bg-surface-subtle"
          : "",
      ].join(" ")}
      onClick={selectable ? handleContainerClick : undefined}
      onKeyDown={
        selectable
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                handleActivate();
              }
            }
          : undefined
      }
    >
      {enhancedChildren}
    </div>
  );
}

function ToolInvocationCard({
  name,
  displayStatus,
  onActivate,
  children,
}: {
  name: string;
  displayStatus: ToolDisplayStatus;
  onActivate?: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const statusTone = toolStatusToneClass(displayStatus);

  return (
    <div className="rounded-xl border border-border bg-surface p-3 text-sm text-muted shadow-[var(--shadow-card)]">
      <div
        className={[
          "flex items-center justify-between gap-3",
          onActivate
            ? "cursor-pointer rounded-lg transition-colors duration-150 hover:bg-surface-subtle"
            : "",
        ].join(" ")}
        onClick={
          onActivate
            ? (event) => {
                event.stopPropagation();
                onActivate();
              }
            : undefined
        }
        title={onActivate ? t("chat.viewStepDetails") : undefined}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded-full border border-border bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-muted">
            {t("chat.toolCalls")}
          </span>
          <strong className="truncate font-mono text-foreground">{name}</strong>
        </div>
        <span
          className={[
            "rounded-full border px-2 py-0.5 text-xs",
            statusTone,
            displayStatus === "executing" ? "animate-pulse" : "",
          ].join(" ")}
        >
          {invocationStatusLabel(displayStatus, t)}
        </span>
      </div>
      {children}
    </div>
  );
}

function ToolResultCard({
  name,
  onActivate,
  children,
}: {
  name: string;
  onActivate?: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="rounded-xl border border-border bg-surface p-3 text-sm text-muted shadow-[var(--shadow-card)]"
    >
      <div
        className={[
          "mb-2 flex items-center justify-between gap-3",
          onActivate
            ? "cursor-pointer rounded-lg transition-colors duration-150 hover:bg-surface-subtle"
            : "",
        ].join(" ")}
        onClick={
          onActivate
            ? (event) => {
                event.stopPropagation();
                onActivate();
              }
            : undefined
        }
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="rounded-full border border-border bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-muted"
          >
            Execution result
          </span>
          <span className="truncate font-mono text-xs text-muted-light">{name}</span>
        </div>
        <span
          className="rounded-full border border-step-success/25 bg-step-success/8 px-2 py-0.5 text-xs text-step-success"
        >
          Returned
        </span>
      </div>
      {children}
    </div>
  );
}

function invocationStatusLabel(
  status: ToolDisplayStatus,
  t: ReturnType<typeof useT>,
): string {
  if (status === "failed") return t("common.failed");
  if (status === "complete") return t("common.completed");
  return toolDisplayStatusLabel(status);
}

function toolStatusToneClass(displayStatus: ToolDisplayStatus): string {
  if (displayStatus === "complete") {
    return "border-border bg-surface-subtle text-muted";
  }
  if (displayStatus === "executing") {
    return "border-border bg-surface-subtle text-foreground";
  }
  if (displayStatus === "failed") {
    return "border-step-error/25 bg-step-error/8 text-step-error";
  }
  return "border-border bg-surface-subtle text-muted";
}

function ToolPendingHint({ displayStatus }: { displayStatus: ToolDisplayStatus }) {
  if (displayStatus === "complete") return null;
  const toneClass =
    displayStatus === "failed"
      ? "bg-step-error/8 text-step-error"
      : displayStatus === "executing"
        ? "bg-surface-subtle text-foreground"
        : "bg-surface-subtle text-muted";

  return (
    <p className={`mt-2 rounded-lg px-2.5 py-2 text-xs ${toneClass}`}>
      {toolPendingHint(displayStatus)}
    </p>
  );
}

function ToolResultMissingCard({ name }: { name: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-3 text-xs leading-5 text-muted">
      <div className="font-semibold text-foreground">Execution result not synced</div>
      <p className="mt-1">
        <span className="font-mono">{name}</span>{" "}
         tool observation has not reached the frontend thread. If the right-side Trace already has SQL audit or step
         status, this usually means the AG-UI{" "}
        <code className="text-[11px]">TOOL_CALL_RESULT</code>{" "}
         terminal event is missing. Refresh and retry, or inspect the DataLab runtime bridge.
      </p>
    </div>
  );
}

function renderToolFailureCard(name: string, result?: string) {
  return <ToolFailureResult toolName={name} result={result} />;
}

function SqlToolCard({
  toolCallId,
  name,
  parameters,
  result,
  status,
  onSelectToolAction,
}: {
  toolCallId?: string;
  name: string;
  parameters: { sql?: string; limit?: number } | undefined;
  result?: string;
  status: ToolStatus;
  onSelectToolAction?: (toolCallId: string) => void;
}) {
  const displayStatus = useResolvedToolDisplayStatus(toolCallId, status, result);
  const effectiveResult = useEffectiveToolResult(toolCallId, result);
  const hasResult = !!effectiveResult;
  const resultIsError = toolResultLooksLikeError(effectiveResult);

  return (
    <ToolCallSplitLayout
      toolCallId={toolCallId}
      onSelectToolAction={onSelectToolAction}
    >
      <ToolInvocationCard name={name} displayStatus={displayStatus}>
        {parameters !== undefined ? (
          <ToolFormattedParams toolName={name} parameters={parameters} />
        ) : null}
        {!hasResult && displayStatus !== "complete" && displayStatus !== "failed" && (
          <ToolPendingHint displayStatus={displayStatus} />
        )}
      </ToolInvocationCard>
      {hasResult && !resultIsError ? (
        <ToolResultCard name={name}>
          <ToolFormattedResult
            toolName={name}
            result={effectiveResult}
            variant="chat"
            showRawFallback={false}
          />
        </ToolResultCard>
      ) : displayStatus === "failed" || resultIsError ? (
        renderToolFailureCard(name, effectiveResult)
      ) : displayStatus === "complete" ? (
        <ToolResultMissingCard name={name} />
      ) : null}
    </ToolCallSplitLayout>
  );
}

type SchemaColumn = { name: string; type?: string; nullable?: boolean };
type SchemaResult = {
  datasource_id?: string;
  tables?: Array<{ name: string; columns?: SchemaColumn[] }>;
};

function SchemaToolCard({
  toolCallId,
  name,
  parameters,
  result,
  status,
  onSelectToolAction,
}: {
  toolCallId?: string;
  name: string;
  parameters: { datasource_id?: string; table_names?: string[] } | undefined;
  result?: string;
  status: ToolStatus;
  onSelectToolAction?: (toolCallId: string) => void;
}) {
  const displayStatus = useResolvedToolDisplayStatus(toolCallId, status, result);
  const effectiveResult = useEffectiveToolResult(toolCallId, result);
  const parsed = parseSchemaToolResult(effectiveResult) as SchemaResult | null;
  const hasResult = !!effectiveResult;
  const resultIsError = toolResultLooksLikeError(effectiveResult);

  return (
    <ToolCallSplitLayout
      toolCallId={toolCallId}
      onSelectToolAction={onSelectToolAction}
    >
      <ToolInvocationCard name={name} displayStatus={displayStatus}>
        {parameters !== undefined ? (
          <ToolFormattedParams toolName={name} parameters={parameters} />
        ) : null}
        {!hasResult && displayStatus !== "complete" && displayStatus !== "failed" && (
          <ToolPendingHint displayStatus={displayStatus} />
        )}
      </ToolInvocationCard>
      {hasResult && !resultIsError ? (
        <ToolResultCard name={name}>
          {parsed && Array.isArray(parsed.tables) && parsed.tables.length > 0 ? (
            <div className="grid gap-2">
              {parsed.tables.map((table) => (
                <div key={table.name} className="rounded-lg border border-border bg-surface-subtle p-2.5">
                  <div className="font-mono text-xs font-semibold text-foreground">
                    {table.name}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {(table.columns ?? []).map((column) => (
                      <span
                        key={column.name}
                        className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted"
                        title={column.type}
                      >
                        {column.name}
                        {column.type ? (
                          <span className="text-muted-light"> · {column.type}</span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <ToolPayloadBlock title="Raw result" value={effectiveResult} tone="light" />
          )}
        </ToolResultCard>
      ) : displayStatus === "failed" || resultIsError ? (
        renderToolFailureCard(name, effectiveResult)
      ) : displayStatus === "complete" ? (
        <ToolResultMissingCard name={name} />
      ) : null}
    </ToolCallSplitLayout>
  );
}

function GenericToolCard({
  toolCallId,
  name,
  parameters,
  result,
  status,
  onSelectToolAction,
}: {
  toolCallId?: string;
  name: string;
  parameters: unknown;
  result?: string;
  status: ToolStatus;
  onSelectToolAction?: (toolCallId: string) => void;
}) {
  const displayStatus = useResolvedToolDisplayStatus(toolCallId, status, result);
  const effectiveResult = useEffectiveToolResult(toolCallId, result);
  const hasResult = !!effectiveResult;
  const resultIsError = toolResultLooksLikeError(effectiveResult);

  return (
    <ToolCallSplitLayout
      toolCallId={toolCallId}
      onSelectToolAction={onSelectToolAction}
    >
      <ToolInvocationCard name={name} displayStatus={displayStatus}>
        <ToolFormattedParams toolName={name} parameters={parameters} />
        {!hasResult && displayStatus !== "complete" && displayStatus !== "failed" && (
          <ToolPendingHint displayStatus={displayStatus} />
        )}
      </ToolInvocationCard>
      {hasResult && !resultIsError ? (
        <ToolResultCard name={name}>
          <ToolFormattedResult
            toolName={name}
            result={effectiveResult}
            variant="chat"
          />
        </ToolResultCard>
      ) : displayStatus === "failed" || resultIsError ? (
        renderToolFailureCard(name, effectiveResult)
      ) : displayStatus === "complete" ? (
        <ToolResultMissingCard name={name} />
      ) : null}
    </ToolCallSplitLayout>
  );
}

function ToolPayloadBlock({
  title,
  value,
  tone,
}: {
  title: string;
  value: unknown;
  tone: "dark" | "light";
}) {
  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-border">
      <div className="border-b border-border bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-muted-light">
        {title}
      </div>
      <pre
        className={[
          "max-h-44 overflow-auto whitespace-pre-wrap p-2 text-xs leading-5",
          tone === "dark"
            ? "bg-code-bg text-slate-100"
            : "bg-surface text-muted",
        ].join(" ")}
      >
        {formatPayload(value)}
      </pre>
    </div>
  );
}

type ChatRunStatus = LiveRun["runStatus"];

const ChatRunStatusContext = createContext<ChatRunStatus>("idle");
const ChatLiveRunContext = createContext<LiveRun | null>(null);
const ToolActionSelectionContext = createContext<
  ((toolCallId: string) => void) | null
>(null);
const ChatArtifactOpenContext = createContext<((artifact: DataArtifact) => void) | null>(null);

const ConversationBranchActionsContext = createContext<ConversationBranchActions | null>(null);

function AssistantReplyFooter({ messageId, content, dateTime }: {
  messageId: string;
  content: string;
  dateTime?: string;
}) {
  const t = useT();
  return (
    <div role="group" aria-label={t("chat.replyActions")} className="mt-2 flex flex-wrap items-center gap-1 text-muted" data-testid="chat-reply-footer">
      <CopyContentButton content={content} className="grid size-7 place-items-center hover:bg-surface-subtle" />
      <ChatReplyFeedback messageId={messageId} />
      {dateTime ? <span className="ml-1"><ChatMessageTime dateTime={dateTime} timeOnly /></span> : null}
    </div>
  );
}


type CopilotChatUserMessageProps = ComponentProps<typeof CopilotChatUserMessage>;

type BranchRewriteRequest = {
  runId: string;
  text: string;
};

type PendingBranchRun = {
  sessionId: string;
  text: string;
};

type PendingCheckpointResume = {
  checkpointId: string;
  sessionId: string;
};

async function waitForAgentIdle(
  agent: { isRunning?: boolean },
  timeoutMs = 5000,
): Promise<boolean> {
  const startedAt = Date.now();
  while (Boolean(agent.isRunning) && Date.now() - startedAt < timeoutMs) {
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }
  return !Boolean(agent.isRunning);
}

type ConversationBranchActions = {
  onCreateBranchRewrite: (request: BranchRewriteRequest) => Promise<void>;
  onSwitchBranch: (sessionId: string, options?: { preserveScroll?: boolean }) => void;
};

function StepReasoningMessage() {
  return null;
}

/** Host pending HITL cards below the user turn when suspend lands before assistant bubble. */
function StepUserMessage(props: CopilotChatUserMessageProps) {
  const chatConfig = useCopilotChatConfiguration();
  const { agent } = useAgent({ agentId: chatConfig?.agentId ?? runtimeAgentId });
  const { copilotkit } = useCopilotKit();
  const bindings = useDataTaskChatInputBindings();
  const branchActions = useContext(ConversationBranchActionsContext);
  const conversation = useConversationBranchSnapshot(chatConfig?.threadId);
  const sentAt = conversation?.messages.find((item) => (item.messageId ?? item.id) === props.message.id)?.createdAt;
  const branchState = resolveUserMessageBranchState({
    activeSessionId: chatConfig?.threadId,
    conversation,
    messageId: props.message.id,
  });
  const content = messageTextContent(props.message.content);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(content);
  const [busy, setBusy] = useState(false);
  const canRewrite = Boolean(branchState);

  useEffect(() => {
    if (!editing) {
      setDraft(content);
    }
  }, [content, editing]);

  const submitRewrite = async () => {
    const text = draft.trim();
    if (!text || !branchState) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      if (branchState.branchable) {
        await branchActions?.onCreateBranchRewrite({ runId: branchState.runId, text });
      } else if (branchState.refreshOnly) {
        await bindings.stopActiveRun?.();
        if (
          branchState.runId &&
          branchState.runId !== bindings.liveRunRunId &&
          (branchState.status === "queued" ||
            branchState.status === "running" ||
            branchState.status === "suspended")
        ) {
          await configApi.cancelRun(branchState.runId, "user-requested");
        }
        const idle = await waitForAgentIdle(agent);
        if (!idle) {
          throw new Error("Could not stop the current run before rewriting.");
        }
        const currentMessages = agent.messages ?? [];
        const index = currentMessages.findIndex((message) => message.id === props.message.id);
        agent.setMessages(index >= 0 ? currentMessages.slice(0, index) : []);
        const forwardedProps = bindings.getRunForwardedProps();
        bindings.onUserMessageSubmitted(text);
        agent.setState(buildAgentRunStatePatch(forwardedProps, agent.state));
        agent.addMessage({ id: createClientId("msg"), role: "user", content: text });
        void copilotkit.runAgent({ agent, forwardedProps }).catch((error) => {
          reportDataFoundryRunError(error, chatConfig?.threadId);
        });
      }
      setEditing(false);
    } catch (error) {
      reportDataFoundryRunError(error, chatConfig?.threadId);
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <>
        <div className="copilotKitMessage copilotKitUserMessage av-user mb-7 min-w-0">
          <DataMessageHeader role="user" />
          <form
            className="ml-auto flex w-[87%] min-w-0 flex-col gap-2 rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-left text-foreground"
            onSubmit={(event) => {
              event.preventDefault();
              void submitRewrite();
            }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={createChatTextareaKeyDownHandler(() => {
                void submitRewrite();
              })}
              className="min-h-16 w-full resize-none rounded-xl border border-transparent bg-transparent p-0 text-sm leading-6 text-foreground outline-none transition-colors placeholder:text-muted-light"
              disabled={busy}
            />
            <div className="flex justify-end gap-2 pt-0.5">
              <button
                type="button"
                className="rounded-md px-2 py-1 text-sm text-muted-light transition-colors hover:text-foreground"
                onClick={() => setEditing(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                disabled={busy || draft.trim().length === 0}
              >
                Rewrite
              </button>
            </div>
          </form>
        </div>
        <CollaborationPendingInterruptSlot message={props.message} />
      </>
    );
  }

  return (
    <>
      <div className="copilotKitMessage copilotKitUserMessage av-user mb-7 min-w-0">
        <DataMessageHeader role="user" />
        <div
          className={[
            "av-bubble min-w-0 break-words text-sm text-foreground",
            canRewrite ? "cursor-text transition-colors hover:bg-surface-subtle" : "",
          ].filter(Boolean).join(" ")}
          onClick={() => {
            if (canRewrite) setEditing(true);
          }}
          title={canRewrite ? "Click to rewrite this question" : undefined}
        >
          {content}
        </div>
        <div className="mt-1.5 flex items-center justify-end gap-1 text-muted">
          {branchState && branchState.total > 1 ? (
            <div className="mr-1 flex items-center gap-1">
              <button
                type="button"
                className="cursor-pointer rounded-md p-0.5 transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
                title="Previous branch"
                aria-label="Previous branch"
                onClick={() => {
                  if (branchState.previousSessionId) {
                    branchActions?.onSwitchBranch(branchState.previousSessionId, {
                      preserveScroll: true,
                    });
                  }
                }}
              >
                <ChevronIcon direction="left" />
              </button>
              <span className="min-w-8 text-center text-[11px] tabular-nums">
                {branchState.currentIndex + 1}/{branchState.total}
              </span>
              <button
                type="button"
                className="cursor-pointer rounded-md p-0.5 transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
                title="Next branch"
                aria-label="Next branch"
                onClick={() => {
                  if (branchState.nextSessionId) {
                    branchActions?.onSwitchBranch(branchState.nextSessionId, {
                      preserveScroll: true,
                    });
                  }
                }}
              >
                <ChevronIcon direction="right" />
              </button>
            </div>
          ) : null}
          <CopyContentButton content={content} className="grid size-7 place-items-center hover:bg-surface-subtle" />
          {branchState ? (
            <button
              type="button"
              className="grid size-7 cursor-pointer place-items-center rounded-md transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
              title={branchState.branchable ? "Rewrite from here" : "Refresh this question"}
              aria-label={branchState.branchable ? "Rewrite from here" : "Refresh this question"}
              onClick={() => setEditing(true)}
            >
              <PencilMenuIcon />
            </button>
          ) : null}
          <ChatMessageTime dateTime={sentAt} timeOnly />
        </div>
      </div>
      <CollaborationPendingInterruptSlot message={props.message} />
      <TurnStatus key={props.message.id} userId={props.message.id} />
    </>
  );
}

function AssistantAnswer({ content }: { content: string }) {
  const liveRun = useContext(ChatLiveRunContext);
  const openArtifact = useContext(ChatArtifactOpenContext);
  const links = useMemo(() => reportLinks(liveRun?.artifacts ?? []), [liveRun?.artifacts]);
  const renderLocalLink = useCallback((href: string, label: ReactNode) => {
    if (!openArtifact || /^(?:[a-z]+:|\/)/iu.test(href)) return null;
    let name: string;
    try { name = decodeURIComponent(href.replace(/^(?:#report-|\.\/)/u, "")); } catch { return null; }
    const artifact = links.get(name);
    if (!artifact) return null;
    return <button type="button" className="cursor-pointer break-all text-left font-medium text-primary underline underline-offset-2"
      onClick={() => openArtifact(artifact)}>{label}</button>;
  }, [openArtifact, links]);
  return <RichMarkdown content={openArtifact ? linkReportMentions(content, links) : content}
    density="chat" className="[&_p]:whitespace-pre-line" renderLocalLink={renderLocalLink} />;
}

function TurnStatus({ userId }: { userId: string }) {
  useAgentMessageRenderGeneration();
  const config = useCopilotChatConfiguration();
  const { agent } = useAgent({ agentId: config?.agentId ?? runtimeAgentId });
  const conversation = useConversationBranchSnapshot(config?.threadId);
  const live = useContext(ChatLiveRunContext);
  const selectTool = useContext(ToolActionSelectionContext);
  const activity = buildTurnActivity(userId, agent.messages ?? [], live, conversation, Boolean(agent.isRunning));
  if (!activity) return null;
  return (
    <TurnActivityView activity={activity} onSelectTool={selectTool}>
      <DataMessageHeader role="assistant" />
    </TurnActivityView>
  );
}

// One activity list per user turn. Tool observations come from the runtime;
// provider reasoning parts never become chat messages or progress notes.
function StepAssistantMessage({
  message,
  messages,
  isRunning: propIsRunning,
}: CopilotChatAssistantMessageProps) {
  useAgentMessageRenderGeneration();
  const chatConfig = useCopilotChatConfiguration();
  const conversation = useConversationBranchSnapshot(chatConfig?.threadId);
  const answeredAt = conversation?.messages.find((item) => (item.messageId ?? item.id) === message.id)?.createdAt;
  const { agent } = useAgent({ agentId: chatConfig?.agentId ?? runtimeAgentId });
  const liveRunStatus = useContext(ChatRunStatusContext);
  const liveRun = useContext(ChatLiveRunContext);
  const collaborationResponses = useThreadCollaborationResponsesForChat(chatConfig?.threadId);
  const pending = usePendingCollaborationInterrupt(chatConfig?.threadId);
  const allMessages = mergeMessagesForStepContext(agent.messages ?? [], messages ?? []);
  const source = allMessages.find(item => item.id === message.id) ?? message;
  const content = visibleAssistantText(source.content);
  const flags = resolveStepAssistantFlags({
    message: source,
    messages: allMessages,
    content,
    isRunning: Boolean(agent.isRunning ?? propIsRunning),
    liveRunStatus,
    liveRun,
    collaborationResponses,
  });
  const showInterrupt = flags.isCollaborationStep || flags.isWaitingForUser ||
    messageHostsPendingCollaborationSlot(message, pending?.toolCallId, allMessages, liveRun, liveRunStatus);
  const recaps = collaborationResponses.filter(response =>
    shouldShowCollaborationRecapOnMessage(message, response, allMessages),
  );
  const answer = flags.isFinalAnswer || flags.isCollaborationFollowUpAnswer
    ? separateAnswer(content).answer : "";
  const streaming = flags.isCollaborationFollowUpAnswer ? flags.isFollowUpAnswerActive : flags.isActive;
  if (!answer && !showInterrupt && !recaps.length) return null;
  return (
    <>
      {showInterrupt && <CollaborationPendingInterruptSlot message={message} />}
      {recaps.map(response => <CollaborationChoiceBubble key={response.id} response={response} />)}
      {answer && (
        <div data-copilotkit data-testid="turn-answer"
          className="copilotKitMessage copilotKitAssistantMessage av-assistant step-enter relative mb-7 min-w-0 break-words text-sm">
          {!allMessages.some(item => item.role === "user") && <DataMessageHeader role="assistant" />}
          <AssistantAnswer content={answer} />
          {streaming
            ? <span className="caret-blink ml-0.5 inline-block h-4 w-[2px] -translate-y-[1px] align-middle bg-primary" />
            : flags.isLastAssistantInRun && <AssistantReplyFooter messageId={message.id} content={answer} dateTime={answeredAt} />}
        </div>
      )}
    </>
  );
}

function ChevronIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {direction === "left" ? (
        <path d="M12.5 5 7.5 10l5 5" />
      ) : (
        <path d="M7.5 5l5 5-5 5" />
      )}
    </svg>
  );
}

function SidebarToggleIcon({ side = "left" }: { side?: "left" | "right" }) {
  const divider = side === "left" ? 7.75 : 12.25;
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-[18px] w-[18px]"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2.5" />
      <line x1={divider} y1="3.75" x2={divider} y2="16.25" />
    </svg>
  );
}

function WorkspaceFilesGlyph() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-[18px] w-[18px]"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M11 2.75H5.5A1.75 1.75 0 0 0 3.75 4.5v11A1.75 1.75 0 0 0 5.5 17.25h9a1.75 1.75 0 0 0 1.75-1.75V8z" />
      <path d="M11 2.75V8h5.25" />
    </svg>
  );
}

function SessionRunningIcon() {
  const t = useT();
  return (
    <span
      className="relative inline-flex h-4 w-4 shrink-0 items-center justify-center"
      aria-label={t("common.running")}
      title={t("common.running")}
    >
      <svg
        viewBox="0 0 20 20"
        className="session-sidebar-running-icon h-4 w-4"
        fill="none"
        aria-hidden
      >
        <g className="session-sidebar-running-orbit">
          <circle
            cx="10"
            cy="10"
            r="7.25"
            stroke="currentColor"
            strokeWidth="1.15"
            strokeLinecap="round"
            strokeDasharray="10 36"
            opacity="0.45"
          />
        </g>
        <g className="session-sidebar-running-orbit-inner">
          <circle
            cx="10"
            cy="10"
            r="5.75"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinecap="round"
            strokeDasharray="5 28"
            opacity="0.3"
          />
        </g>
      </svg>
    </span>
  );
}

function MoreHorizontalIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden>
      <circle cx="4.5" cy="10" r="1.2" />
      <circle cx="10" cy="10" r="1.2" />
      <circle cx="15.5" cy="10" r="1.2" />
    </svg>
  );
}

function PinMenuIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 3.5h3l.5 3 2.5 2.5-1.5 1.5-2-1V16l-2-1.5V9.5l-2 1-1.5-1.5L7 6.5l.5-3Z" />
    </svg>
  );
}

function ShareMenuIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5 16 8.5 12 12.5M16 8.5H8a3.5 3.5 0 1 0 0 7" />
    </svg>
  );
}

function PencilMenuIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      aria-hidden
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m12.2 4.8 3 3-7.8 7.8H4.4v-3l7.8-7.8Z"
      />
    </svg>
  );
}

function TrashMenuIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 6.5h10M8 6.5V5h4v1.5M7 6.5v8.5h6V6.5" />
    </svg>
  );
}

function SessionActionMenu({
  session,
  forceVisible,
  onMove,
  onRename,
  onDelete,
  onTogglePin,
}: {
  session: ChatSession;
  forceVisible?: boolean;
  onMove: () => void;
  onRename: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const runMenuAction = (action: () => void) => {
    action();
    setOpen(false);
  };

  const menuItemClass =
    "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-foreground";

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-label={t("sidebar.sessionActions", { title: session.title })}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(event) => {
          event.stopPropagation();
          const trigger = event.currentTarget;
          const bounds = trigger.closest(".av-data-scroll")?.getBoundingClientRect();
          if (!open && bounds) {
            const rect = trigger.getBoundingClientRect();
            setOpenAbove(bounds.bottom - rect.bottom < 210 && rect.top - bounds.top > 210);
          }
          setOpen((value) => !value);
        }}
        className={[
          "av-session-more flex items-center justify-center rounded-md",
          open || forceVisible
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
        ].join(" ")}
      >
        <MoreHorizontalIcon />
      </button>
      {open ? (
        <div
          role="menu"
          className={`absolute right-0 z-20 min-w-[148px] rounded-xl border border-border bg-surface p-1.5 shadow-[var(--shadow-card-hover)] ${openAbove ? "bottom-full mb-1" : "top-full mt-1"}`}
        >
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              runMenuAction(onTogglePin);
            }}
          >
            <PinMenuIcon />
            {session.pinned ? t("session.unpin") : t("session.pin")}
          </button>
          <button type="button" role="menuitem" className={menuItemClass}
            onClick={event => { event.stopPropagation(); runMenuAction(onMove); }}>
            <FolderInput size={16} aria-hidden/>
            {t("sidebar.moveToGroup")}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled
            className="flex w-full cursor-not-allowed items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-muted-light opacity-50"
            title={t("session.sharingDisabled")}
          >
            <ShareMenuIcon />
            {t("session.share")}
          </button>
          {session.taskTemplate === "shop-review-demo" ? (
            <ShopReviewDemoExport
              threadId={session.threadId}
              className={menuItemClass}
              onDownloaded={() => setOpen(false)}
            />
          ) : null}
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              runMenuAction(onRename);
            }}
          >
            <PencilMenuIcon />
            {t("session.rename")}
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-step-error transition-colors duration-150 hover:bg-step-error/8"
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              runMenuAction(onDelete);
            }}
          >
            <TrashMenuIcon />
            {t("session.delete")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SessionListItem({
  session,
  active,
  running,
  onMove,
  onSelect,
  onRename,
  onDelete,
  onTogglePin,
}: {
  session: ChatSession;
  active: boolean;
  running: boolean;
  onMove: () => void;
  onSelect: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
  onTogglePin: () => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(session.title);

  useEffect(() => {
    if (!editing) setDraftTitle(session.title);
  }, [editing, session.title]);

  const commitRename = () => {
    onRename(draftTitle);
    setEditing(false);
  };
  const iconSlots = getSessionListItemIconSlots({
    pinned: Boolean(session.pinned),
    running,
  });

  if (editing) {
    return (
      <div className="rounded-lg bg-surface px-2 py-1.5 shadow-[var(--shadow-card)]">
        <input
          autoFocus
          value={draftTitle}
          onChange={(event) => setDraftTitle(event.target.value)}
          onBlur={commitRename}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitRename();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              setDraftTitle(session.title);
              setEditing(false);
            }
          }}
          className="h-8 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground outline-none transition-colors duration-150 focus:border-muted-light"
        />
      </div>
    );
  }

  return (
    <div
      id={`session-item-${session.id}`}
      role="button"
      tabIndex={0}
      data-testid={`session-item-${session.id}`}
      data-unread={session.unread || undefined}
      data-active={active}
      aria-current={active ? "true" : undefined}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      title={session.title}
      className="av-data-session group"
    >
      {iconSlots.leading === "running" ? <SessionRunningIcon /> : <ChartNoAxesCombined aria-hidden/>}
      <span className="min-w-0 flex-1 truncate">
        {session.title}
      </span>
      {iconSlots.trailing === "pin" && (
        <span
          className="shrink-0 text-muted"
          title={t("common.pinned")}
          aria-label={t("common.pinned")}
        >
          <PinMenuIcon />
        </span>
      )}
      <SessionActionMenu
        session={session}
        onMove={onMove}
        forceVisible={active}
        onRename={() => setEditing(true)}
        onDelete={onDelete}
        onTogglePin={onTogglePin}
      />
    </div>
  );
}

type SessionPaneProps = {
  activeSessionId: string | null;
  activeConfigPanel: WorkspaceConfigPanelKey | null;
  activeFilesPanel: boolean;
  activeXhsWorkbench: boolean;
  collapsed: boolean;
  leftPanelWidth: number;
  isLeftPanelResizing: boolean;
  onLeftPanelResizeStart: (event: ReactPointerEvent<HTMLElement>) => void;
  onResetLeftPanelWidth: () => void;
  sessionCount: number;
  runningThreadIds: ReadonlySet<string>;
  workspaceConfig: WorkspaceConfigStore;
  quickStartGuide?: ReactNode;
  capabilitiesReady: boolean;
  onOpenConfigPanel: (panel: WorkspaceConfigPanelKey) => void;
  operationsNav: OperationsNav;
  onOpenXhsWorkbench: () => void;
  onToggleCollapse: () => void;
  onSelectSession: (sessionId: string) => void;
  onRenameSession: (sessionId: string, title: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onTogglePinSession: (sessionId: string) => void;
};

function SessionPane({
  activeSessionId,
  activeConfigPanel,
  activeFilesPanel,
  activeXhsWorkbench,
  collapsed,
  leftPanelWidth,
  isLeftPanelResizing,
  onLeftPanelResizeStart,
  onResetLeftPanelWidth,
  sessionCount,
  runningThreadIds,
  workspaceConfig,
  quickStartGuide,
  capabilitiesReady,
  onOpenConfigPanel,
  operationsNav,
  onOpenXhsWorkbench,
  onToggleCollapse,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onTogglePinSession,
}: SessionPaneProps) {
  const t = useT();
  const collapsedRailCopy = getCollapsedWorkspaceRailCopy(t);
  const previewClassNames = getCollapsedWorkspacePreviewClassNames();

  if (collapsed) {
    return (
      <aside
        aria-label={collapsedRailCopy.railLabel}
        className="relative z-30 flex h-full min-h-0 w-14 min-w-14 max-w-14 shrink-0 flex-col items-center border-r border-border bg-surface-subtle py-3"
      >
        <div className="group relative">
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsedRailCopy.expandLabel}
            aria-label={collapsedRailCopy.expandLabel}
            className="av-icon text-muted"
          >
            <SidebarToggleIcon />
          </button>
          <div className={"av-rail-preview " + previewClassNames.panel} aria-label="Workspace sidebar preview">
            <SessionPaneContent
              activeSessionId={activeSessionId}
              activeConfigPanel={activeConfigPanel}
              activeFilesPanel={activeFilesPanel}
              activeXhsWorkbench={activeXhsWorkbench}
              sessionCount={sessionCount}
              runningThreadIds={runningThreadIds}
              workspaceConfig={workspaceConfig}
              quickStartGuide={quickStartGuide}
              capabilitiesReady={capabilitiesReady}
              onOpenConfigPanel={onOpenConfigPanel}
              operationsNav={operationsNav}
              onOpenXhsWorkbench={onOpenXhsWorkbench}
              onToggleCollapse={onToggleCollapse}
              onSelectSession={onSelectSession}
              onRenameSession={onRenameSession}
              onDeleteSession={onDeleteSession}
              onTogglePinSession={onTogglePinSession}
              preview
            />
          </div>
        </div>
        <DataTaskUserBar
          compact
          quickStartGuide={quickStartGuide}
          onOpenSettings={() => {
            onToggleCollapse();
            onOpenConfigPanel("llm");
          }}
        />
      </aside>
    );
  }

  return (
    <aside
      className="relative z-30 flex h-full min-h-0 shrink-0 flex-col overflow-hidden"
      style={{
        width: leftPanelWidth,
        minWidth: leftPanelWidth,
        maxWidth: leftPanelWidth,
      }}
    >
      <PanelResizeHandle
        edge="right"
        width={leftPanelWidth}
        minWidth={LEFT_PANEL_MIN_WIDTH}
        maxWidth={LEFT_PANEL_MAX_WIDTH}
        label={t("sidebar.resizeSidebar")}
        isResizing={isLeftPanelResizing}
        onResizeStart={onLeftPanelResizeStart}
        onReset={onResetLeftPanelWidth}
      />
      <SessionPaneContent
        activeSessionId={activeSessionId}
        activeConfigPanel={activeConfigPanel}
        activeFilesPanel={activeFilesPanel}
        activeXhsWorkbench={activeXhsWorkbench}
        sessionCount={sessionCount}
        runningThreadIds={runningThreadIds}
        workspaceConfig={workspaceConfig}
        quickStartGuide={quickStartGuide}
        capabilitiesReady={capabilitiesReady}
        onOpenConfigPanel={onOpenConfigPanel}
        operationsNav={operationsNav}
        onOpenXhsWorkbench={onOpenXhsWorkbench}
        onToggleCollapse={onToggleCollapse}
        onSelectSession={onSelectSession}
        onRenameSession={onRenameSession}
        onDeleteSession={onDeleteSession}
        onTogglePinSession={onTogglePinSession}
      />
    </aside>
  );
}

type SessionPaneContentProps = Omit<
  SessionPaneProps,
  | "collapsed"
  | "leftPanelWidth"
  | "isLeftPanelResizing"
  | "onLeftPanelResizeStart"
  | "onResetLeftPanelWidth"
> & {
  preview?: boolean;
};

function SessionPaneContent({
  activeSessionId,
  activeConfigPanel,
  activeFilesPanel,
  activeXhsWorkbench,
  sessionCount,
  runningThreadIds,
  workspaceConfig,
  quickStartGuide,
  capabilitiesReady,
  onOpenConfigPanel,
  operationsNav,
  onOpenXhsWorkbench,
  onToggleCollapse,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onTogglePinSession,
  preview = false,
}: SessionPaneContentProps) {
  const t = useT();
  const currentId = activeConfigPanel || activeFilesPanel || activeXhsWorkbench ? null : activeSessionId;
  const activeShortcut = activeFilesPanel ? "files"
    : activeConfigPanel === "kb" || activeConfigPanel === "skill" || activeConfigPanel === "mcp"
      ? activeConfigPanel : undefined;
  const previewClassNames = getCollapsedWorkspacePreviewClassNames();
  const sidebarResourceNavGroups = getWorkspaceResourceNavGroups({
    t,
    workspaceConfig,
    activeConfigPanel,
    activeXhsWorkbench,
    capabilitiesReady,
    supportsKnowledge: isResourcePanelSupported("kb"),
    supportsMcp: isResourcePanelSupported("mcp"),
    supportsSkills: isResourcePanelSupported("skill"),
  }).filter(group =>
    group.id !== "knowledge" &&
    group.id !== "agent-tools" &&
    group.id !== "xhs-workbench" &&
    group.id !== "models",
  );

  const handleResourceAction = (action: WorkspaceResourceNavAction) => {
    if (action.type === "xhs-workbench") {
      onOpenXhsWorkbench();
      return;
    }
    onOpenConfigPanel(action.panel);
  };

  return (
    <div className={preview ? previewClassNames.content : "av-data-nav"}>
      <div className="av-data-scroll">
        <span className="sr-only">{t("sidebar.brand")} · {t("sidebar.sessionCount", { count: sessionCount })}</span>
        {preview && <button type="button" className="av-expand-rail" onClick={onToggleCollapse}>{t("sidebar.expandToSidebar")}</button>}
        <ModuleLinks activeShortcut={activeShortcut}>
          <nav className="av-nav-list av-resources" data-guide-id="workspace-resources" aria-label={t("sidebar.workspaceResources")}>
            <OperationsMenu {...operationsNav} />
            {sidebarResourceNavGroups.map((group) => (
              <ResourceNavCard key={group.id} group={group} onAction={handleResourceAction} />
            ))}
          </nav>
        </ModuleLinks>

        <History dataPane={{
          activeId: currentId,
          renderRow: (session, onMove) => (
            <SessionListItem
              session={session}
              active={session.id === currentId}
              running={runningThreadIds.has(session.threadId)}
              onMove={onMove}
              onSelect={() => onSelectSession(session.id)}
              onRename={(title) => onRenameSession(session.id, title)}
              onDelete={() => onDeleteSession(session.id)}
              onTogglePin={() => onTogglePinSession(session.id)}
            />
          ),
        }}/>
      </div>
      {!preview ? (
        <DataTaskUserBar
          onOpenSettings={() => onOpenConfigPanel("llm")}
          quickStartGuide={quickStartGuide}
        />
      ) : null}
    </div>
  );
}

function WorkspaceFilesLibraryPanel({
  sessionId,
  onBack,
  onFilesChange,
  onPreviewFile,
}: {
  sessionId?: string | null;
  onBack: () => void;
  onFilesChange: (files: FileAssetRefDto[]) => void;
  onPreviewFile?: (file: FileAssetRefDto) => void;
}) {
  const t = useT();
  return (
    <div className="av-resource-page">
      <div className="av-resource-header">
        <button
          type="button"
          onClick={onBack}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-light transition hover:bg-surface-subtle hover:text-foreground"
          aria-label={t("common.backToWorkspace")}
          title={t("common.backToWorkspace")}
        >
          <ChevronIcon direction="left" />
        </button>
        <span className="av-resource-icon"><WorkspaceResourceIcon icon="assets" /></span>
        <div className="min-w-0">
          <h2 className={panelTitleClass}>{t("assets.title")}</h2>
          <p className="text-xs text-muted-light">{t("assets.description")}</p>
        </div>
      </div>
      <div className="av-resource-body">
        <WorkspaceFileAssetsPanel
          sessionId={sessionId}
          onFilesChange={onFilesChange}
          onPreviewFile={onPreviewFile}
        />
      </div>
    </div>
  );
}

function WorkspaceConfigPanel({
  panel,
  items,
  workspaceConfig,
  datasourceTypes,
  loading,
  onAdd,
  onBack,
  onSwitchPanel,
  onOpenOperations,
  onQuote,
  onSaveItem,
  onDeleteItem,
  onTestItem,
  onIntrospect,
  onReindex,
  onUploadKnowledgeFile,
  onListKnowledgeFiles,
  onDeleteKnowledgeFile,
  onRetryKnowledgeFile,
  onReplaceSkill,
  onValidateSkill,
}: {
  panel: WorkspaceConfigPanelKey;
  items: WorkspaceConfigItem[];
  workspaceConfig: WorkspaceConfigStore;
  datasourceTypes: DatasourceTypeDto[];
  loading?: boolean;
  onAdd: (
    payload: {
      name: string;
      description: string;
      enabled?: boolean;
      settings?: Record<string, string>;
    },
    skillFile?: File,
  ) => Promise<string>;
  onBack: () => void;
  onSwitchPanel: (panel: WorkspaceConfigPanelKey) => void;
  onOpenOperations: OperationsNav["open"];
  onQuote: (text: string) => void;
  onSaveItem: (item: WorkspaceConfigItem) => Promise<WorkspaceConfigItem>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onTestItem: (itemId: string) => Promise<Record<string, unknown>>;
  onIntrospect?: (itemId: string) => Promise<void>;
  onReindex?: (itemId: string) => Promise<void>;
  onUploadKnowledgeFile?: (itemId: string, file: File) => Promise<void>;
  onListKnowledgeFiles?: (itemId: string) => Promise<{ documents: KnowledgeDocumentDto[] }>;
  onDeleteKnowledgeFile?: (itemId: string, documentId: string) => Promise<void>;
  onRetryKnowledgeFile?: (itemId: string, documentId: string) => Promise<void>;
  onReplaceSkill?: (itemId: string, file: File) => Promise<void>;
  onValidateSkill?: (itemId: string) => Promise<void>;
}) {
  const t = useT();
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [draftItem, setDraftItem] = useState<WorkspaceConfigItem | null>(null);
  const [editDraftItem, setEditDraftItem] = useState<WorkspaceConfigItem | null>(null);
  const [pendingSkillFile, setPendingSkillFile] = useState<File | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [testResult, setTestResult] = useState<ConfigTestPresentation | null>(null);
  const [dbGalleryOpen, setDbGalleryOpen] = useState(false);
  const [explorerItemId, setExplorerItemId] = useState<string | null>(null);
  const [mcpTab, setMcpTab] = useState<"data" | "general">("data");
  const [showGraph, setShowGraph] = useState(false);
  const [library, setLibrary] = useState<"feishu" | "volcengine" | null>(null);
  const [kbDocumentsItemId, setKbDocumentsItemId] = useState<string | null>(null);

  useEffect(() => {
    setDetailItemId(null);
    setDraftItem(null);
    setEditDraftItem(null);
    setPendingSkillFile(null);
    setPanelError(null);
    setTestResult(null);
    setShowGraph(false);
    setLibrary(null);
    setDbGalleryOpen(false);
    setExplorerItemId(null);
    setKbDocumentsItemId(null);
  }, [panel]);

  useEffect(() => {
    if (!detailItemId || detailItemId === NEW_CONFIG_ITEM_ID) {
      setEditDraftItem(null);
      return;
    }
    const saved = items.find((entry) => entry.id === detailItemId);
    if (!saved) return;
    setEditDraftItem((current) => {
      if (!current || current.id !== detailItemId) {
        return saved;
      }
      if (workspaceConfigItemDraftEquals(current, saved)) {
        return saved;
      }
      return current;
    });
  }, [detailItemId, items]);

  const isCreating = detailItemId === NEW_CONFIG_ITEM_ID;
  const savedItem =
    !isCreating && detailItemId
      ? items.find((item) => item.id === detailItemId) ?? null
      : null;
  const detailItem = isCreating ? draftItem : editDraftItem ?? savedItem;
  const explorerItem =
    panel === "db" && explorerItemId
      ? items.find((entry) => entry.id === explorerItemId) ?? null
      : null;
  const kbDocumentsItem =
    panel === "kb" && kbDocumentsItemId
      ? items.find((entry) => entry.id === kbDocumentsItemId) ?? null
      : null;

  const titles: Record<typeof panel, string> = {
    db: t("configPanel.titles.db"),
    kb: t("configPanel.titles.kb"),
    mcp: t("configPanel.titles.mcp"),
    skill: t("configPanel.titles.skill"),
    llm: t("configPanel.titles.llm"),
  };

  const detailTitles: Record<typeof panel, string> = {
    db: t("configPanel.detailTitles.db"),
    kb: t("configPanel.detailTitles.kb"),
    mcp: t("configPanel.detailTitles.mcp"),
    skill: t("configPanel.detailTitles.skill"),
    llm: t("configPanel.detailTitles.llm"),
  };

  const descriptions: Record<typeof panel, string> = {
    db: t("configPanel.descriptions.db"),
    kb: t("configPanel.descriptions.kb"),
    mcp: t("configPanel.descriptions.mcp"),
    skill: t("configPanel.descriptions.skill"),
    llm: t("configPanel.descriptions.llm"),
  };

  const addLabels: Record<typeof panel, string> = {
    db: t("configPanel.addLabels.db"),
    kb: t("configPanel.addLabels.kb"),
    mcp: t("configPanel.addLabels.mcp"),
    skill: t("configPanel.addLabels.skill"),
    llm: t("configPanel.addLabels.llm"),
  };

  const openCreate = () => {
    if (panel === "db") {
      setDbGalleryOpen(true);
      setExplorerItemId(null);
      return;
    }
    if (panel === "kb") {
      setKbDocumentsItemId(null);
    }
    setDraftItem({
      id: NEW_CONFIG_ITEM_ID,
      name: "",
      description: "",
      enabled: true,
      settings: { ...defaultSettingsForKind(panel), ...(panel === "mcp" ? { mcpCategory: mcpTab } : {}) },
    });
    setDetailItemId(NEW_CONFIG_ITEM_ID);
  };

  const openDbCreateFromType = (type: DatasourceTypeDto) => {
    setDraftItem({
      id: NEW_CONFIG_ITEM_ID,
      name: t("configPanel.datasourceSuffix", { label: type.label }),
      description: type.description ?? t("configPanel.customDataSource"),
      enabled: true,
      settings: buildDatasourceSettingsForType(type),
    });
    setDbGalleryOpen(false);
    setExplorerItemId(null);
    setDetailItemId(NEW_CONFIG_ITEM_ID);
  };

  const handleHeaderBack = () => {
    if (library) {
      setLibrary(null);
      return;
    }
    if (detailItem) {
      if (panel === "db") {
        onBack();
        return;
      }
      setDetailItemId(null);
      setDraftItem(null);
      setEditDraftItem(null);
      setTestResult(null);
      return;
    }
    if (dbGalleryOpen) {
      setDbGalleryOpen(false);
      return;
    }
    if (explorerItem) {
      setExplorerItemId(null);
      return;
    }
    if (kbDocumentsItem) {
      setKbDocumentsItemId(null);
      return;
    }
    onBack();
  };

  const handleSaveEdit = async () => {
    if (!editDraftItem) return;
    setActionBusy(true);
    setPanelError(null);
    try {
      const saved = await onSaveItem(editDraftItem);
      setEditDraftItem(saved);
      if (panel === "mcp") setMcpTab(mcpCategory(saved));
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : t("configPanel.saveFailed"));
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelEdit = () => {
    if (savedItem) {
      setEditDraftItem(savedItem);
    }
    setPanelError(null);
  };

  const handleCreate = async () => {
    if (!draftItem) return;
    const name = draftItem.name.trim();
    if (!name) return;
    setActionBusy(true);
    setPanelError(null);
    try {
      const createdId = await onAdd(
        {
          name,
          description: draftItem.description.trim() || t("configPanel.customConfigurationItem"),
          enabled: draftItem.enabled,
          settings: draftItem.settings,
        },
        panel === "skill" ? pendingSkillFile ?? undefined : undefined,
      );
      if (panel === "mcp") setMcpTab(mcpCategory(draftItem));
      setDetailItemId(createdId);
      setDraftItem(null);
      setPendingSkillFile(null);
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : t("configPanel.createFailed"));
    } finally {
      setActionBusy(false);
    }
  };

  if (panel === "mcp" && showGraph) {
    return <DataLinkPanel onBack={() => setShowGraph(false)} onOpenMcpSettings={() => setShowGraph(false)} />;
  }
  return (
    <div className="av-resource-page flex-1">
      <header className="av-resource-header">
        <button
          type="button"
          onClick={handleHeaderBack}
          aria-label={detailItem || dbGalleryOpen || explorerItem || kbDocumentsItem || library ? t("configPanel.backToList", { panel: titles[panel] }) : t("common.backToWorkspace")}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <ChevronIcon direction="left" />
        </button>
        <span className="av-resource-icon">
          <WorkspaceResourceIcon
            icon={
              panel === "kb"
                ? "book"
                : panel === "llm"
                  ? "models"
                  : panel === "db"
                    ? "database"
                    : "tools"
            }
          />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-slate-950">
            {detailItem
              ? isCreating
                ? addLabels[panel]
                : detailItem.name || titles[panel]
              : dbGalleryOpen
                ? t("configPanel.chooseDataSource")
                : explorerItem
                  ? explorerItem.name || t("configPanel.dataSourceBrowser")
                : kbDocumentsItem
                  ? kbDocumentsItem.name || t("configPanel.knowledgeDocuments")
              : library ? t(library === "feishu" ? "configPanel.feishu" : "configPanel.volcengine") : titles[panel]}
          </h2>
          <p className="text-xs text-slate-500">
            {detailItem
              ? detailTitles[panel]
              : dbGalleryOpen
                ? t("configPanel.pickAdapter")
                : explorerItem
                  ? t("configPanel.browseSchema")
                  : kbDocumentsItem
                    ? t("configPanel.browseKnowledgeDocuments")
                  : library ? t("configPanel.demoKnowledge") : t("configPanel.workspaceConfiguration")}
          </p>
        </div>
      </header>

      <div className="av-resource-body">
        <div className="w-full space-y-4">
          {panelError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {panelError}
            </div>
          ) : null}
          {loading ? (
            <p className="text-sm text-slate-500">{t("configPanel.loading")}</p>
          ) : null}
          {(panel === "mcp" || panel === "skill") && !detailItem ? (
            <AgentToolsTabs
              activePanel={panel}
              category={mcpTab}
              dataCount={workspaceConfig.mcp.filter(item => mcpCategory(item) === "data").length}
              generalCount={workspaceConfig.mcp.filter(item => mcpCategory(item) === "general").length}
              skillCount={workspaceConfig.skill.length}
              onSelect={(tab) => {
                if (tab === "skill") onSwitchPanel(tab);
                else {
                  setMcpTab(tab);
                  setPanelError(null);
                  onSwitchPanel("mcp");
                }
              }}
            />
          ) : null}

          {dbGalleryOpen ? (
            <DatasourceTypeGallery
              types={datasourceTypes}
              onSelect={openDbCreateFromType}
            />
          ) : explorerItem ? (
            <DatasourceExplorerPanel
              item={explorerItem}
              onBack={() => setExplorerItemId(null)}
              onEdit={() => {
                setExplorerItemId(null);
                setDetailItemId(explorerItem.id);
              }}
              onTest={async () => {
                setActionBusy(true);
                setPanelError(null);
                try {
                  await onTestItem(explorerItem.id);
                } catch (error) {
                  setPanelError(formatConfigTestError(error, t).details[0] ?? t("configPanel.testFailed"));
                } finally {
                  setActionBusy(false);
                }
              }}
              onIntrospect={
                onIntrospect
                  ? async () => {
                      setActionBusy(true);
                      setPanelError(null);
                      try {
                        await onIntrospect(explorerItem.id);
                      } catch (error) {
                        setPanelError(error instanceof Error ? error.message : t("configPanel.schemaSyncFailed"));
                      } finally {
                        setActionBusy(false);
                      }
                    }
                  : undefined
              }
            />
          ) : kbDocumentsItem && onUploadKnowledgeFile && onListKnowledgeFiles ? (
            <KnowledgeDocumentsPanel
              item={kbDocumentsItem}
              onBack={() => setKbDocumentsItemId(null)}
              onEdit={() => {
                setKbDocumentsItemId(null);
                setDetailItemId(kbDocumentsItem.id);
              }}
              onUpload={(file) => onUploadKnowledgeFile(kbDocumentsItem.id, file)}
              onList={() => onListKnowledgeFiles(kbDocumentsItem.id)}
              onReindex={
                onReindex
                  ? async () => {
                      await onReindex(kbDocumentsItem.id);
                    }
                  : undefined
              }
              onDeleteDocument={
                onDeleteKnowledgeFile
                  ? (documentId) => onDeleteKnowledgeFile(kbDocumentsItem.id, documentId)
                  : undefined
              }
              onRetryDocument={
                onRetryKnowledgeFile
                  ? (documentId) => onRetryKnowledgeFile(kbDocumentsItem.id, documentId)
                  : undefined
              }
            />
          ) : detailItem ? (
            <ConfigItemDetailView
              item={detailItem}
              savedItem={savedItem}
              mode={isCreating ? "create" : "edit"}
              panel={panel}
              workspaceConfig={workspaceConfig}
              onCreate={() => {
                void handleCreate();
              }}
              createDisabled={
                actionBusy || (panel === "skill" && isCreating && !pendingSkillFile)
              }
              onUpdate={(patch) => {
                if (isCreating) {
                  setDraftItem((current) =>
                    current
                      ? {
                          ...current,
                          ...patch,
                          settings: patch.settings
                            ? { ...current.settings, ...patch.settings }
                            : current.settings,
                        }
                      : current,
                  );
                  return;
                }
                setEditDraftItem((current) =>
                  current
                    ? {
                        ...current,
                        ...patch,
                        settings: patch.settings
                          ? { ...current.settings, ...patch.settings }
                          : current.settings,
                      }
                    : current,
                );
              }}
              onSave={
                !isCreating
                  ? () => {
                      void handleSaveEdit();
                    }
                  : undefined
              }
              onCancel={!isCreating ? handleCancelEdit : undefined}
              saveBusy={actionBusy}
              onDelete={
                !isCreating && !(panel === "skill" && detailItem.builtin)
                  ? async () => {
                      setActionBusy(true);
                      try {
                        await onDeleteItem(detailItem.id);
                        setDetailItemId(null);
                      } catch (error) {
                        setPanelError(
                          error instanceof Error ? error.message : t("configPanel.deleteFailed"),
                        );
                      } finally {
                        setActionBusy(false);
                      }
                    }
                  : undefined
              }
              onTest={
                !isCreating
                  ? async () => {
                      setActionBusy(true);
                      setPanelError(null);
                      setTestResult(null);
                      try {
                        const result = await onTestItem(detailItem.id);
                        setTestResult(formatConfigTestResult(panel, result, t));
                      } catch (error) {
                        setTestResult(formatConfigTestError(error, t));
                      } finally {
                        setActionBusy(false);
                      }
                    }
                  : undefined
              }
              testBusy={actionBusy}
              testResult={testResult}
              onIntrospect={
                !isCreating && onIntrospect
                  ? async () => {
                      setActionBusy(true);
                      try {
                        await onIntrospect(detailItem.id);
                      } catch (error) {
                        setPanelError(
                          error instanceof Error ? error.message : t("configPanel.schemaSyncFailed"),
                        );
                      } finally {
                        setActionBusy(false);
                      }
                    }
                  : undefined
              }
              onReindex={
                !isCreating && onReindex
                  ? async () => {
                      setActionBusy(true);
                      try {
                        await onReindex(detailItem.id);
                      } catch (error) {
                        setPanelError(
                          error instanceof Error ? error.message : t("configPanel.reindexFailed"),
                        );
                      } finally {
                        setActionBusy(false);
                      }
                    }
                  : undefined
              }
              onUploadKnowledgeFile={
                !isCreating && onUploadKnowledgeFile
                  ? async (file) => {
                      setActionBusy(true);
                      setPanelError(null);
                      try {
                        await onUploadKnowledgeFile(detailItem.id, file);
                      } catch (error) {
                        setPanelError(
                          error instanceof Error ? error.message : t("configPanel.uploadFailed"),
                        );
                        throw error;
                      } finally {
                        setActionBusy(false);
                      }
                    }
                  : undefined
              }
              onReplaceSkill={
                !isCreating && onReplaceSkill
                  ? async (file) => {
                      setActionBusy(true);
                      try {
                        await onReplaceSkill(detailItem.id, file);
                      } catch (error) {
                        setPanelError(
                          error instanceof Error ? error.message : t("configPanel.replaceSkillFailed"),
                        );
                      } finally {
                        setActionBusy(false);
                      }
                    }
                  : undefined
              }
              onValidateSkill={
                !isCreating && onValidateSkill
                  ? async () => {
                      setActionBusy(true);
                      try {
                        await onValidateSkill(detailItem.id);
                      } catch (error) {
                        setPanelError(
                          error instanceof Error ? error.message : t("configPanel.validationFailed"),
                        );
                      } finally {
                        setActionBusy(false);
                      }
                    }
                  : undefined
              }
              onSelectSkillFile={
                isCreating && panel === "skill"
                  ? (file) => setPendingSkillFile(file)
                  : undefined
              }
            />
          ) : (
            <>
              {panel !== "kb" && panel !== "mcp" && <p className="text-sm leading-6 text-slate-500">{descriptions[panel]}</p>}
              {panel === "db" ? (
                <DatasourceConfigList
                  items={items}
                  datasourceTypes={datasourceTypes}
                  testBusy={actionBusy}
                  onAdd={openCreate}
                  onBrowse={(itemId) => setExplorerItemId(itemId)}
                  onEdit={(itemId) => setDetailItemId(itemId)}
                  onTest={(itemId) => {
                    if (actionBusy) return;
                    setActionBusy(true);
                    setPanelError(null);
                    void onTestItem(itemId)
                      .catch((error) => {
                        setPanelError(
                          formatConfigTestError(error, t).details[0] ?? t("configPanel.testFailed"),
                        );
                      })
                      .finally(() => {
                        setActionBusy(false);
                      });
                  }}
                />
              ) : panel === "kb" ? (
                <>
                <DemoKnowledge active={library} onSelect={setLibrary} onQuote={onQuote} onOpenOperations={onOpenOperations}/>
                {!library && <KnowledgeConfigList
                  items={items}
                  uploadBusy={actionBusy}
                  onAdd={openCreate}
                  onBrowse={(itemId) => setKbDocumentsItemId(itemId)}
                  onEdit={(itemId) => setDetailItemId(itemId)}
                  onUpload={
                    onUploadKnowledgeFile
                      ? async (itemId, file) => {
                          setActionBusy(true);
                          setPanelError(null);
                          try {
                            await onUploadKnowledgeFile(itemId, file);
                          } catch (error) {
                            setPanelError(
                              error instanceof Error ? error.message : t("configPanel.uploadFailed"),
                            );
                            throw error;
                          } finally {
                            setActionBusy(false);
                          }
                        }
                      : undefined
                  }
                  onReindex={
                    onReindex
                      ? async (itemId) => {
                          setActionBusy(true);
                          setPanelError(null);
                          try {
                            await onReindex(itemId);
                          } catch (error) {
                            setPanelError(
                              error instanceof Error ? error.message : t("configPanel.reindexFailed"),
                            );
                          } finally {
                            setActionBusy(false);
                          }
                        }
                      : undefined
                  }
                />}
                </>
              ) : panel === "mcp" ? (
                <McpConfigList
                  items={items.filter(item => mcpCategory(item) === mcpTab)}
                  category={mcpTab}
                  onOpenGraph={() => setShowGraph(true)}
                  testBusy={actionBusy}
                  onAdd={openCreate}
                  onEdit={(itemId) => setDetailItemId(itemId)}
                  onTest={(itemId) => {
                    if (actionBusy) return;
                    setActionBusy(true);
                    setPanelError(null);
                    void onTestItem(itemId)
                      .catch((error) => {
                        setPanelError(
                          formatConfigTestError(error, t).details[0] ?? t("configPanel.testFailed"),
                        );
                      })
                      .finally(() => {
                        setActionBusy(false);
                      });
                  }}
                />
              ) : panel === "skill" ? (
                <SkillConfigList
                  items={items}
                  actionBusy={actionBusy}
                  onAdd={openCreate}
                  onEdit={(itemId) => setDetailItemId(itemId)}
                  onValidate={
                    onValidateSkill
                      ? async (itemId) => {
                          setActionBusy(true);
                          setPanelError(null);
                          try {
                            await onValidateSkill(itemId);
                          } catch (error) {
                            setPanelError(
                              error instanceof Error
                                ? error.message
                                : t("configPanel.validationFailed"),
                            );
                          } finally {
                            setActionBusy(false);
                          }
                        }
                      : undefined
                  }
                />
              ) : (
                <ModelConfigList
                  items={items}
                  testBusy={actionBusy}
                  onAdd={openCreate}
                  onEdit={(itemId) => setDetailItemId(itemId)}
                  onTest={(itemId) => {
                    if (actionBusy) return;
                    setActionBusy(true);
                    setPanelError(null);
                    void onTestItem(itemId)
                      .catch((error) => {
                        setPanelError(
                          formatConfigTestError(error, t).details[0] ?? t("configPanel.testFailed"),
                        );
                      })
                      .finally(() => {
                        setActionBusy(false);
                      });
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function AgentToolsTabs({
  activePanel, category, dataCount, generalCount, skillCount, onSelect,
}: {
  activePanel: "mcp" | "skill";
  category: "data" | "general";
  dataCount: number;
  generalCount: number;
  skillCount: number;
  onSelect: (tab: "data" | "general" | "skill") => void;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="av-resource-tabs">
        {([
          ["data", t("configPanel.dataMcp"), dataCount],
          ["general", t("configPanel.generalMcp"), generalCount],
        ] as const).map(([tab, label, count]) => (
          <button key={tab} type="button" onClick={() => onSelect(tab)}
            aria-pressed={activePanel === "mcp" && category === tab}>
            {label}<span className="ml-1.5 text-xs tabular-nums">{count}</span>
          </button>
        ))}
      </div>
      <button type="button" className="av-resource-action" aria-pressed={activePanel === "skill"}
        onClick={() => onSelect("skill")}>
        <Wrench size={14} aria-hidden/>{t("configPanel.skillsManager")} · {skillCount}
      </button>
    </div>
  );
}

function DatasourceConfigList({
  items,
  datasourceTypes,
  onAdd,
  onBrowse,
  onEdit,
  onTest,
  testBusy = false,
}: {
  items: WorkspaceConfigItem[];
  datasourceTypes: DatasourceTypeDto[];
  onAdd: () => void;
  onBrowse: (itemId: string) => void;
  onEdit: (itemId: string) => void;
  onTest: (itemId: string) => void;
  testBusy?: boolean;
}) {
  const t = useT();
  const typeLabelByName = new Map(datasourceTypes.map((type) => [type.name, type.label]));

  return (
    <div className="space-y-3">
      <div className="av-resource-toolbar">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">{t("configPanel.configuredDataSources")}</h3>
          <p className="mt-1 text-xs text-slate-600">
            {t("configPanel.configuredDataSourcesHelp")}
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="av-resource-add"
        >
          <Plus size={15} strokeWidth={1.8} aria-hidden />
          {t("configPanel.addDataSource")}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="av-resource-empty">
          <p className="text-sm font-medium text-slate-700">{t("configPanel.noDataSources")}</p>
          <p className="mt-1 text-xs text-slate-500">{t("configPanel.startFromGallery")}</p>
        </div>
      ) : (
        <div className={DATASOURCE_CARD_GRID_CLASS}>
          {items.map((item) => {
            const type = item.settings?.type ?? "unknown";
            const typeLabel = typeLabelByName.get(type) ?? type;
            const status = workspaceConfigItemStatusBadge(item, t);
            const connection = summarizeDatasourceConnection(item);
            return (
              <article
                key={item.id}
                className="av-resource-card"
              >
                <div className="flex items-start gap-3">
                  <DatasourceTypeIcon
                    typeName={type}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                    iconClassName="h-6 w-6 object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="truncate text-sm font-semibold text-slate-950">{item.name}</h4>
                      {status ? (
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{item.id}</p>
                    <p className="mt-2 truncate text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{typeLabel}</span>
                      {connection ? ` · ${connection}` : ""}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-slate-500">
                      <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                        {item.enabled ? t("configPanel.workspaceDefault") : t("configPanel.disabledByDefault")}
                      </span>
                      {item.hasSecret ? (
                        <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-emerald-700">
                          {t("configPanel.secretSaved")}
                        </span>
                      ) : null}
                      <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                        {t("configPanel.browseSchemaAndData")}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="av-resource-actions">
                  <button
                    type="button"
                    disabled={testBusy}
                    onClick={() => onTest(item.id)}
                    className={`${btnSecondaryClass} disabled:opacity-50`}
                  >
                    {t("common.test")}
                  </button>
                  <button type="button" onClick={() => onEdit(item.id)} className={btnSecondaryClass}>
                    {t("common.edit")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onBrowse(item.id)}
                    className={CONFIG_CARD_PRIMARY_BUTTON_CLASS}
                  >
                    {t("common.browse")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function KnowledgeConfigList({
  items,
  onAdd,
  onBrowse,
  onEdit,
  onUpload,
  onReindex,
  uploadBusy = false,
}: {
  items: WorkspaceConfigItem[];
  onAdd: () => void;
  onBrowse: (itemId: string) => void;
  onEdit: (itemId: string) => void;
  onUpload?: (itemId: string, file: File) => Promise<void>;
  onReindex?: (itemId: string) => Promise<void>;
  uploadBusy?: boolean;
}) {
  const t = useT();
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const handleUpload = async (itemId: string, file: File | undefined) => {
    if (!file || !onUpload) return;
    setUploadingId(itemId);
    try {
      await onUpload(itemId, file);
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="av-resource-toolbar">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">{t("configPanel.configuredKnowledgeBases")}</h3>
          <p className="mt-1 text-xs text-slate-600">
            {t("configPanel.configuredKnowledgeBasesHelp")}
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="av-resource-add"
        >
          <Plus size={15} strokeWidth={1.8} aria-hidden />
          {t("configPanel.addKnowledgeBase")}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="av-resource-empty">
          <p className="text-sm font-medium text-slate-700">{t("configPanel.noKnowledgeBases")}</p>
          <p className="mt-1 text-xs text-slate-500">{t("configPanel.startKnowledgeBase")}</p>
        </div>
      ) : (
        <div className={DATASOURCE_CARD_GRID_CLASS}>
          {items.map((item) => {
            const status = workspaceConfigItemStatusBadge(item, t);
            const indexStatus = item.settings?.indexStatus || item.status || "empty";
            const provider = item.settings?.embeddingProvider || "—";
            const model = item.settings?.embeddingModel || "—";
            const busy = uploadBusy || uploadingId === item.id;
            return (
              <article
                key={item.id}
                className="av-resource-card"
              >
                <div className="flex items-start gap-3">
                  <span className="av-resource-icon">
                    <WorkspaceResourceIcon icon="book" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="truncate text-sm font-semibold text-slate-950">{item.name}</h4>
                      {status ? (
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{item.id}</p>
                    <p className="mt-2 truncate text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{provider}</span>
                      {` · ${model}`}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-slate-500">
                      <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                        {item.enabled ? t("configPanel.workspaceDefault") : t("configPanel.disabledByDefault")}
                      </span>
                      {item.hasSecret ? (
                        <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-emerald-700">
                          {t("configPanel.secretSaved")}
                        </span>
                      ) : null}
                      <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                        {t("configPanel.indexStatusLabel", { status: indexStatus })}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="av-resource-actions">
                  {onReindex ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onReindex(item.id)}
                      className={`${btnSecondaryClass} disabled:opacity-50`}
                    >
                      {t("configPanel.reindex")}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => onEdit(item.id)} className={btnSecondaryClass}>
                    {t("common.edit")}
                  </button>
                  {onUpload ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => inputRefs.current[item.id]?.click()}
                      className={`${btnSecondaryClass} disabled:opacity-50`}
                    >
                      {uploadingId === item.id
                        ? t("configPanel.uploading")
                        : t("configPanel.uploadAndVectorize")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onBrowse(item.id)}
                    className={CONFIG_CARD_PRIMARY_BUTTON_CLASS}
                  >
                    {t("configPanel.viewDocuments")}
                  </button>
                  {onUpload ? (
                    <input
                      ref={(node) => {
                        inputRefs.current[item.id] = node;
                      }}
                      type="file"
                      accept=".txt,.md,.csv,.tsv,.json,.yaml,.yml,.pdf,text/plain,text/markdown,text/csv,application/json,application/pdf"
                      className="hidden"
                      onChange={(event) => {
                        void handleUpload(item.id, event.target.files?.[0]).catch(() => undefined);
                        event.target.value = "";
                      }}
                    />
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function summarizeMcpConnection(item: WorkspaceConfigItem): string {
  const settings = normalizeMcpSettings(item.settings);
  if (settings.transport === "stdio") {
    return [settings.transport, settings.command].filter(Boolean).join(" · ");
  }
  return [settings.transport, settings.serverUrl || settings.apiUrl].filter(Boolean).join(" · ");
}

function summarizeSkillPackage(item: WorkspaceConfigItem, builtinLabel: string): string {
  const settings = normalizeSkillSettings(item.settings);
  if (item.builtin || settings.packageSource?.startsWith("builtin://")) {
    return builtinLabel;
  }
  return [settings.packageFormat, settings.packageFileName || settings.packageSource || item.description]
    .filter(Boolean)
    .join(" · ");
}

function summarizeModelProfile(item: WorkspaceConfigItem, serverEnvLabel: string): string {
  if (item.builtin) return serverEnvLabel;
  const settings = normalizeLlmSettings(item.settings);
  return [settings.provider, settings.modelName].filter(Boolean).join(" · ");
}

function McpConfigList({
  category,
  onOpenGraph,
  items,
  onAdd,
  onEdit,
  onTest,
  testBusy = false,
}: {
  category: "data" | "general";
  onOpenGraph: () => void;
  items: WorkspaceConfigItem[];
  onAdd: () => void;
  onEdit: (itemId: string) => void;
  onTest: (itemId: string) => void;
  testBusy?: boolean;
}) {
  const t = useT();

  return (
    <div className="space-y-3">
      <div className="av-resource-toolbar">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">{t(category === "data" ? "configPanel.dataConnections" : "configPanel.generalConnections")}</h3>
          <p className="mt-1 text-xs text-slate-600">{t(category === "data" ? "configPanel.dataConnectionsHelp" : "configPanel.generalConnectionsHelp")}</p>
        </div>
        {category === "data" && (
          <button type="button" className="av-resource-action" onClick={onOpenGraph}>
            <Network size={15} aria-hidden/>{t("configPanel.openGraph")}
          </button>
        )}
        <button
          type="button"
          onClick={onAdd}
          className="av-resource-add"
        >
          <Plus size={15} strokeWidth={1.8} aria-hidden />
          {t(category === "data" ? "configPanel.addDataMcp" : "configPanel.addGeneralMcp")}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="av-resource-empty">
          <p className="text-sm font-medium text-slate-700">{t("configPanel.noMcpServers")}</p>
          <p className="mt-1 text-xs text-slate-500">{t(category === "data" ? "configPanel.startDataMcp" : "configPanel.startMcpServer")}</p>
        </div>
      ) : (
        <div className={DATASOURCE_CARD_GRID_CLASS}>
          {items.map((item) => {
            const status = workspaceConfigItemStatusBadge(item, t);
            const connection = summarizeMcpConnection(item);
            return (
              <article
                key={item.id}
                className="av-resource-card"
              >
                <div className="flex items-start gap-3">
                  <span className="av-resource-icon">
                    <WorkspaceResourceIcon icon="tools" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="truncate text-sm font-semibold text-slate-950">{item.name}</h4>
                      {status ? (
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{item.id}</p>
                    <p className="mt-2 truncate text-xs text-slate-600">{connection || item.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-slate-500">
                      <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                        {item.enabled ? t("configPanel.workspaceDefault") : t("configPanel.disabledByDefault")}
                      </span>
                      {item.hasSecret ? (
                        <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-emerald-700">
                          {t("configPanel.secretSaved")}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="av-resource-actions">
                  <button
                    type="button"
                    disabled={testBusy}
                    onClick={() => onTest(item.id)}
                    className={`${btnSecondaryClass} disabled:opacity-50`}
                  >
                    {t("common.test")}
                  </button>
                  <button type="button" onClick={() => onEdit(item.id)} className={CONFIG_CARD_PRIMARY_BUTTON_CLASS}>
                    {t("common.edit")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SkillConfigList({
  items,
  onAdd,
  onEdit,
  onValidate,
  actionBusy = false,
}: {
  items: WorkspaceConfigItem[];
  onAdd: () => void;
  onEdit: (itemId: string) => void;
  onValidate?: (itemId: string) => Promise<void>;
  actionBusy?: boolean;
}) {
  const t = useT();
  const builtinLabel = t("configPanel.builtinBadge");

  return (
    <div className="space-y-3">
      <div className="av-resource-toolbar">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">{t("configPanel.configuredSkills")}</h3>
          <p className="mt-1 text-xs text-slate-600">{t("configPanel.configuredSkillsHelp")}</p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="av-resource-add"
        >
          <Plus size={15} strokeWidth={1.8} aria-hidden />
          {t("configPanel.addSkill")}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="av-resource-empty">
          <p className="text-sm font-medium text-slate-700">{t("configPanel.noSkills")}</p>
          <p className="mt-1 text-xs text-slate-500">{t("configPanel.startSkill")}</p>
        </div>
      ) : (
        <div className={DATASOURCE_CARD_GRID_CLASS}>
          {items.map((item) => {
            const status = workspaceConfigItemStatusBadge(item, t);
            const summary = summarizeSkillPackage(item, builtinLabel);
            return (
              <article
                key={item.id}
                className="av-resource-card"
              >
                <div className="flex items-start gap-3">
                  <span className="av-resource-icon">
                    <WorkspaceResourceIcon icon="tools" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="truncate text-sm font-semibold text-slate-950">{item.name}</h4>
                      {status ? (
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{item.id}</p>
                    <p className="mt-2 truncate text-xs text-slate-600">{summary || item.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-slate-500">
                      <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                        {item.enabled ? t("configPanel.workspaceDefault") : t("configPanel.disabledByDefault")}
                      </span>
                      {item.builtin ? (
                        <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                          {builtinLabel}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="av-resource-actions">
                  {onValidate ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void onValidate(item.id)}
                      className={`${btnSecondaryClass} disabled:opacity-50`}
                    >
                      {t("configPanel.validateSemantics")}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => onEdit(item.id)} className={CONFIG_CARD_PRIMARY_BUTTON_CLASS}>
                    {t("common.edit")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ModelConfigList({
  items,
  onAdd,
  onEdit,
  onTest,
  testBusy = false,
}: {
  items: WorkspaceConfigItem[];
  onAdd: () => void;
  onEdit: (itemId: string) => void;
  onTest: (itemId: string) => void;
  testBusy?: boolean;
}) {
  const t = useT();
  const serverEnvLabel = t("configPanel.serverEnvVars");

  return (
    <div className="space-y-3">
      <div className="av-resource-toolbar">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">{t("configPanel.configuredModels")}</h3>
          <p className="mt-1 text-xs text-slate-600">{t("configPanel.configuredModelsHelp")}</p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="av-resource-add"
        >
          <Plus size={15} strokeWidth={1.8} aria-hidden />
          {t("configPanel.addModel")}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="av-resource-empty">
          <p className="text-sm font-medium text-slate-700">{t("configPanel.noModels")}</p>
          <p className="mt-1 text-xs text-slate-500">{t("configPanel.startModel")}</p>
        </div>
      ) : (
        <div className={DATASOURCE_CARD_GRID_CLASS}>
          {items.map((item) => {
            const status = workspaceConfigItemStatusBadge(item, t);
            const summary = summarizeModelProfile(item, serverEnvLabel);
            return (
              <article
                key={item.id}
                className="av-resource-card"
              >
                <div className="flex items-start gap-3">
                  <span className="av-resource-icon">
                    <WorkspaceResourceIcon icon="models" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="truncate text-sm font-semibold text-slate-950">{item.name}</h4>
                      {status ? (
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{item.id}</p>
                    <p className="mt-2 truncate text-xs text-slate-600">{summary || item.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-slate-500">
                      <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                        {item.enabled ? t("configPanel.workspaceDefault") : t("configPanel.disabledByDefault")}
                      </span>
                      {item.builtin ? (
                        <span className="rounded-full border border-border bg-slate-50 px-2 py-0.5">
                          {t("configPanel.builtinBadge")}
                        </span>
                      ) : null}
                      {item.hasSecret ? (
                        <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-emerald-700">
                          {t("configPanel.secretSaved")}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="av-resource-actions">
                  <button
                    type="button"
                    disabled={testBusy}
                    onClick={() => onTest(item.id)}
                    className={`${btnSecondaryClass} disabled:opacity-50`}
                  >
                    {t("common.test")}
                  </button>
                  <button type="button" onClick={() => onEdit(item.id)} className={CONFIG_CARD_PRIMARY_BUTTON_CLASS}>
                    {t("common.edit")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ConfigItemDetailView({
  item,
  savedItem,
  mode,
  panel,
  workspaceConfig,
  onCreate,
  createDisabled,
  onUpdate,
  onSave,
  onCancel,
  saveBusy = false,
  onDelete,
  onTest,
  onIntrospect,
  onReindex,
  onUploadKnowledgeFile,
  onReplaceSkill,
  onValidateSkill,
  onSelectSkillFile,
  testBusy = false,
  testResult,
}: {
  item: WorkspaceConfigItem;
  savedItem?: WorkspaceConfigItem | null;
  mode: "create" | "edit";
  panel: WorkspaceConfigPanelKey;
  workspaceConfig: WorkspaceConfigStore;
  onCreate: () => void;
  createDisabled?: boolean;
  onUpdate: (
    patch: Partial<
      Pick<WorkspaceConfigItem, "name" | "description" | "enabled" | "settings">
    >,
  ) => void;
  onSave?: () => void;
  onCancel?: () => void;
  saveBusy?: boolean;
  onDelete?: () => void | Promise<void>;
  onTest?: () => void | Promise<void>;
  onIntrospect?: () => void | Promise<void>;
  onReindex?: () => void | Promise<void>;
  onUploadKnowledgeFile?: (file: File) => void | Promise<void>;
  onReplaceSkill?: (file: File) => void | Promise<void>;
  onValidateSkill?: () => void | Promise<void>;
  onSelectSkillFile?: (file: File) => void;
  testBusy?: boolean;
  testResult?: ConfigTestPresentation | null;
}) {
  const t = useT();
  const [mcpTools, setMcpTools] = useState<Array<Record<string, unknown>> | null>(null);
  const [mcpToolsError, setMcpToolsError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "edit" || panel !== "mcp") {
      setMcpTools(null);
      setMcpToolsError(null);
      return;
    }
    let cancelled = false;
    void configApi
      .getMcpTools(item.id)
      .then((tools) => {
        if (!cancelled) {
          setMcpTools(tools);
          setMcpToolsError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setMcpTools(null);
          setMcpToolsError(error instanceof Error ? error.message : t("configPanel.loadToolsFailed"));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode, panel, item.id]);

  const settings: Record<string, string> =
    panel === "llm"
      ? normalizeLlmSettingsExtended(
          item.settings ?? defaultSettingsForKind(panel, item.name),
        )
      : panel === "mcp"
        ? normalizeMcpSettings(item.settings ?? defaultSettingsForKind(panel, item.name))
        : panel === "kb"
          ? normalizeKbSettings(item.settings ?? defaultSettingsForKind(panel, item.name))
          : panel === "skill"
            ? normalizeSkillSettings(
                item.settings ?? defaultSettingsForKind(panel, item.name),
              )
            : (item.settings ?? defaultSettingsForKind(panel, item.name));
  const selectedRoute = panel === "llm" ? MODEL_ROUTES.find(route =>
    matchesModelRoute(route, settings.modelName ?? "", settings.baseUrl ?? "")
  ) : undefined;
  const tierPreset = selectedRoute && selectedRoute !== "fast";
  const fields = renderableConfigFields(panel, settings).filter(field =>
    !tierPreset || field.key !== "fallbackProfileId" || settings.fallbackProfileId
  );
  const fieldOptionsContext = {
    workspaceConfig,
    currentItemId: item.id,
  };
  const nameReadOnly = mode === "edit" && panel === "skill" && !!item.builtin;
  const isBuiltinSkill = panel === "skill" && !!item.builtin;
  const hasUploadedSkillPackage =
    panel === "skill" &&
    (settings.packageSource?.startsWith("builtin://") ||
      settings.hasPackageContent === "true" ||
      settings.packageContent.trim().length > 0);

  const configKindLabel =
    panel === "db"
      ? t("configPanel.kindDb")
      : panel === "kb"
        ? t("configPanel.kindKb")
        : panel === "mcp"
          ? t("configPanel.kindMcp")
          : panel === "llm"
            ? t("configPanel.kindModel")
            : t("configPanel.kindSkill");

  const notes: Record<WorkspaceConfigPanelKey, string> = {
    db: t("configPanel.notesDb"),
    kb: t("configPanel.notesKb"),
    mcp: t("configPanel.notesMcp"),
    llm: t("configPanel.notesLlm"),
    skill: isBuiltinSkill
      ? t("configPanel.notesSkillBuiltin")
      : t("configPanel.notesSkillCustom"),
  };

  const createDisabledFinal =
    Boolean(createDisabled) ||
    (tierPreset && !settings.apiKey?.trim()) ||
    !isWorkspaceConfigItemValid(panel, item, settings);
  const createLabel = panel === "skill" ? t("configPanel.importSkill") : t("configPanel.createItem");
  const isDirty =
    mode === "edit" &&
    savedItem != null &&
    !workspaceConfigItemDraftEquals(item, savedItem);
  const saveDisabledFinal =
    !isDirty ||
    saveBusy ||
    !isWorkspaceConfigItemValid(panel, item, settings);

  return (
    <div className={`space-y-4 ${CONFIG_DETAIL_MAX_WIDTH_CLASS}`}>
      {panel === "skill" && <SkillConfigProtocolHint builtin={isBuiltinSkill} />}

      {!isBuiltinSkill && panel === "skill" && (
        <SkillPackageUpload
          fileName={settings.packageFileName}
          onImport={(pkg) => {
            onUpdate({
              name: pkg.name,
              description: pkg.description,
              settings: skillSettingsFromPackage(pkg),
            });
          }}
          onSelectFile={onSelectSkillFile ?? onReplaceSkill}
        />
      )}

      {panel === "kb" && mode === "edit" && onUploadKnowledgeFile ? (
        <KnowledgeFileUpload onUpload={onUploadKnowledgeFile} />
      ) : null}

      {mode === "edit" && (onTest || onIntrospect || onReindex || onValidateSkill || onDelete) ? (
        <section className="flex flex-wrap gap-2 rounded-xl border border-border bg-white px-5 py-4">
          {onTest ? (
            <ActionButton
              label={testBusy ? t("configPanel.testing") : t("configPanel.testConnection")}
              disabled={testBusy}
              onClick={() => void onTest()}
            />
          ) : null}
          {onIntrospect ? (
            <ActionButton label={t("configPanel.syncSchema")} onClick={() => void onIntrospect()} />
          ) : null}
          {onReindex ? (
            <ActionButton label={t("configPanel.reindex")} onClick={() => void onReindex()} />
          ) : null}
          {onValidateSkill ? (
            <ActionButton label={t("configPanel.validateSemantics")} onClick={() => void onValidateSkill()} />
          ) : null}
          {onDelete ? (
            <ActionButton label={t("common.delete")} tone="danger" onClick={() => void onDelete()} />
          ) : null}
        </section>
      ) : null}

      {testResult ? <ConfigTestResultCard result={testResult} /> : null}

      <div className="rounded-xl border border-border bg-white px-5 py-4">
        <div className="space-y-3">
          {panel === "llm" && mode === "create" && !item.hasSecret && !settings.apiKey && (
            <div className="flex flex-wrap gap-2">
              {[
                {
                  name: "GLM-4.7-Flash",
                  ...ROUTE_MODELS.standard,
                  label: t("configPanel.useGlmFlashPreset"),
                },
                {
                  name: t("configPanel.qwenPlusName"),
                  ...ROUTE_MODELS["standard-qwen"],
                  label: t("configPanel.useQwenPlusPreset"),
                },
                {
                  name: "Doubao Seed 2.1 Lite",
                  ...ROUTE_MODELS.advanced,
                  label: t("configPanel.useArkPreset"),
                },
              ].map(({ name, label, modelName, baseUrl }) => (
                <ActionButton
                  key={modelName}
                  label={label}
                  disabled={createDisabled}
                  onClick={() => onUpdate({
                    name,
                    settings: { provider: "openai-compatible", baseUrl, modelName, apiKey: "", fallbackProfileId: "" },
                  })}
                />
              ))}
            </div>
          )}
          <EditableField
            label={t("common.name")}
            value={item.name}
            readOnly={nameReadOnly}
            required
            placeholder={t("configPanel.enterName", { kind: configKindLabel })}
            onChange={(name) => onUpdate({ name })}
          />
          <EditableField
            label={t("common.description")}
            value={item.description}
            multiline
            placeholder={t("configPanel.shortDescription")}
            onChange={(description) => onUpdate({ description })}
          />
        </div>
      </div>

      {mode === "edit" && (
        <DetailField label={t("configPanel.configurationId")} value={item.id} />
      )}

      {(panel !== "skill" || hasUploadedSkillPackage) && (
        <section className="space-y-3 rounded-xl border border-border bg-slate-50 px-5 py-4">
          <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-400">
            {panel === "skill" ? t("configPanel.packageInformation") : t("configPanel.configurationDetails")}
          </h4>
          {panel === "llm" && (
            <LlmConfigProtocolHint builtin={!!item.builtin && mode === "edit"} />
          )}
          {selectedRoute === "advanced" && (
            <p className="text-sm leading-6 text-slate-700">
              {t("configPanel.arkHelp")}{" "}
              <a className="font-medium text-blue-700 underline" href="https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey"
                target="_blank" rel="noopener noreferrer">{t("configPanel.arkKeys")}</a>
            </p>
          )}
          {selectedRoute === "standard-qwen" && (
            <p className="text-sm leading-6 text-slate-700">{t("configPanel.qwenHelp")}</p>
          )}
          {selectedRoute === "standard" && (
            <p className="text-sm leading-6 text-slate-700">
              {t("configPanel.glmFlashHelp")}{" "}
              <a className="font-medium text-blue-700 underline" href="https://bigmodel.cn/usercenter/proj-mgmt/apikeys"
                target="_blank" rel="noopener noreferrer">{t("configPanel.glmKeyLink")}</a>
            </p>
          )}
          {panel === "mcp" && <McpConfigProtocolHint />}
          {panel === "mcp" && mode === "edit" ? (
            <McpToolsManifest tools={mcpTools} error={mcpToolsError} />
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((field) => {
              const isSecretField =
                field.inputType === "password" ||
                field.key === "apiKey" ||
                field.key === "embeddingApiKey";
              const secretPlaceholder =
                mode === "edit" &&
                item.hasSecret &&
                isSecretField &&
                !(settings[field.key] ?? "").trim()
                  ? t("configPanel.secretKeepPlaceholder")
                  : undefined;
              const lockField = panel === "skill";
              const pending = lockField && isFieldPending(field, settings);
              const disabled = lockField ? isFieldDisabled(field, item, settings) : false;
              const options = translateConfigFieldOptions(
                panel,
                field,
                resolveConfigFieldOptions(field, fieldOptionsContext),
                t,
              );
              const fieldCopy = translateConfigField(panel, field, t);
              if (panel === "db" && field.key === "filePath") {
                return (
                  <DatasourceFilePathField
                    key={field.key}
                    label={fieldCopy.label}
                    value={settings.filePath ?? ""}
                    uploadedFileName={settings.uploadedFileName ?? ""}
                    placeholder={secretPlaceholder ?? fieldCopy.placeholder}
                    helpText={fieldCopy.helpText}
                    required={field.required && !pending}
                    datasourceType={settings.type ?? "duckdb"}
                    onChange={(value) => onUpdate({ settings: { filePath: value } })}
                    onUploaded={(result) =>
                      onUpdate({
                        settings: {
                          filePath: result.path,
                          uploadedFileName: result.originalName,
                        },
                      })
                    }
                  />
                );
              }
              return (
              <EditableField
                key={field.key}
                label={fieldCopy.label}
                value={settings[field.key] ?? ""}
                placeholder={secretPlaceholder ?? fieldCopy.placeholder}
                helpText={fieldCopy.helpText}
                inputType={field.inputType}
                options={options}
                isOptionPending={
                  lockField ? (value) => isSelectOptionPending(field, value) : undefined
                }
                fullWidth={field.fullWidth}
                required={(field.required && !pending) || (tierPreset && mode === "create" && field.key === "apiKey")}
                readOnly={lockField ? (field.readOnly?.(item) ?? false) : false}
                disabled={disabled}
                pending={pending}
                onChange={(value) =>
                  onUpdate({ settings: { [field.key]: value } })
                }
              />
              );
            })}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-border bg-white px-5 py-4">
        <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-400">
          {t("common.notes")}
        </h4>
        <p className="mt-2 text-sm leading-6 text-slate-600">{notes[panel]}</p>
        {mode === "edit" && (
          <p className="mt-2 text-xs text-slate-400">
            {item.builtin ? t("configPanel.builtinItem") : t("configPanel.customItem")}
            {" · "}
            {t("configPanel.availableByDefault")}
          </p>
        )}
      </section>

      {mode === "create" && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={createDisabledFinal}
            onClick={onCreate}
            className="av-resource-add disabled:cursor-not-allowed disabled:opacity-40"
          >
            {createLabel}
          </button>
        </div>
      )}

      {mode === "edit" && onSave && onCancel ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          {isDirty ? (
            <span className="mr-auto text-xs text-amber-700">{t("configPanel.unsavedChanges")}</span>
          ) : null}
          <ActionButton
            label={t("common.cancel")}
            disabled={!isDirty || saveBusy}
            onClick={onCancel}
          />
          <button
            type="button"
            disabled={saveDisabledFinal}
            onClick={onSave}
            className="av-resource-add disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saveBusy ? t("common.saving") : t("common.save")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ActionButton({
  label,
  tone = "default",
  onClick,
  disabled = false,
}: {
  label: string;
  tone?: "default" | "danger";
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "h-8 rounded-lg px-3 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        tone === "danger"
          ? "border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
          : "border border-border bg-white text-slate-700 hover:bg-slate-50",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

function ConfigTestResultCard({ result }: { result: ConfigTestPresentation }) {
  const success = result.tone === "success";
  return (
    <section
      aria-live="polite"
      className={[
        "rounded-xl border px-4 py-3 text-sm",
        success
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-rose-200 bg-rose-50 text-rose-900",
      ].join(" ")}
    >
      <h4 className="font-medium">{result.title}</h4>
      <ul className="mt-1 space-y-0.5 text-xs opacity-90">
        {result.details.map((detail) => (
          <li key={detail}>{detail}</li>
        ))}
      </ul>
    </section>
  );
}

function KnowledgeFileUpload({
  onUpload,
}: {
  onUpload: (file: File) => void | Promise<void>;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accept =
    ".txt,.md,.csv,.tsv,.json,.yaml,.yml,.pdf,text/plain,text/markdown,text/csv,text/tab-separated-values,application/json,application/x-yaml,text/yaml,application/pdf";

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await onUpload(file);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error ? uploadError.message : t("configPanel.uploadKnowledgeFailed"),
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-medium text-slate-900">{t("configPanel.uploadDocument")}</h4>
          <p className="mt-1 text-xs text-slate-500">
            {t("configPanel.uploadDocumentHelp")}
          </p>
        </div>
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="h-9 rounded-lg border border-border bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? t("configPanel.uploading") : t("configPanel.chooseFile")}
        </button>
      </div>
      {error ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(event) => {
          void handleFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </section>
  );
}

const DATASOURCE_FILE_ACCEPT: Record<string, string> = {
  access: ".mdb,.accdb",
  csv: ".csv,.tsv,text/csv,text/tab-separated-values",
  duckdb: ".duckdb,.db",
  sqlite: ".sqlite,.sqlite3,.db",
  xlsx: ".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel",
};

function DatasourceFilePathField({
  label,
  value,
  uploadedFileName,
  placeholder,
  helpText,
  required,
  datasourceType,
  onChange,
  onUploaded,
}: {
  label: string;
  value: string;
  uploadedFileName: string;
  placeholder?: string;
  helpText?: string;
  required?: boolean;
  datasourceType: string;
  onChange: (value: string) => void;
  onUploaded: (result: { path: string; originalName: string }) => void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accept =
    DATASOURCE_FILE_ACCEPT[datasourceType] ??
    ".duckdb,.db,.sqlite,.sqlite3,.csv,.tsv,.xlsx,.xls,.mdb,.accdb,.parquet";

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const result = await configApi.uploadDatasourceFile(file);
      onUploaded({ path: result.path, originalName: result.originalName });
    } catch (uploadError) {
      setError(
        uploadError instanceof Error ? uploadError.message : t("configPanel.uploadDatasourceFailed"),
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <label className="block sm:col-span-2">
      <span className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-600">
        <span>
          {label}
          {required && <span className="ml-0.5 text-rose-500">*</span>}
        </span>
      </span>
      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-400"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="h-9 shrink-0 rounded-lg border border-border bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? t("common.uploading") : t("configPanel.chooseLocalFile")}
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(event) => {
          void handleFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {uploadedFileName ? (
        <span className="mt-1 block text-[11px] leading-4 text-slate-500">
          {t("configPanel.uploadedFile", { name: uploadedFileName })}
        </span>
      ) : null}
      {error ? (
        <span className="mt-1 block text-[11px] leading-4 text-rose-700">{error}</span>
      ) : null}
      {helpText ? (
        <span className="mt-1 block text-[11px] leading-4 text-slate-400">{helpText}</span>
      ) : null}
    </label>
  );
}

function SkillPackageUpload({
  fileName,
  onImport,
  onSelectFile,
}: {
  fileName: string;
  onImport: (pkg: ParsedSkillPackage) => void;
  onSelectFile?: (file: File) => void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setLoading(true);
    setError(null);
    const result = await parseSkillPackageFile(file);
    setLoading(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    onSelectFile?.(file);
    onImport(result);
  };

  return (
    <section className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-white px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-medium text-slate-900">{t("configPanel.uploadSkillPackage")}</h4>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            {t("configPanel.uploadSkillPackageHelp")}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => inputRef.current?.click()}
          className="h-9 rounded-lg border border-border bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? t("common.parsing") : fileName ? t("configPanel.chooseAnotherFile") : t("configPanel.chooseFile")}
        </button>
      </div>
      {fileName && (
        <p className="text-xs text-slate-600">
          {t("configPanel.selectedFile", { name: fileName })}
        </p>
      )}
      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".md,.zip,application/zip"
        className="hidden"
        onChange={(event) => {
          void handleFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </section>
  );
}

function SkillConfigProtocolHint({ builtin }: { builtin: boolean }) {
  const t = useT();
  return (
    <div className="av-resource-note">
      <p className="font-medium">{t("configPanel.skillNotesTitle")}</p>
      <ul className="mt-1 list-inside list-disc space-y-0.5">
        <li>{t("configPanel.skillNotesStructure")}</li>
        <li>{t("configPanel.skillNotesContract")}</li>
        {builtin ? (
          <li>{t("configPanel.skillNotesBuiltin")}</li>
        ) : (
          <li>{t("configPanel.skillNotesCustom")}</li>
        )}
      </ul>
    </div>
  );
}

function McpConfigProtocolHint() {
  const t = useT();
  return (
    <div className="av-resource-note">
      <p className="font-medium">{t("configPanel.mcpNotesTitle")}</p>
      <ul className="mt-1 list-inside list-disc space-y-0.5">
        <li>{t("configPanel.mcpNotesRemote")}</li>
        <li>{t("configPanel.mcpNotesPersist")}</li>
        <li>{t("configPanel.mcpNotesRuns")}</li>
      </ul>
    </div>
  );
}

function LlmConfigProtocolHint({ builtin }: { builtin: boolean }) {
  const t = useT();
  return (
    <div className="av-resource-note">
      <p className="font-medium">{t("configPanel.llmNotesTitle")}</p>
      <ul className="mt-1 list-inside list-disc space-y-0.5">
        <li>{t("configPanel.llmNotesEnv")}</li>
        <li>{t("configPanel.llmNotesPersist")}</li>
        <li>{t("configPanel.llmNotesRuns")}</li>
        {builtin ? <li>{t("configPanel.llmNotesBuiltin")}</li> : null}
      </ul>
    </div>
  );
}

function McpToolsManifest({
  tools,
  error,
}: {
  tools: Array<Record<string, unknown>> | null;
  error: string | null;
}) {
  const t = useT();
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 sm:col-span-2">
      <h5 className="text-xs font-semibold text-slate-700">{t("configPanel.toolsManifest")}</h5>
      {error ? (
        <p className="mt-1 text-xs text-rose-600">{error}</p>
      ) : tools === null ? (
        <p className="mt-1 text-xs text-slate-400">{t("common.loading")}</p>
      ) : tools.length === 0 ? (
        <p className="mt-1 text-xs text-slate-500">{t("configPanel.noToolsYet")}</p>
      ) : (
        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-slate-600">
          {tools.map((tool, index) => {
            const name = typeof tool.name === "string" ? tool.name : `tool-${index + 1}`;
            const description =
              typeof tool.description === "string" ? tool.description : "";
            return (
              <li key={`${name}-${index}`} className="rounded-md bg-slate-50 px-2 py-1">
                <span className="font-medium text-slate-800">{name}</span>
                {description ? (
                  <span className="ml-2 text-slate-500">{description}</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function EditableField({
  label,
  value,
  placeholder,
  helpText,
  readOnly,
  disabled = false,
  pending = false,
  required,
  multiline,
  inputType = "text",
  options,
  isOptionPending,
  fullWidth,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  helpText?: string;
  readOnly?: boolean;
  disabled?: boolean;
  pending?: boolean;
  required?: boolean;
  multiline?: boolean;
  inputType?: "text" | "password" | "url" | "select" | "number" | "boolean" | "textarea";
  options?: Array<{ value: string; label: string }>;
  isOptionPending?: (value: string) => boolean;
  fullWidth?: boolean;
  onChange: (value: string) => void;
}) {
  const isLocked = readOnly || disabled;
  const className =
    "w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-slate-900 outline-none transition read-only:bg-slate-50 read-only:text-slate-500 focus:border-slate-400 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";
  const wrapperClass = fullWidth ? "sm:col-span-2" : "";

  return (
    <label className={`block ${wrapperClass}`}>
      <span className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-600">
        <span>
          {label}
          {required && <span className="ml-0.5 text-rose-500">*</span>}
        </span>
        {pending ? (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
            Pending backend
          </span>
        ) : null}
      </span>
      {inputType === "boolean" ? (
        <select
          value={value === "true" ? "true" : "false"}
          disabled={isLocked}
          onChange={(event) => onChange(event.target.value)}
          className={`${className} h-9`}
        >
          <option value="false">No</option>
          <option value="true">Yes</option>
        </select>
      ) : inputType === "select" && options ? (
        <select
          value={value}
          disabled={isLocked}
          onChange={(event) => onChange(event.target.value)}
          className={`${className} h-9`}
        >
          <option value="">Select...</option>
          {options.map((option) => {
            const optionPending = isOptionPending?.(option.value) ?? false;
            return (
              <option
                key={option.value}
                value={option.value}
                disabled={optionPending}
              >
                {option.label}
                {optionPending ? "（Pending backend）" : ""}
              </option>
            );
          })}
        </select>
      ) : multiline ? (
        <textarea
          value={value}
          readOnly={isLocked}
          disabled={disabled}
          placeholder={placeholder}
          rows={3}
          onChange={(event) => onChange(event.target.value)}
          className={`${className} resize-y min-h-[72px]`}
        />
      ) : (
        <input
          type={
            inputType === "password"
              ? "password"
              : inputType === "number"
                ? "number"
                : "text"
          }
          value={value}
          readOnly={readOnly}
          disabled={disabled}
          placeholder={placeholder}
          autoComplete={inputType === "password" ? "off" : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={`${className} h-9`}
        />
      )}
      {helpText && (
        <span className="mt-1 block text-[11px] leading-4 text-slate-400">
          {helpText}
        </span>
      )}
    </label>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-slate-50 px-3 py-2.5">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
        {label}
      </dt>
      <dd className="mt-0.5 break-all text-sm text-slate-800">{value}</dd>
    </div>
  );
}

function ResourceNavCard({
  group,
  onAction,
}: {
  group: WorkspaceResourceNavGroup;
  onAction: (action: WorkspaceResourceNavAction) => void;
}) {
  return (
    <button
      type="button"
      data-guide-id={
        group.action.type === "config" && group.action.panel === "db"
          ? "datasource-config"
          : undefined
      }
      onClick={() => onAction(group.action)}
      aria-current={group.active ? "page" : undefined}
      title={group.title}
    >
      <WorkspaceResourceIcon icon={group.icon} />
      <span className="min-w-0 flex-1 truncate">{group.title}</span>
      {group.statusLabel && <span className="av-resource-status">{group.statusLabel}</span>}
      {group.summary && <span className="av-resource-count">{group.summary}</span>}
    </button>
  );
}

const workspaceResourceIcons = {
  "xhs-workbench": Store,
  database: Database,
  graph: Network,
  assets: FolderOpen,
  book: BookOpen,
  tools: Wrench,
  models: Cpu,
};

function WorkspaceResourceIcon({ icon }: { icon: WorkspaceResourceNavGroup["icon"] }) {
  const Icon = workspaceResourceIcons[icon];
  return <Icon size={16} strokeWidth={1.7} aria-hidden/>;
}

function ChatPromptTemplates({ onUsePrompt }: { onUsePrompt: UseExamplePrompt }) {
  const { workspaceConfig, activeSession } = useDataTaskChatInputBindings();
  const dbs = sessionRunnableDatasourceIds(workspaceConfig, activeSession);
  return (
    <DataTaskWelcomeScreen
      onUsePrompt={onUsePrompt}
      tikTokAvailable={sessionRunnableDatasourceIds(workspaceConfig, null).includes(TK_DATASOURCE_ID)}
      tikTokSelected={dbs.length === 1 && dbs[0] === TK_DATASOURCE_ID}
      shopReviewSelected={activeSession?.taskTemplate === "shop-review-demo"}
    />
  );
}

function ChatWelcomeOverlay({
  liveRunStatus,
  onUseExamplePrompt,
}: {
  liveRunStatus: LiveRun["runStatus"];
  onUseExamplePrompt: UseExamplePrompt;
}) {
  const t = useT();
  const chatConfig = useCopilotChatConfiguration();
  const threadId = chatConfig?.threadId;
  const { agent } = useAgent({ agentId: chatConfig?.agentId ?? runtimeAgentId });
  const { isThreadRestoring, isThreadRestored } = useConversationRestoreGate();
  const isRestoringConversation = isThreadRestoring(threadId);
  const hasVisibleMessages = (agent.messages?.length ?? 0) > 0 || liveRunStatus !== "idle";
  // Until the first restore cycle finishes, keep loading — never flash welcome.
  const awaitingFirstRestore = Boolean(threadId) && !isThreadRestored(threadId);

  if (isRestoringConversation || awaitingFirstRestore) {
    return (
      <div
        data-testid="conversation-restore-loading"
        className="pointer-events-none absolute inset-x-0 top-0 bottom-32 z-10 flex items-center justify-center"
      >
        <div className="rounded-lg bg-surface/80 px-3 py-2 text-sm text-muted shadow-[var(--shadow-card)]">
          {t("common.loading")}
        </div>
      </div>
    );
  }

  if (hasVisibleMessages) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 bottom-32 z-10 overflow-y-auto">
      <div className="pointer-events-auto flex min-h-full">
        <ChatPromptTemplates onUsePrompt={onUseExamplePrompt} />
      </div>
    </div>
  );
}

function PendingBranchRunDispatcher({
  pending,
  getRunForwardedProps,
  onDispatched,
  onUserMessageSubmitted,
}: {
  pending: PendingBranchRun | null;
  getRunForwardedProps: () => ReturnType<typeof buildRunForwardedProps>;
  onDispatched: () => void;
  onUserMessageSubmitted: (text: string) => void;
}) {
  const chatConfig = useCopilotChatConfiguration();
  const { agent } = useAgent({ agentId: chatConfig?.agentId ?? runtimeAgentId });
  const { copilotkit } = useCopilotKit();
  const restoredConversation = useConversationBranchSnapshot(chatConfig?.threadId);
  const { isThreadRestoring } = useConversationRestoreGate();
  const isRestoringConversation = isThreadRestoring(chatConfig?.threadId);

  useEffect(() => {
    if (!pending || chatConfig?.threadId !== pending.sessionId) {
      return;
    }
    if (!restoredConversation || agent.isRunning || isRestoringConversation) {
      return;
    }
    const timeout = window.setTimeout(() => {
      const forwardedProps = getRunForwardedProps();
      onUserMessageSubmitted(pending.text);
      agent.setState(buildAgentRunStatePatch(forwardedProps, agent.state));
      agent.addMessage({ id: createClientId("msg"), role: "user", content: pending.text });
      onDispatched();
      void copilotkit.runAgent({ agent, forwardedProps }).catch((error) => {
        reportDataFoundryRunError(error, chatConfig?.threadId);
      });
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [
    agent,
    chatConfig?.threadId,
    copilotkit,
    getRunForwardedProps,
    isRestoringConversation,
    onDispatched,
    onUserMessageSubmitted,
    pending,
    restoredConversation,
  ]);

  return null;
}

function HiddenSessionChatInput() {
  return null;
}

function SessionChatRuntime({
  threadId,
  isActive,
  showWelcome,
  chatInput: ChatInput,
  capabilitiesReady,
  pendingBranchRun,
  onPendingBranchRunDispatched,
  getRunForwardedProps,
  onUserMessageSubmitted,
  onUseExamplePrompt,
}: {
  threadId: string;
  isActive: boolean;
  showWelcome: boolean;
  chatInput: ComponentType<ComponentProps<typeof DataTaskChatInput>>;
  capabilitiesReady: boolean;
  pendingBranchRun: PendingBranchRun | null;
  onPendingBranchRunDispatched: () => void;
  getRunForwardedProps: () => ReturnType<typeof buildRunForwardedProps>;
  onUserMessageSubmitted: (text: string) => void;
  onUseExamplePrompt: UseExamplePrompt;
}) {
  const agentId = dataTaskSessionAgentId(threadId);
  const { liveRun } = useLiveRun(threadId);
  const liveRunStatus = liveRun.runStatus;
  const autoScrollMode = useChatAutoScrollMode();

  return (
    <ChatRunStatusContext.Provider value={liveRunStatus}>
    <ChatLiveRunContext.Provider value={liveRun}>
    <CopilotChatConfigurationProvider
      agentId={agentId}
      threadId={threadId}
      hasExplicitThreadId
    >
      <LiveRunEventSubscriber agentId={agentId} threadId={threadId} />
      <SessionConversationRestore
        agentId={agentId}
        capabilitiesReady={capabilitiesReady}
      />
      {isActive ? <SessionConversationScrollRestore agentId={agentId} /> : null}
      {isActive ? (
        <PendingBranchRunDispatcher
          pending={pendingBranchRun}
          getRunForwardedProps={getRunForwardedProps}
          onDispatched={onPendingBranchRunDispatched}
          onUserMessageSubmitted={onUserMessageSubmitted}
        />
      ) : null}
      <SessionArtifactsRestore
        capabilitiesReady={capabilitiesReady}
        threadId={threadId}
      />
      {isActive ? (
        <AgentMessageRenderSync agentId={agentId} runStatus={liveRunStatus} />
      ) : null}
      <CollaborationInterruptHandler
        key={`collaboration-interrupt-${threadId}`}
        agentId={agentId}
        threadId={threadId}
      />
      <RestoredInterruptHandler
        key={`restored-${threadId}`}
        agentId={agentId}
        threadId={threadId}
        capabilitiesReady={capabilitiesReady}
      />
      <div className="relative flex min-h-0 flex-1">
        {isActive && showWelcome ? (
          <ChatWelcomeOverlay
            liveRunStatus={liveRunStatus}
            onUseExamplePrompt={onUseExamplePrompt}
          />
        ) : null}
        <ChatMessageFeedbackProvider threadId={threadId} enabled={capabilitiesReady}>
        <CopilotChat
          agentId={agentId}
          threadId={threadId}
          key={`copilot-chat-${threadId}`}
          welcomeScreen={false}
          autoScroll={autoScrollMode}
          intelligenceIndicator={{ className: "chat-intelligence-indicator" }}
          messageView={{
            userMessage: StepUserMessage as typeof CopilotChatUserMessage,
            assistantMessage:
              StepAssistantMessage as unknown as typeof CopilotChatAssistantMessage,
            reasoningMessage:
              StepReasoningMessage as unknown as typeof CopilotChatReasoningMessage,
            // A turn can contain 50+ internal events. The default virtual list
            // reserves space for null tool rows and remounts expanded activity.
            // Lay out the visible turns in normal flow, including any interrupt.
            children: ({ messageElements, interruptElement }) => (
              <div data-copilotkit data-testid="copilot-message-list" className="copilotKitMessages flex flex-col">
                {messageElements}
                {interruptElement}
              </div>
            ),
          }}
          input={(isActive ? ChatInput : HiddenSessionChatInput) as typeof CopilotChatInput}
          className={chatPaneClassName}
        />
        </ChatMessageFeedbackProvider>
      </div>
    </CopilotChatConfigurationProvider>
    </ChatLiveRunContext.Provider>
    </ChatRunStatusContext.Provider>
  );
}

function ChatPane({
  activeThreadId,
  sessionAgentsReady,
  sessions,
  title,
  workspaceConfig,
  activeSession,
  liveRunStatus,
  liveRun,
  runningThreadIds,
  chatInput: ChatInput,
  onOpenLocalFiles,
  onOpenWorkspaceFiles,
  fileSidebarOpen,
  onToggleFileSidebar,
  localFileError,
  onViewMockReport,
  onViewShopReviewReport,
  onOpenXhsRectification,
  onChatColumnWidthChange,
  onUseExamplePrompt,
  capabilitiesReady,
  pendingBranchRun,
  onPendingBranchRunDispatched,
  getRunForwardedProps,
  onUserMessageSubmitted,
}: {
  activeThreadId?: string;
  sessionAgentsReady: boolean;
  sessions: ChatSession[];
  title: string;
  workspaceConfig: WorkspaceConfigStore;
  activeSession: ChatSession | null;
  liveRunStatus: LiveRun["runStatus"];
  liveRun: LiveRun;
  runningThreadIds: ReadonlySet<string>;
  chatInput: ComponentType<ComponentProps<typeof DataTaskChatInput>>;
  onOpenLocalFiles: () => void;
  onOpenWorkspaceFiles: () => void;
  fileSidebarOpen: boolean;
  onToggleFileSidebar: () => void;
  localFileError?: string;
  onViewMockReport: (report: MockOperationsReportDto) => void;
  onViewShopReviewReport: (report: ShopReviewReport) => void;
  onOpenXhsRectification: (taskId: string, simulation?: boolean) => void;
  onChatColumnWidthChange: (width: number) => void;
  onUseExamplePrompt: UseExamplePrompt;
  capabilitiesReady: boolean;
  pendingBranchRun: PendingBranchRun | null;
  onPendingBranchRunDispatched: () => void;
  getRunForwardedProps: () => ReturnType<typeof buildRunForwardedProps>;
  onUserMessageSubmitted: (text: string) => void;
}) {
  const t = useT();
  const shopReviewDemoOpen = activeSession?.taskTemplate === "shop-review-demo";
  const mock = useMockOperations(shopReviewDemoOpen ? undefined : activeThreadId, capabilitiesReady);
  const openArtifact = useContext(ChatArtifactOpenContext);
  const [reviewsByThread, setReviewsByThread] = useState<Partial<Record<string, ShopReviewReport | null>>>({});
  const saveReviewReport = useCallback((report: ShopReviewReport | null) => {
    if (!activeThreadId) return;
    setReviewsByThread((current) => current[activeThreadId] === report
      ? current
      : { ...current, [activeThreadId]: report });
  }, [activeThreadId]);
  const [shopReviewThreadId, setShopReviewThreadId] = useState<string | null>(null);
  useEffect(() => {
    setShopReviewThreadId(sessionStorage.getItem("datalab.shopReview.thread"));
  }, []);
  const showShopReview = (threadId: string | null) => {
    setShopReviewThreadId(threadId);
    if (threadId) sessionStorage.setItem("datalab.shopReview.thread", threadId);
    else sessionStorage.removeItem("datalab.shopReview.thread");
  };
  const shopReviewOpen = Boolean(!shopReviewDemoOpen && activeThreadId && shopReviewThreadId === activeThreadId && !mock.visible);
  const hasSpecializedConversation = shopReviewDemoOpen || shopReviewOpen || mock.visible;
  const { containerRef, chatColumnWidth } = useChatColumnWidth();
  const [schemaPreviewDatasourceId, setSchemaPreviewDatasourceId] = useState<string | null>(null);
  const [mountedThreadIds, setMountedThreadIds] = useState<string[]>([]);
  const schemaPreviewRootRef = useRef<HTMLDivElement>(null);
  const sessionByThreadId = useMemo(
    () => new Map(sessions.map((session) => [session.threadId, session])),
    [sessions],
  );
  const chatThreadIds = useMemo(() => {
    const next: string[] = [];
    const add = (threadId: string | undefined) => {
      const session = threadId ? sessionByThreadId.get(threadId) : undefined;
      if (!threadId || !session || session.taskTemplate || next.includes(threadId)) {
        return;
      }
      next.push(threadId);
    };
    mountedThreadIds.forEach(add);
    runningThreadIds.forEach(add);
    add(activeThreadId);
    return next;
  }, [activeThreadId, mountedThreadIds, runningThreadIds, sessionByThreadId]);
  const schemaPreviewDatasource = useMemo(
    () =>
      schemaPreviewDatasourceId
        ? workspaceConfig.db.find((item) => item.id === schemaPreviewDatasourceId) ?? null
        : null,
    [schemaPreviewDatasourceId, workspaceConfig.db],
  );

  useEffect(() => {
    if (chatColumnWidth > 0) {
      onChatColumnWidthChange(chatColumnWidth);
    }
  }, [chatColumnWidth, onChatColumnWidthChange]);

  useEffect(() => {
    if (!activeThreadId) {
      return;
    }
    setMountedThreadIds((current) =>
      current.includes(activeThreadId) ? current : [...current, activeThreadId],
    );
  }, [activeThreadId]);

  useEffect(() => {
    setMountedThreadIds((current) => current.filter((threadId) => sessionByThreadId.has(threadId)));
  }, [sessionByThreadId]);

  useEffect(() => {
    setSchemaPreviewDatasourceId(null);
  }, [activeThreadId, hasSpecializedConversation]);

  useEffect(() => {
    if (!schemaPreviewDatasourceId) return;
    const handlePointerDown = (event: globalThis.MouseEvent) => {
      if (!schemaPreviewRootRef.current?.contains(event.target as Node)) {
        setSchemaPreviewDatasourceId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSchemaPreviewDatasourceId(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [schemaPreviewDatasourceId]);

  return (
    <main
      data-chat-column
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-surface"
    >
      <ChatRunStatusContext.Provider value={liveRunStatus}>
      <ChatLiveRunContext.Provider value={liveRun}>
      <ChatHeader
        key={activeThreadId}
        title={shopReviewOpen ? t("shopReview.title") : mock.visible ? t("mockOperations.title") : title}
        menu={activeThreadId && (!shopReviewDemoOpen || mock.current) ? (close) => (
          <>
            {shopReviewOpen && <p>{t("shopReview.localReports")}</p>}
            {mock.visible && <p>{t("mockOperations.badge")}</p>}
            {mock.current && !shopReviewOpen && (
              <button type="button" onClick={() => {
                close();
                showShopReview(null);
                if (mock.visible) mock.close();
                else mock.open();
              }}>
                <Activity />
                {t(mock.visible ? "mockOperations.backToChat" : mock.current.value ? "mockOperations.open" : "mockOperations.start")}
              </button>
            )}
            {capabilitiesReady && !shopReviewDemoOpen && (
              <button
                type="button"
                aria-expanded={shopReviewOpen}
                aria-controls={shopReviewOpen ? "shop-review-conversation" : undefined}
                onClick={() => {
                  close();
                  if (mock.visible) mock.close();
                  showShopReview(shopReviewOpen ? null : activeThreadId);
                }}
              >
                <Store />
                {t(shopReviewOpen ? "mockOperations.backToChat" : "shopReview.title")}
              </button>
            )}
            {!shopReviewDemoOpen && (
              <button type="button" onClick={() => { close(); onOpenLocalFiles(); }}>
                <FolderOpen />{t("filePreview.openFile")}
              </button>
            )}
            {!shopReviewDemoOpen && hasCapability("files") && (
              <button type="button" onClick={() => { close(); onOpenWorkspaceFiles(); }}>
                <FolderOpen />{t("resources.assets")}
              </button>
            )}
            {!hasSpecializedConversation && (
              <SessionSchemaMenu
                workspaceConfig={workspaceConfig}
                session={activeSession}
                onPreviewDatasource={(itemId) => { close(); setSchemaPreviewDatasourceId(itemId); }}
              />
            )}
            {!shopReviewOpen && !shopReviewDemoOpen && (
              <div className="mt-1 border-t border-border px-2 pt-2 pb-1">
                <RunStatusPill status={liveRunStatus} />
              </div>
            )}
          </>
        ) : undefined}
        share={activeThreadId ? {
          name: title, threadId: activeThreadId,
          customExport: shopReviewDemoOpen
            ? close => <ShopReviewDemoExport threadId={activeThreadId} className="av-export" onDownloaded={close} />
            : undefined,
        } : undefined}
        outputs={activeThreadId && openArtifact ? (
          <ChatArtifactsPopover
            key={activeThreadId}
            threadId={activeThreadId}
            artifacts={liveRun.artifacts}
            mockReport={mock.current?.value?.report}
            reviewReport={reviewsByThread[activeThreadId]}
            lookupManualReport={capabilitiesReady && !shopReviewDemoOpen && !shopReviewOpen}
            onViewArtifact={openArtifact}
            onViewMockReport={onViewMockReport}
            onViewShopReviewReport={onViewShopReviewReport}
          />
        ) : null}
        sideLabel={t(fileSidebarOpen ? "filePreview.collapsePanel" : "filePreview.openSidebar")}
        sideOpen={fileSidebarOpen}
        onToggleSide={onToggleFileSidebar}
      />
      {!hasSpecializedConversation && schemaPreviewDatasource && (
        <div ref={schemaPreviewRootRef} className="relative mx-4 h-0">
          <DatasourceSchemaPreviewPopover
            datasourceId={schemaPreviewDatasource.id}
            datasourceName={schemaPreviewDatasource.name || schemaPreviewDatasource.id}
            onClose={() => setSchemaPreviewDatasourceId(null)}
          />
        </div>
      )}
      {localFileError ? <p role="alert" className="px-5 py-2 text-xs text-step-error">{localFileError}</p> : null}
      <div
        ref={containerRef}
        data-guide-id="run-output"
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <CollaborationResponseBridge />
        {shopReviewDemoOpen && activeThreadId ? (
          <ShopReviewDemoConversation
            key={activeThreadId}
            threadId={activeThreadId}
            renderWelcome={refill => (
              <ChatPromptTemplates onUsePrompt={(text, template) => {
                if (template === "shop-review-demo") refill(text);
                else onUseExamplePrompt(text, template);
              }} />
            )}
            onViewReport={onViewShopReviewReport}
            onReportChange={saveReviewReport}
            onOpenRectification={(taskId) => onOpenXhsRectification(taskId, true)}
          />
        ) : null}
        {shopReviewOpen && activeThreadId ? (
          <ShopReviewConversation
            key={activeThreadId}
            threadId={activeThreadId}
            onViewReport={onViewShopReviewReport}
            onReportChange={saveReviewReport}
            onOpenRectification={onOpenXhsRectification}
            onOpenLocalFiles={onOpenLocalFiles}
          />
        ) : null}
        {mock.visible && activeThreadId ? (
          <MockOperationsTranscript
            key={activeThreadId}
            current={mock.current}
            run={mock.run}
            onViewReport={onViewMockReport}
          />
        ) : null}
        {activeThreadId && sessionAgentsReady ? (
          <div className={hasSpecializedConversation ? "hidden" : "relative flex min-h-0 flex-1 overflow-hidden"}>
            {chatThreadIds.map((threadId) => {
              const isActive = threadId === activeThreadId;
              return (
                <div
                  key={threadId}
                  className={[
                    "absolute inset-0 flex min-h-0 min-w-0 flex-col",
                    isActive ? "z-10" : "pointer-events-none z-0 hidden",
                  ].join(" ")}
                  aria-hidden={!isActive}
                >
                  <SessionChatRuntime
                    threadId={threadId}
                    isActive={isActive}
                    showWelcome
                    chatInput={ChatInput}
                    capabilitiesReady={capabilitiesReady}
                    pendingBranchRun={pendingBranchRun}
                    onPendingBranchRunDispatched={onPendingBranchRunDispatched}
                    getRunForwardedProps={getRunForwardedProps}
                    onUserMessageSubmitted={onUserMessageSubmitted}
                    onUseExamplePrompt={onUseExamplePrompt}
                  />
                </div>
              );
            })}
          </div>
        ) : !hasSpecializedConversation ? (
          <ChatInitializingState />
        ) : null}
      </div>
      </ChatLiveRunContext.Provider>
      </ChatRunStatusContext.Provider>
    </main>
  );
}

function formatPayload(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function parseJson<T>(value: unknown): T | null {
  if (value && typeof value === "object") return value as T;
  if (typeof value !== "string") return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function RunStatusPill({
  status,
}: {
  status: LiveRun["runStatus"];
}) {
  const t = useT();
  const label =
    status === "completed"
      ? t("common.completed")
      : status === "running"
        ? t("common.running")
        : status === "suspended"
          ? t("common.waiting")
          : status === "failed"
            ? t("common.failed")
            : status === "canceled"
              ? t("common.canceled")
              : t("common.ready");
  const className =
    status === "completed"
      ? "border border-step-success/20 bg-step-success/8 text-step-success"
      : status === "running"
        ? "border border-border bg-surface-subtle text-foreground"
        : status === "suspended"
          ? "border border-border bg-surface-subtle text-foreground"
          : status === "failed"
            ? "border border-step-error/20 bg-step-error/8 text-step-error"
            : status === "canceled"
              ? "border border-border bg-surface-subtle text-muted"
              : "border border-border bg-surface-subtle text-muted";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}
    >
      {status === "running" ? (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-foreground" />
      ) : null}
      {label}
    </span>
  );
}
