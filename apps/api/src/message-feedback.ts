import type { MetadataStore } from "@datafoundry/metadata";
import { resolveSessionLineage } from "./session-branching.js";
import { isShopReviewDemoReply } from "./shop-review-demo.js";
import { getPlatformOps } from "./platform-ops.js";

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

export async function listMessageFeedback(metadataStore: MetadataStore, scope: SessionScope): Promise<MessageFeedback[]> {
  const value = (await metadataStore.configResources.find(feedbackResource(scope)))?.payload.feedback;
  return Array.isArray(value) ? value.filter(isMessageFeedback) : [];
}

async function resolveAssistantMessageId(metadataStore: MetadataStore, scope: SessionScope, reference: string): Promise<string | undefined> {
  if (await isShopReviewDemoReply(metadataStore, scope, reference)) return reference;
  if ((await getPlatformOps(metadataStore, scope))?.turns.some(turn => turn.id === reference)) return reference;
  const lineage = await resolveSessionLineage({ metadataStore, sessionId: scope.sessionId, userId: scope.userId });
  for (const segment of [...lineage.segments].reverse()) {
    const candidate = await metadataStore.conversationMessages.findByReference({
      user_id: scope.userId,
      session_id: segment.sessionId,
      message_id: reference
    });
    if (!candidate || (segment.maxPosition !== undefined && candidate.position > segment.maxPosition)) continue;
    if (candidate.role === "assistant" && candidate.content_text.trim()) return candidate.message_id ?? candidate.id;
    return;
  }
}

/** Update one vote inside the workspace configuration transaction. */
export async function setMessageFeedback(
  metadataStore: MetadataStore,
  scope: SessionScope,
  messageReference: string,
  vote: MessageVote | null
): Promise<MessageFeedback | { messageId: string; vote: null } | undefined> {
  if (!await metadataStore.sessions.find({ user_id: scope.userId, session_id: scope.sessionId })) return;
  const messageId = await resolveAssistantMessageId(metadataStore, scope, messageReference);
  if (!messageId) return;
  const resource = feedbackResource(scope);
  const feedback = await listMessageFeedback(metadataStore, scope);
  const previous = feedback.find((entry) => entry.messageId === messageId);
  if (previous?.vote === vote) return previous;
  if (!previous && vote === null) return { messageId, vote };

  const remaining = feedback.filter((entry) => entry.messageId !== messageId);
  if (vote === null) {
    if (remaining.length === 0) await metadataStore.configResources.delete(resource);
    else await metadataStore.configResources.upsert({ ...resource, name: "Conversation feedback", payload: { feedback: remaining } });
    return { messageId, vote };
  }

  const updated = { messageId, vote, updatedAt: new Date().toISOString() };
  await metadataStore.configResources.upsert({ ...resource, name: "Conversation feedback", payload: { feedback: [...remaining, updated] } });
  return updated;
}
