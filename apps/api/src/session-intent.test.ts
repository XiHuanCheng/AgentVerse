import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMetadataStore, createVerifiedTestIdentity, type MetadataStore } from "@datafoundry/metadata";

import { commitSessionIntentFromRoute, resolveSessionIntentForRun } from "./session-intent.js";

describe("session intent run wiring", () => {
  let root: string;
  let metadata: MetadataStore;
  let userId: string;
  let nextRunNumber: number;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "session-intent-wiring-"));
    metadata = await createMetadataStore({ database_path: join(root, "metadata.sqlite") });
    userId = (await createVerifiedTestIdentity(metadata)).userId;
    await metadata.sessions.create({ user_id: userId, id: "session-1", title: "t" });
    nextRunNumber = 0;
  });

  afterEach(async () => {
    await metadata.close();
    rmSync(root, { recursive: true, force: true });
  });

  const persist = async (input: {
    source: string;
    reasonCodes?: string[];
    userInput?: string;
    protocolId?: string;
    taskRelation?: "continue" | "refine" | "replace" | "side-chat";
  }) => {
    nextRunNumber += 1;
    const runId = `run-${nextRunNumber}`;
    await metadata.runs.create({
      user_id: userId,
      id: runId,
      session_id: "session-1",
      user_input: input.userInput ?? "帮我分析当前数据",
      status: "running"
    });
    const base = await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-1" });
    return await commitSessionIntentFromRoute({
      metadataStore: metadata,
      userId,
      sessionId: "session-1",
      runId,
      userInput: input.userInput ?? "帮我分析当前数据",
      ...(base ? { expectedBaseRevisionId: base.revisionId } : {}),
      route: {
        definition: { id: input.protocolId ?? "data-analysis", version: "1" },
        reasonCodes: input.reasonCodes ?? [],
        source: input.source,
        taskRelation: input.taskRelation ?? "replace"
      }
    });
  };

  it.each([
    ["explicit", []],
    ["classifier", ["FOLLOW_UP"]],
    ["deterministic", ["ANALYTIC_INTENT"]]
  ])("persists the intent for a %s route", async (source, reasonCodes) => {
    expect(await persist({ source, reasonCodes: reasonCodes as string[] })).toBeDefined();
    expect(await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-1" }))
      .toMatchObject({ protocolId: "data-analysis", protocolVersion: "1", intentText: "帮我分析当前数据" });
  });

  it.each([
    ["default", []],
    ["deterministic", ["SESSION_INTENT_INHERITED"]],
    ["deterministic", ["PROTOCOL_SEGMENT_RESTORED"]]
  ])("does not overwrite the intent for a %s route with %j", async (source, reasonCodes) => {
    expect(await persist({ source: "deterministic", reasonCodes: ["ANALYTIC_INTENT"] })).toBeDefined();

    expect(await persist({
      source,
      reasonCodes: reasonCodes as string[],
      userInput: "再次尝试",
      protocolId: "general-task",
      taskRelation: "side-chat"
    })).toBeDefined();

    expect(await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-1" }))
      .toMatchObject({ protocolId: "data-analysis", protocolVersion: "1", intentText: "帮我分析当前数据" });
  });

  it("skips persistence for empty user input", async () => {
    expect(await persist({ source: "classifier", userInput: "   " })).toBeUndefined();
    expect(await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-1" }))
      .toBeUndefined();
  });

  it("resolves the intent for a branched session through its lineage", async () => {
    const active = await persist({ source: "deterministic", reasonCodes: ["ANALYTIC_INTENT"] });
    expect(active).toBeDefined();
    await metadata.sessions.create({ user_id: userId, id: "session-branch", title: "b" });
    await metadata.sessionBranches.create({
      user_id: userId, id: "branch:session-branch", child_session_id: "session-branch",
      parent_session_id: "session-1", root_session_id: "session-1",
      fork_run_id: "run-1", fork_message_end_position: 1,
      fork_intent_revision_id: active!.revisionId
    });

    expect(await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-branch" }))
      .toMatchObject({ protocolId: "data-analysis", protocolVersion: "1", intentText: "帮我分析当前数据" });
  });

  it("fails route commit when the resolved base changed during agent assembly", async () => {
    const original = await persist({ source: "deterministic", reasonCodes: ["ANALYTIC_INTENT"] });
    await metadata.runs.create({
      user_id: userId,
      id: "run-concurrent",
      session_id: "session-1",
      user_input: "写 README",
      status: "running"
    });
    const concurrent = await metadata.sessionIntents.upsert({
      user_id: userId,
      session_id: "session-1",
      protocol_id: "general-task",
      protocol_version: "1",
      intent_text: "写 README",
      source_run_id: "run-concurrent"
    });
    await metadata.runs.create({
      user_id: userId,
      id: "run-stale",
      session_id: "session-1",
      user_input: "继续分析",
      status: "running"
    });

    await expect(async () => await commitSessionIntentFromRoute({
      metadataStore: metadata,
      userId,
      sessionId: "session-1",
      runId: "run-stale",
      userInput: "继续分析",
      expectedBaseRevisionId: original!.revisionId,
      route: {
        definition: { id: "data-analysis", version: "1" },
        reasonCodes: ["FOLLOW_UP"],
        source: "classifier",
        taskRelation: "continue"
      }
    })).rejects.toThrow("SESSION_INTENT_REVISION_CONFLICT:session-1");
    expect((await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-1" }))?.revisionId)
      .toBe(concurrent.id);
  });

  it("resumes from the run's active binding even after the session head is replaced", async () => {
    const original = await persist({ source: "deterministic", reasonCodes: ["ANALYTIC_INTENT"] });
    const originalBinding = await metadata.sessionIntents.findRunBinding({ user_id: userId, run_id: "run-1" });
    const replacement = await persist({
      source: "classifier",
      userInput: "写 README",
      protocolId: "general-task",
      taskRelation: "replace"
    });

    expect((await resolveSessionIntentForRun({
      metadataStore: metadata,
      userId,
      sessionId: "session-1",
      runId: "run-1"
    }))?.revisionId).toBe(original?.revisionId);
    expect((await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-1" }))?.revisionId)
      .toBe(replacement?.revisionId);

    const resumed = await commitSessionIntentFromRoute({
      metadataStore: metadata,
      userId,
      sessionId: "session-1",
      runId: "run-1",
      userInput: "再次尝试",
      expectedBaseRevisionId: original!.revisionId,
      route: {
        definition: { id: "data-analysis", version: "1" },
        reasonCodes: ["PROTOCOL_SEGMENT_RESTORED"],
        source: "deterministic",
        taskRelation: "continue"
      }
    });

    expect(resumed?.revisionId).toBe(original?.revisionId);
    expect(await metadata.sessionIntents.findRunBinding({ user_id: userId, run_id: "run-1" }))
      .toEqual(originalBinding);
    expect((await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-1" }))?.revisionId)
      .toBe(replacement?.revisionId);
  });

  it("does not give a previously intent-less run a future session task on resume", async () => {
    const sideChat = await persist({
      source: "default",
      userInput: "谢谢",
      protocolId: "general-task",
      taskRelation: "side-chat"
    });
    expect(sideChat).toBeUndefined();
    const replacement = await persist({
      source: "classifier",
      userInput: "分析订单",
      protocolId: "data-analysis",
      taskRelation: "replace"
    });

    expect(await resolveSessionIntentForRun({
      metadataStore: metadata,
      userId,
      sessionId: "session-1",
      runId: "run-1"
    })).toBeUndefined();
    expect(await commitSessionIntentFromRoute({
      metadataStore: metadata,
      userId,
      sessionId: "session-1",
      runId: "run-1",
      userInput: "谢谢",
      route: {
        definition: { id: "general-task", version: "1" },
        reasonCodes: ["PROTOCOL_SEGMENT_RESTORED"],
        source: "deterministic",
        taskRelation: "continue"
      }
    })).toBeUndefined();
    expect((await resolveSessionIntentForRun({ metadataStore: metadata, userId, sessionId: "session-1" }))?.revisionId)
      .toBe(replacement?.revisionId);
  });
});
