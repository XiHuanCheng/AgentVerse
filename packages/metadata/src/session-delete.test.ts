import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createMetadataStore, createVerifiedTestIdentity } from "./index.js";

describe("SessionRepository.delete", () => {
  it("deletes persisted protocol state and journal events with the session", async () => {
    const root = mkdtempSync(join(tmpdir(), "session-delete-protocol-"));
    const metadata = await createMetadataStore({ database_path: join(root, "metadata.sqlite") });
      const { userId } = await createVerifiedTestIdentity(metadata);
    try {
      await metadata.sessions.create({ user_id: userId, id: "session-1", title: "Protocol" });
      await metadata.runs.create({
        user_id: userId,
        id: "run-1",
        session_id: "session-1",
        user_input: "test",
        status: "completed"
      });
      await metadata.contextPackageSnapshots.create({
        user_id: userId,
        session_id: "session-1",
        run_id: "run-1",
        package_id: "context-1",
        revision: 0,
        payload: {}
      });
      await metadata.protocolStates.compareAndSetWithEvents({
        user_id: userId,
        run_id: "run-1",
        segment_id: "segment-1",
        expected_revision: -1,
        state: {
          protocolId: "general-task",
          protocolVersion: "1",
          runId: "run-1",
          segmentId: "segment-1",
          revision: 0,
          phase: "work",
          status: "completed",
          contextPackageRef: { packageId: "context-1", revision: 0 },
          actions: [],
          completionRejections: 0,
          domain: {}
        }
      }, [{
        eventId: "event-1",
        type: "protocol.run.completed",
        runId: "run-1",
        segmentId: "segment-1",
        revision: 0
      }]);

      expect(await metadata.sessions.delete({ user_id: userId, session_id: "session-1" })).toEqual({
        deleted: true,
        deletedSessionIds: ["session-1"]
      });
      expect(await metadata.sessions.list({ user_id: userId })).toHaveLength(0);
      expect(await metadata.protocolStates.find({
        user_id: userId,
        run_id: "run-1",
        segment_id: "segment-1"
      })).toBeUndefined();
      expect(await metadata.protocolStates.pendingEvents({ user_id: userId, run_id: "run-1" })).toEqual([]);
    } finally {
      await metadata.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
