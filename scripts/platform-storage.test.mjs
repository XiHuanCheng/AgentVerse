import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Client } from "pg";
import {
  createMetadataStore,
  createPostgresMetadataStore,
  createVerifiedTestIdentity
} from "@datafoundry/metadata";
import { LocalFileAssetService } from "@datafoundry/files";
import { LocalSqliteKnowledgeDocumentStore } from "../packages/knowledge/dist/document-store.js";
import { PosterStore } from "../apps/api/dist/modules/marketing/store.js";
import { RunLifecycle } from "../apps/api/dist/run-lifecycle.js";
import { migrate } from "./platform-migrate.mjs";

const url = process.env.AV_TEST_POSTGRES_URL;
const secret = randomUUID();
async function seed(db, root) {
  const { userId: user_id, workspaceId: workspace_id } = await createVerifiedTestIdentity(db);
  const scope = { user_id, workspace_id };
  const docs = new LocalSqliteKnowledgeDocumentStore(db);
  await docs.initializeSchema();
  const document_id = await docs.createDocumentWithChunks({
    user_id,
    collection_id: "catalog",
    filename: "catalog.txt",
    chunks: ["Red chair", "blue scarf"]
  });
  await docs.markDocumentReady({ document_id, user_id });
  const vault = await db.secrets.put({
    ...scope,
    owner_id: "key",
    owner_kind: "test",
    value: { value: "private" }
  });
  await db.sessions.create({ user_id, id: "thread", title: "迁移测试" });
  const run = await RunLifecycle.claim(db, { user_id, id: "run", session_id: "thread", user_input: "hello" });
  assert.ok(await run.heartbeat());
  await assert.rejects(async () =>
    await RunLifecycle.claim(db, { user_id, id: "race", session_id: "thread", user_input: "race" })
  );
  await RunLifecycle.cancel(db, run.attempt, "cancel");
  assert.equal(await run.isCurrent(), false);
  const service = new LocalFileAssetService(db, { storageRoot: join(root, "files") });
  const { ref, asset } = await service.createRef({
    ...scope,
    filename: "sample.txt",
    content: Buffer.from("shared bytes"),
    source: "workspace"
  });
  return { ...scope, vault, id: ref.id, path: asset.storage_path };
}
async function check(db, root, fixture) {
  const { user_id, workspace_id, id, vault } = fixture;
  const docs = new LocalSqliteKnowledgeDocumentStore(db);
  assert.equal(
    (await docs.retrieveFullText({ user_id, collection_id: "catalog", query: "chair", policy: { topK: 1 } }))[0]
      .content,
    "Red chair"
  );
  assert.equal((await db.sessions.listAsync({ user_id }))[0].title, "迁移测试");
  assert.deepEqual(await db.secrets.get({ user_id, workspace_id, ref: vault }), { value: "private" });
  const scope = { user_id, run_id: "run" };
  assert.equal((await db.runs.get(scope)).status, "canceled");
  assert.deepEqual(
    (await db.runEvents.listByRun(scope)).map((e) => e.seq),
    [1, 2, 3, 4]
  );
  const service = new LocalFileAssetService(db, { storageRoot: join(root, "files") });
  assert.equal((await service.readRef({ user_id, workspace_id, id })).body.toString(), "shared bytes");
}
for (const backend of ["sqlite", "postgres"]) {
  test(
    "metadata, leases, ordered history and shared files on " + backend,
    { skip: backend === "postgres" && !url },
    async () => {
      const root = await mkdtemp(join(tmpdir(), "av-contract-"));
      const schema = "av_test_" + randomUUID().replaceAll("-", "");
      let db;
      try {
        db =
          backend === "sqlite"
            ? await createMetadataStore({ database_path: ":memory:", secret_master_key: secret })
            : await createPostgresMetadataStore(url, secret, schema);
        await check(db, root, await seed(db, root));
      } finally {
        await db?.close();
        if (backend === "postgres") await drop(schema);
        await rm(root, { recursive: true, force: true, maxRetries: 4 });
      }
    }
  );
}

async function drop(schema) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await c.end();
  }
}

test(
  "migration, independent read-only verification, rollback and corrupt file detection",
  { skip: !url },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-move-"));
    const source = join(dir, "frozen"),
      target = join(dir, "shared");
    const schema = "av_test_" + randomUUID().replaceAll("-", "");
    const database_path = join(source, "metadata", "workbench.sqlite");
    const args = { url, schema, source, target };
    try {
      const db = await createMetadataStore({ database_path, secret_master_key: secret });
      const fixture = await seed(db, source);
      await db.close();
      const posters = new PosterStore({ filename: join(source, "metadata", "posters.sqlite") });
      const owner = { userId: fixture.user_id, workspaceId: fixture.workspace_id };
      const job = await posters.create(owner, "example", { kind: "image" });
      const lease = await posters.claim("renderer");
      await posters.acknowledge(job.jobId, "renderer", lease.leaseToken, Buffer.from("sample image"));
      await posters.close();
      await mkdir(join(source, "mastra"));
      const mastra = new DatabaseSync(join(source, "mastra", "agent-state.sqlite"));
      mastra.exec("CREATE TABLE checkpoints (step INTEGER); INSERT INTO checkpoints VALUES(7)");
      mastra.close();
      const before = await readFile(database_path);
      const report = await migrate(args);
      assert.equal(report.mastra, true);
      assert.equal(report.counts.run_events, 4);
      assert.equal(report.counts.av_poster_jobs, 1);
      assert.equal(report.counts.knowledge_chunks, 2);
      assert.deepEqual((await migrate({ ...args, verify: true })).counts, report.counts);
      await assert.rejects(migrate({ ...args, target: join(dir, "another") }), /already exists/);
      const moved = await createPostgresMetadataStore(url, secret, schema);
      try {
        await check(moved, target, fixture);
      } finally {
        await moved.close();
      }
      assert.deepEqual(await readFile(database_path), before);
      const original = await createMetadataStore({ database_path, secret_master_key: secret });
      try {
        await check(original, source, fixture);
      } finally {
        await original.close();
      }
      await writeFile(fixture.path.replace(source, target), "corrupted");
      await assert.rejects(migrate({ ...args, verify: true }), /Content mismatch/);
    } finally {
      await drop(schema);
      await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  }
);
