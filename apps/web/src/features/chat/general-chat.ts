import { EventSourceParserStream } from "eventsource-parser/stream";
import type { ModelRoute } from "@datafoundry/contracts";
import { getAgentRuntimeUrl } from "../../lib/config-api/client";
import type { ChatLine } from "../../workbench/chat/transcript";
export { restoreLines, type ChatLine } from "../../workbench/chat/transcript";
import { createClientId } from "../../workbench/workspace-state";

export type GeneralImage = { name: string; mimeType: string; data: string };
export type GeneralOptions = {
  modelRoute?: ModelRoute;
  reasoningEffort?: "off" | "high" | "max";
  image?: GeneralImage;
  enabledKnowledgeIds?: string[];
};

export type ChatToolActivity = {
  toolCallId: string;
  toolName: string;
  status: "running" | "completed" | "failed";
  query?: string;
  collectionId?: string;
  chunkCount?: number;
};

export const newGeneralId = () => "av-general-" + createClientId();

export async function runGeneral(input: {
  auth: Record<string, string>;
  threadId: string;
  runId: string;
  modelId: string;
  options?: GeneralOptions;
  user: ChatLine;
  signal: AbortSignal;
  onDelta: (id: string, text: string) => void;
  onToolActivity?: (activity: ChatToolActivity) => void;
  onMemoryExtracted?: (count: number) => void;
}) {
  const { image, reasoningEffort, enabledKnowledgeIds } = input.options ?? {};
  const content = image
    ? [{ type: "text", text: input.user.content }, { type: "binary", mimeType: image.mimeType, data: image.data }]
    : input.user.content;
  const response = await fetch(getAgentRuntimeUrl(), {
    method: "POST", signal: input.signal,
    headers: { ...input.auth, Accept: "text/event-stream", "Content-Type": "application/json" },
    body: JSON.stringify({
      method: "agent/run", params: { agentId: "dataFoundry" },
      body: {
        threadId: input.threadId, runId: input.runId,
        state: {}, tools: [], context: [],
        messages: [{ id: input.user.id, role: "user", content }],
        forwardedProps: { run_config: {
          sessionKind: "general",
          activeLlmProfileId: input.modelId,
          ...(input.options?.modelRoute && { modelRoute: input.options.modelRoute }),
          ...(reasoningEffort && {reasoningEffort}),
          protocol: { id: "general-task", version: "1" },
          enabledDatasourceIds: [],
          enabledKnowledgeIds: image ? [] : (enabledKnowledgeIds ?? []),
          enabledSkillIds: [],
          enabledMcpServerIds: [],
        } },
      },
    }),
  });
  if (!response.ok || !response.body) throw new Error("HTTP " + response.status);
  const stream = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()).getReader();
  let messageId = input.runId;
  const toolArgs = new Map<string, string>();
  const toolActivities = new Map<string, ChatToolActivity>();
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done || value.data === "[DONE]") throw new Error("Stream interrupted");
      const e = JSON.parse(value.data);
      if (e.type === "RUN_ERROR") throw new Error(e.message || "Run failed");
      if (e.type === "TEXT_MESSAGE_START") messageId = e.messageId;
      if (e.type === "TEXT_MESSAGE_CONTENT" && typeof e.delta === "string") input.onDelta(e.messageId || messageId, e.delta);
      if (e.type === "TOOL_CALL_START" && typeof e.toolCallId === "string") {
        const activity: ChatToolActivity = {
          toolCallId: e.toolCallId,
          toolName: typeof e.toolCallName === "string" ? e.toolCallName : (typeof e.toolName === "string" ? e.toolName : "tool"),
          status: "running",
        };
        toolActivities.set(e.toolCallId, activity);
        input.onToolActivity?.(activity);
      }
      if (e.type === "TOOL_CALL_ARGS" && typeof e.toolCallId === "string" && typeof e.delta === "string") {
        const nextArgs = (toolArgs.get(e.toolCallId) ?? "") + e.delta;
        toolArgs.set(e.toolCallId, nextArgs);
        const existing = toolActivities.get(e.toolCallId);
        const parsed = parseRecord(nextArgs);
        if (existing && parsed) {
          const updated: ChatToolActivity = {
            ...existing,
            ...(typeof parsed.query === "string" ? { query: parsed.query } : {}),
            ...(typeof parsed.collection_id === "string" ? { collectionId: parsed.collection_id } : {}),
          };
          toolActivities.set(e.toolCallId, updated);
          input.onToolActivity?.(updated);
        }
      }
      if (e.type === "TOOL_CALL_RESULT" && typeof e.toolCallId === "string") {
        const existing = toolActivities.get(e.toolCallId) ?? {
          toolCallId: e.toolCallId,
          toolName: typeof e.toolCallName === "string" ? e.toolCallName : "retrieve_knowledge",
          status: "completed" as const,
        };
        const parsed = typeof e.content === "string" ? parseRecord(e.content) : (isPlainRecord(e.content) ? e.content : undefined);
        const failed = Boolean(parsed && (parsed.tool_error === true || typeof parsed.error === "string"));
        const chunkCount = Array.isArray(parsed?.chunks)
          ? parsed.chunks.length
          : (typeof parsed?.chunk_count === "number" ? parsed.chunk_count : undefined);
        const updated: ChatToolActivity = {
          ...existing,
          status: failed ? "failed" : "completed",
          ...(chunkCount !== undefined ? { chunkCount } : {}),
        };
        toolActivities.set(e.toolCallId, updated);
        input.onToolActivity?.(updated);
      }
      if (e.type === "CUSTOM" && e.name === "memory.long-term.extracted" && isPlainRecord(e.value)) {
        const count = typeof e.value.count === "number" ? e.value.count : 0;
        if (count > 0) input.onMemoryExtracted?.(count);
      }
      if (e.type === "RUN_FINISHED") return;
    }
  } finally { void stream.cancel().catch(() => {}); }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRecord(raw: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPlainRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}
