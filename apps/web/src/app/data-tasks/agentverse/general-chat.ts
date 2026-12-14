import { EventSourceParserStream } from "eventsource-parser/stream";
import { getAgentRuntimeUrl } from "../../../lib/config-api/client";
import type { ConversationMessageDto } from "../../../lib/config-api/types";
import { createClientId } from "../data-task-state";

export type GeneralImage = { name: string; mimeType: string; data: string };
export type GeneralOptions = {
  reasoningEffort?: "off" | "high" | "max";
  image?: GeneralImage;
};

export type ChatLine = {
  role: "assistant" | "user";
  content: string;
  id: string;
  time: string;
  model?: string;
};

export const newGeneralId = () => "av-general-" + createClientId();
export function restoreLines(messages: ConversationMessageDto[]): ChatLine[] {
  return messages.flatMap(m => {
    const content = m.contentParts?.length
      ? m.contentParts.filter(part => part.type === "text").map(part => part.text).join("")
      : m.contentText;
    if (!content?.trim()) return [];
    return [{ id: m.messageId ?? m.id, role: m.role, content, time: m.createdAt }];
  });
}

export async function runGeneral(input: {
  auth: Record<string, string>;
  threadId: string;
  runId: string;
  modelId: string;
  options?: GeneralOptions;
  user: ChatLine;
  signal: AbortSignal;
  onDelta: (id: string, text: string) => void;
}) {
  const { image, reasoningEffort } = input.options ?? {};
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
          ...(reasoningEffort && {reasoningEffort}),
          protocol: { id: "general-task", version: "1" },
          enabledDatasourceIds: [], enabledKnowledgeIds: [], enabledSkillIds: [], enabledMcpServerIds: [],
        } },
      },
    }),
  });
  if (!response.ok || !response.body) throw new Error("HTTP " + response.status);
  const stream = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()).getReader();
  let messageId = input.runId;
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done || value.data === "[DONE]") throw new Error("Stream interrupted");
      const e = JSON.parse(value.data);
      if (e.type === "RUN_ERROR") throw new Error(e.message || "Run failed");
      if (e.type === "TEXT_MESSAGE_START") messageId = e.messageId;
      if (e.type === "TEXT_MESSAGE_CONTENT" && typeof e.delta === "string") input.onDelta(e.messageId || messageId, e.delta);
      if (e.type === "RUN_FINISHED") return;
    }
  } finally { void stream.cancel().catch(() => {}); }
}
