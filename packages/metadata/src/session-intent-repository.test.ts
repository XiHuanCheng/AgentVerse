import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMetadataStore, createVerifiedTestIdentity, type MetadataStore } from "./index.js";

describe("SessionIntentRepository", () => {
  let root: string;
  let metadata: MetadataStore;
  let userId: string;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "session-intent-"));
    metadata = await createMetadataStore({ database_path: join(root, "metadata.sqlite") });
    userId = (await createVerifiedTestIdentity(metadata)).userId;
  });

  afterEach(async () => {
    await metadata.close();
    rmSync(root, { recursive: true, force: true });
  });

  const seedSessionWithRun = async (sessionId: string, runId: string, userInput: string): Promise<void> => {
    await metadata.sessions.create({ user_id: userId, id: sessionId, title: "t" });
    await metadata.runs.create({
      user_id: userId,
      id: runId,
      session_id: sessionId,
      user_input: userInput,
      status: "completed"
    });
  };

  it("upserts and reads the session intent", async () => {
    await seedSessionWithRun("session-1", "run-1", "帮我分析当前数据");

    await metadata.sessionIntents.upsert({
      user_id: userId,
      session_id: "session-1",
      protocol_id: "data-analysis",
      protocol_version: "1",
      intent_text: "帮我分析当前数据",
      source_run_id: "run-1"
    });
    const intent = await metadata.sessionIntents.find({ user_id: userId, session_id: "session-1" });

    expect(intent).toMatchObject({
      protocol_id: "data-analysis",
      protocol_version: "1",
      intent_text: "帮我分析当前数据",
      source_run_id: "run-1"
    });
  });

  it("overwrites the previous intent on upsert", async () => {
    await seedSessionWithRun("session-1", "run-1", "first");
    await metadata.runs.create({
      user_id: userId, id: "run-2", session_id: "session-1", user_input: "second", status: "completed"
    });

    await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-1", protocol_id: "general-task",
      protocol_version: "1", intent_text: "first", source_run_id: "run-1"
    });
    await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-1", protocol_id: "data-analysis",
      protocol_version: "1", intent_text: "second", source_run_id: "run-2"
    });

    expect(await metadata.sessionIntents.find({ user_id: userId, session_id: "session-1" })).toMatchObject({
      protocol_id: "data-analysis",
      intent_text: "second",
      source_run_id: "run-2"
    });
  });

  it("returns undefined for a session without intent or lineage", async () => {
    await seedSessionWithRun("session-1", "run-1", "hello");

    expect(await metadata.sessionIntents.resolveForSession({ user_id: userId, session_id: "session-1" }))
      .toBeUndefined();
  });

  it("resolves a branched session's intent through its parent lineage", async () => {
    await seedSessionWithRun("session-root", "run-root", "帮我分析当前数据");
    const rootIntent = await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-root", protocol_id: "data-analysis",
      protocol_version: "1", intent_text: "帮我分析当前数据", source_run_id: "run-root"
    });
    // First-level branch, then a branch of the branch: neither has its own intent.
    await metadata.sessions.create({ user_id: userId, id: "session-branch", title: "b" });
    await metadata.sessionBranches.create({
      user_id: userId, id: "branch:session-branch", child_session_id: "session-branch",
      parent_session_id: "session-root", root_session_id: "session-root",
      fork_run_id: "run-root", fork_message_end_position: 1,
      fork_intent_revision_id: rootIntent.id
    });
    await metadata.sessions.create({ user_id: userId, id: "session-grandchild", title: "g" });
    await metadata.sessionBranches.create({
      user_id: userId, id: "branch:session-grandchild", child_session_id: "session-grandchild",
      parent_session_id: "session-branch", root_session_id: "session-root",
      fork_run_id: "run-root", fork_message_end_position: 1,
      fork_intent_revision_id: rootIntent.id
    });

    const resolved = await metadata.sessionIntents.resolveForSession({
      user_id: userId,
      session_id: "session-grandchild"
    });

    expect(resolved).toMatchObject({
      session_id: "session-root",
      protocol_id: "data-analysis",
      intent_text: "帮我分析当前数据"
    });
  });

  it("prefers the branched session's own intent over its parent's", async () => {
    await seedSessionWithRun("session-root", "run-root", "分析订单");
    await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-root", protocol_id: "data-analysis",
      protocol_version: "1", intent_text: "分析订单", source_run_id: "run-root"
    });
    await metadata.sessions.create({ user_id: userId, id: "session-branch", title: "b" });
    await metadata.sessionBranches.create({
      user_id: userId, id: "branch:session-branch", child_session_id: "session-branch",
      parent_session_id: "session-root", root_session_id: "session-root",
      fork_run_id: "run-root", fork_message_end_position: 1
    });
    await metadata.runs.create({
      user_id: userId, id: "run-branch", session_id: "session-branch",
      user_input: "分析退货", status: "completed"
    });
    await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-branch", protocol_id: "data-analysis",
      protocol_version: "1", intent_text: "分析退货", source_run_id: "run-branch"
    });

    expect(await metadata.sessionIntents.resolveForSession({ user_id: userId, session_id: "session-branch" }))
      .toMatchObject({ session_id: "session-branch", intent_text: "分析退货" });
  });

  it("deletes session intents with the session", async () => {
    await seedSessionWithRun("session-1", "run-1", "分析");
    await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-1", protocol_id: "data-analysis",
      protocol_version: "1", intent_text: "分析", source_run_id: "run-1"
    });

    const result = await metadata.sessions.delete({ user_id: userId, session_id: "session-1" });

    expect(result.deleted).toBe(true);
    expect(await metadata.sessionIntents.find({ user_id: userId, session_id: "session-1" })).toBeUndefined();
  });

  it("rejects a stale expected head without changing the active revision", async () => {
    await seedSessionWithRun("session-cas", "run-cas", "分析订单");
    const first = await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-cas", protocol_id: "data-analysis",
      protocol_version: "1", intent_text: "分析订单", source_run_id: "run-cas"
    });

    await expect(async () => await metadata.sessionIntents.commit({
      user_id: userId,
      session_id: "session-cas",
      expected_head_revision_id: "stale-revision",
      intent_id: first.intent_id,
      previous_revision_id: first.id,
      protocol_id: "data-analysis",
      protocol_version: "1",
      intent_text: "分析订单并分组",
      change_kind: "refine",
      source_run_id: "run-cas"
    })).rejects.toThrow("SESSION_INTENT_REVISION_CONFLICT:session-cas");
    expect((await metadata.sessionIntents.find({ user_id: userId, session_id: "session-cas" }))?.id).toBe(first.id);
  });

  it("keeps a branch pinned when the parent intent changes after the fork", async () => {
    await seedSessionWithRun("session-parent", "run-parent-a", "分析订单");
    await metadata.runs.create({
      user_id: userId, id: "run-parent-b", session_id: "session-parent",
      user_input: "写 README", status: "completed"
    });
    const forkIntent = await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-parent", protocol_id: "data-analysis",
      protocol_version: "1", intent_text: "分析订单", source_run_id: "run-parent-a"
    });
    await metadata.sessions.create({ user_id: userId, id: "session-child", title: "child" });
    await metadata.sessionBranches.create({
      user_id: userId, id: "branch:child", child_session_id: "session-child",
      parent_session_id: "session-parent", root_session_id: "session-parent",
      fork_run_id: "run-parent-a", fork_message_end_position: 1,
      fork_intent_revision_id: forkIntent.id
    });
    await metadata.sessionIntents.upsert({
      user_id: userId, session_id: "session-parent", protocol_id: "general-task",
      protocol_version: "1", intent_text: "写 README", source_run_id: "run-parent-b"
    });

    expect(await metadata.sessionIntents.resolveForSession({ user_id: userId, session_id: "session-child" }))
      .toMatchObject({ id: forkIntent.id, protocol_id: "data-analysis", intent_text: "分析订单" });
  });
});
