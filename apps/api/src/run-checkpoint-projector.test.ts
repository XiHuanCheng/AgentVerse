import { createCustomEvent } from "@datafoundry/agent-runtime";
import { createMetadataStore, createVerifiedTestIdentity, RunEventWriter } from "@datafoundry/metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { RunCheckpointProjector } from "./run-checkpoint-projector.js";

describe("RunCheckpointProjector protocol events", () => {
  it("projects protocol phase entry against the referenced latest ContextPackage", async () => {
    const root = mkdtempSync(join(tmpdir(), "protocol-checkpoint-"));
    try {
      const metadata = await createMetadataStore({ database_path: join(root, "metadata.sqlite") });
      const { userId } = await createVerifiedTestIdentity(metadata);
      await metadata.sessions.create({ user_id: userId, id: "session-1", title: "Protocol" });
      await metadata.runs.create({
        user_id: userId,
        id: "run-1",
        session_id: "session-1",
        user_input: "test",
        status: "running"
      });
      await metadata.contextPackageSnapshots.create({
        user_id: userId,
        session_id: "session-1",
        run_id: "run-1",
        package_id: "context-1",
        revision: 2,
        payload: {}
      });
      const intent = await metadata.sessionIntents.upsert({
        user_id: userId,
        session_id: "session-1",
        protocol_id: "data-analysis",
        protocol_version: "1",
        intent_text: "分析订单",
        source_run_id: "run-1"
      });
      await metadata.sessionIntents.bindRun({
        user_id: userId,
        run_id: "run-1",
        session_id: "session-1",
        active_revision_id: intent.id,
        task_relation: "replace"
      });
      const envelope = await new RunEventWriter(metadata.runEvents).write({
        user_id: userId,
        run_id: "run-1",
        session_id: "session-1",
        event: createCustomEvent("protocol.phase.entered", {
          eventId: "event-1",
          payload: { phase: "query_planning" }
        })
      });

      await new RunCheckpointProjector(metadata, userId).observe(envelope);

      expect(await metadata.checkpoints.latestByRun({ user_id: userId, run_id: "run-1" })).toMatchObject({
        kind: "protocol-phase",
        label: "Protocol phase: query_planning",
        context_package_revision: 2,
        intent_revision_id: intent.id
      });
      await metadata.close();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
