import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

import { createMetadataStore, createVerifiedTestIdentity } from "./index.js";

it("migrates legacy sessions to DataLab and keeps each user's conversation kind immutable", async () => {
  const root = mkdtempSync(join(tmpdir(), "session-kind-"));
  const database_path = join(root, "metadata.sqlite");
  let store = await createMetadataStore({ database_path });
  const id = "av-general-legacy";
  try {
    const owner = (await createVerifiedTestIdentity(store)).userId;
    const other = (await createVerifiedTestIdentity(store)).userId;
    await store.sessions.create({ id, user_id: owner, title: "历史数据" });
    await store.runs.create({ id: "run", user_id: owner, session_id: id, status: "completed", user_input: "历史查询" });
    await store.close();
    const legacy = new DatabaseSync(database_path);
    legacy.exec(`DROP INDEX idx_sessions_user_kind_recent;
      ALTER TABLE sessions DROP COLUMN session_kind;
      DELETE FROM schema_migrations WHERE id = '0019_session_kind';`);
    legacy.close();

    store = await createMetadataStore({ database_path });
    expect(await store.sessions.list({ user_id: owner })).toMatchObject([{ id, title: "历史数据", session_kind: "datalab" }]);
    expect((await store.runs.get({ user_id: owner, run_id: "run" })).user_input).toBe("历史查询");
    await store.sessions.create({ id, user_id: owner, session_kind: "general", title: "重命名" });
    await store.sessions.create({ id, user_id: other, session_kind: "general", title: "通用" });
    await store.sessions.create({ id: "newer", user_id: other, session_kind: "datalab" });
    await store.close();
    store = await createMetadataStore({ database_path });
    expect(await store.sessions.list({ user_id: owner, session_kind: "general" })).toEqual([]);
    expect(await store.sessions.list({ user_id: owner })).toMatchObject([{ id, title: "重命名" }]);
    expect(await store.sessions.list({ user_id: other, session_kind: "general", limit: 1 }))
      .toMatchObject([{ id, title: "通用" }]);
    expect(await store.sessions.list({ user_id: other })).toMatchObject([{ id: "newer" }]);
  } finally {
    await store.close();
    rmSync(root, { recursive: true, force: true });
  }
});
