import { mkdtempSync, rmSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext } from "./config-api.js";

it("persists scoped feedback on visible assistant replies, supports changes and clears deleted sessions", async () => {
  const root = mkdtempSync(join(tmpdir(), "datalab-feedback-"));
  const database_path = join(root, "metadata.sqlite");
  let metadataStore = await createMetadataStore({ database_path });
  try {
    const identity = await createVerifiedTestIdentity(metadataStore);
    const secondUser = await createVerifiedTestIdentity(metadataStore);
    const differentWorkspace = { ...identity, workspaceId: secondUser.workspaceId };
    const sessionId = "sales";
    const branchId = "sales-follow-up";
    const user_id = identity.userId;
    const run_id = "sales-report";
    await metadataStore.sessions.create({ user_id, id: sessionId, title: "Weekly sales" });
    await metadataStore.sessions.create({ user_id, id: branchId, title: "Follow up" });
    await metadataStore.runs.create({ user_id, id: run_id, session_id: sessionId, user_input: "Show sales.", status: "completed" });
    const append = async (id: string, role: "user" | "assistant", text: string) => await metadataStore.conversationMessages.append({
      user_id,
      session_id: sessionId,
      run_id,
      id: `record-${id}`,
      message_id: id,
      role,
      source: role === "user" ? "client" : "agent",
      content_text: text,
      content: { text }
    });
    await append("question", "user", "Show sales.");
    const reply = await append("reply", "assistant", "Weekly sales increased.");
    await append("subsequent-reply", "assistant", "The leading product was a bag.");
    await append("tool-parent", "assistant", "");
    await metadataStore.sessionBranches.create({
      id: branchId,
      user_id,
      child_session_id: branchId,
      parent_session_id: sessionId,
      root_session_id: sessionId,
      fork_run_id: run_id,
      fork_message_end_position: reply.position
    });

    const request = (session: string, body?: Record<string, unknown>, actor = identity) => {
      const url = `/api/v1/sessions/${session}/message-feedback`;
      const incoming = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
        method: body ? "POST" : "GET",
        url,
        headers: { "content-type": "application/json" }
      }) as IncomingMessage;
      return handleConfigApiRequest(incoming, url, { ...actor, metadataStore } as unknown as ConfigApiContext);
    };
    const like = { messageId: "reply", vote: "like" };
    const dislike = { messageId: "reply", vote: "dislike" };
    const clear = { messageId: "reply", vote: null };
    const empty = { status: 200, body: { data: { feedback: [] } } };
    expect(await request(sessionId)).toMatchObject(empty);
    for (const messageId of ["missing", "question", "tool-parent"]) {
      expect(await request(sessionId, { ...like, messageId })).toMatchObject({ status: 404 });
    }
    expect(await request(sessionId, { ...like, vote: "other" })).toMatchObject({ status: 400 });
    expect(await request(sessionId, like, secondUser)).toMatchObject({ status: 404 });
    const saved = await request(sessionId, { ...like, messageId: reply.id });
    expect(saved).toMatchObject({ status: 200, body: { data: { ...like, updatedAt: expect.any(String) } } });
    expect(await request(sessionId, like)).toEqual(saved);
    expect(await request(sessionId, undefined, secondUser)).toMatchObject(empty);
    expect(await request(sessionId, undefined, differentWorkspace)).toMatchObject(empty);
    expect(await request(branchId)).toMatchObject(empty);
    expect(await request(branchId, { ...like, messageId: "subsequent-reply" })).toMatchObject({ status: 404 });
    expect(await request(branchId, dislike)).toMatchObject({ status: 200, body: { data: dislike } });
    expect(await request(sessionId)).toMatchObject({ status: 200, body: { data: { feedback: [like] } } });

    expect(await request(sessionId, dislike)).toMatchObject({ status: 200, body: { data: dislike } });
    await metadataStore.close();
    metadataStore = await createMetadataStore({ database_path });
    expect(await request(sessionId)).toMatchObject({ status: 200, body: { data: { feedback: [dislike] } } });
    expect(await request(sessionId, clear)).toMatchObject({ status: 200, body: { data: clear } });
    expect(await request(sessionId, clear)).toMatchObject({ status: 200, body: { data: clear } });
    expect(await request(sessionId)).toMatchObject(empty);
    expect(await request(branchId)).toMatchObject({ status: 200, body: { data: { feedback: [dislike] } } });
    expect((await metadataStore.sessions.delete({ user_id, session_id: sessionId })).deletedSessionIds).toContain(branchId);
    expect(await request(branchId)).toMatchObject(empty);
  } finally {
    await metadataStore.close();
    rmSync(root, { recursive: true, force: true });
  }
});
