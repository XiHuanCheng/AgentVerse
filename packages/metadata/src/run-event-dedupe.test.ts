import { EventType } from "@ag-ui/core";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createMetadataStore, createVerifiedTestIdentity, RunEventWriter } from "./index.js";

describe("RunEventWriter protocol event deduplication", () => {
  it("allocates a single sequence number per protocol event under concurrent appends", async () => {
    const metadata = await createMetadataStore({ database_path: ":memory:" });
    try {
      const { userId } = await createVerifiedTestIdentity(metadata);
      const scope = { user_id: userId, run_id: "run-1", session_id: "session-1" };
      await metadata.sessions.create({ user_id: userId, id: scope.session_id });
      await metadata.runs.create({ ...scope, id: scope.run_id, user_input: "test" });
      const writer = new RunEventWriter(metadata.runEvents);
      const append = (eventId: string) => {
        const event = { type: EventType.CUSTOM, name: "protocol.state.updated", value: { eventId } };
        return writer.write({ ...scope, event });
      };
      const [first, replay, second] = await Promise.all([append("a"), append("a"), append("b")]);
      expect(replay.seq).toBe(first.seq);
      expect(second.seq).not.toBe(first.seq);
      expect((await writer.replay(scope)).map((entry) => entry.seq)).toEqual([1, 2]);
    } finally {
      await metadata.close();
    }
  });

  it("does not append a replayed protocol journal event twice", async () => {
    const root = mkdtempSync(join(tmpdir(), "protocol-event-dedupe-"));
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
      const writer = new RunEventWriter(metadata.runEvents);
      const event = {
        type: EventType.CUSTOM,
        name: "protocol.state.updated",
        value: { eventId: "protocol-event-1" }
      };

      const first = await writer.write({ user_id: userId, run_id: "run-1", session_id: "session-1", event });
      const replay = await writer.write({ user_id: userId, run_id: "run-1", session_id: "session-1", event });

      expect(replay.seq).toBe(first.seq);
      expect(await writer.replay({ user_id: userId, run_id: "run-1" })).toHaveLength(1);
      await metadata.close();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
