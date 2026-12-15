import type { ConversationMessageDto } from "../../lib/config-api/types";

export type ChatLine = {
  role: "assistant" | "user";
  content: string;
  id: string;
  time: string;
  model?: string;
};

export function restoreLines(messages: ConversationMessageDto[]): ChatLine[] {
  return messages.flatMap(m => {
    const content = m.contentParts?.length
      ? m.contentParts.filter(part => part.type === "text").map(part => part.text).join("")
      : m.contentText;
    if (!content?.trim()) return [];
    return [{ id: m.messageId ?? m.id, role: m.role, content, time: m.createdAt }];
  });
}
