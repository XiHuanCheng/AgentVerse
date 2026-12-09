import type { MetadataStore } from "@datafoundry/metadata";
import { resolveSessionLineage } from "./session-branching.js";

export type MessageVote = "like" | "dislike";

type MessageFeedback = {
  messageId: string;
  vote: MessageVote;
  updatedAt: string;
};

type SessionScope = {
  sessionId: string;
  userId: string;
  workspaceId: string;
};

const feedbackResource = (scope: SessionScope) => ({
  id: scope.sessionId,
  kind: "conversation-feedback" as const,
  user_id: scope.userId,
  workspace_id: scope.workspaceId
});

export const isMessageVote = (value: unknown): value is MessageVote =>
  value === "like" || value === "dislike";

const isMessageFeedback = (value: unknown): value is MessageFeedback =>
  typeof value === "object" && value !== null
  && "messageId" in value && typeof value.messageId === "string"
  && "vote" in value && isMessageVote(value.vote)
  && "updatedAt" in value && typeof value.updatedAt === "string";

export function listMessageFeedback(metadataStore: MetadataStore, scope: SessionScope): MessageFeedback[] {
  const value = metadataStore.configResources.find(feedbackResource(scope))?.payload.feedback;
  return Array.isArray(value) ? value.filter(isMessageFeedback) : [];
}

/** Update one vote inside the workspace configuration transaction. */
export function setMessageFeedback(
  metadataStore: MetadataStore,
  scope: SessionScope,
  messageReference: string,
  vote: MessageVote | null
): MessageFeedback | { messageId: string; vote: null } | undefined {
  if (!metadataStore.sessions.find({ user_id: scope.userId, session_id: scope.sessionId })) return;
  const lineage = resolveSessionLineage({ metadataStore, sessionId: scope.sessionId, userId: scope.userId });
  const message = [...lineage.segments].reverse().flatMap((segment) => {
    const candidate = metadataStore.conversationMessages.findByReference({
      user_id: scope.userId,
      session_id: segment.sessionId,
      message_id: messageReference
    });
    return candidate && (segment.maxPosition === undefined || candidate.position <= segment.maxPosition)
      ? [candidate] : [];
  })[0];
  if (message?.role !== "assistant" || !message.content_text.trim()) return;

  const messageId = message.message_id ?? message.id;
  const resource = feedbackResource(scope);
  const feedback = listMessageFeedback(metadataStore, scope);
  const previous = feedback.find((entry) => entry.messageId === messageId);
  if (previous?.vote === vote) return previous;
  if (!previous && vote === null) return { messageId, vote };

  const remaining = feedback.filter((entry) => entry.messageId !== messageId);
  if (vote === null) {
    if (remaining.length === 0) metadataStore.configResources.delete(resource);
    else metadataStore.configResources.upsert({ ...resource, name: "Conversation feedback", payload: { feedback: remaining } });
    return { messageId, vote };
  }

  const updated = { messageId, vote, updatedAt: new Date().toISOString() };
  metadataStore.configResources.upsert({ ...resource, name: "Conversation feedback", payload: { feedback: [...remaining, updated] } });
  return updated;
}
