import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "pg";
import { runtimeTestStore } from "./lib/runtime-test-store.mjs";

const pgUrl = process.env.AV_TEST_POSTGRES_URL;
for (const backend of ["sqlite", "postgres"]) {
  const pg = backend === "postgres";
  test(backend + " keeps HTTP responsive and isolates concurrent and nested transactions",
    { skip: pg && !pgUrl, timeout: 30000 }, async () => {
      const root = await mkdtemp(join(tmpdir(), "av-async-"));
      const databasePath = join(root, "metadata.sqlite");
      const fixture = runtimeTestStore({ databasePath, postgresUrl: pg ? pgUrl : undefined });
      Object.assign(process.env, {
        AUTH_SESSION_SECRET: "async-repository-test-session-secret",
        AUTH_PUBLIC_BASE_URL: "http://127.0.0.1:3000",
        AUTH_EMAIL_DELIVERY: "test",
        AUTH_REGISTRATION_MODE: "open",
        SECRET_MASTER_KEY: "async-repository-test-master-key",
        STORAGE_ROOT_DIR: root,
        WORKBUDDY_MODEL_CONFIG: ""
      });
      const { createServer } = await import("../apps/api/dist/server.js");
      const store = await fixture.open();
      const { db } = store;
      let server;
      try {
        server = await createServer({ metadataStore: store, taskStateRuntime: {} });
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        const url = "http://127.0.0.1:" + server.address().port;
        await db.exec("CREATE TABLE async_probe (id INTEGER PRIMARY KEY)");
        const insert = (id) => db.prepare("INSERT INTO async_probe (id) VALUES (?)").run(id);
        const list = async () => (await db.prepare("SELECT id FROM async_probe ORDER BY id").all()).map(r => r.id);
        const started = Promise.withResolvers();
        const resume = Promise.withResolvers();
        const aborted = db.transaction(async () => {
          await insert(1);
          started.resolve();
          await resume.promise;
          // A nested failure cannot be swallowed and then committed by the outer scope.
          await db.transaction(async () => {
            await insert(2);
            throw new Error("abort");
          }).catch(() => {});
        });
        await Promise.race([started.promise, aborted]);
        const otherRequest = insert(3);
        resume.resolve();
        await assert.rejects(aborted, /METADATA_TRANSACTION_ABORTED/);
        await otherRequest;
        assert.deepEqual(await list(), [3]);

        const late = Promise.withResolvers();
        let detached;
        await db.transaction(async () => {
          await db.transaction(() => insert(4));
          detached = late.promise.then(() => insert(5));
        });
        late.resolve();
        await assert.rejects(detached, /METADATA_TRANSACTION_CLOSED/);
        assert.deepEqual(await list(), [3, 4]);

        // Hold a real, independent lock. Only this HTTP client's continuation releases it.
        const blocker = pg ? new Client({ connectionString: pgUrl }) : new DatabaseSync(databasePath);
        if (pg) {
          const { name } = await db.prepare("SELECT current_schema() AS name").get();
          assert.match(name, /^av_test_[a-f0-9]{32}$/);
          await blocker.connect();
          await blocker.query("BEGIN; LOCK TABLE " + name + ".async_probe IN ACCESS EXCLUSIVE MODE");
        } else {
          blocker.exec("BEGIN IMMEDIATE");
        }
        let settled = false;
        const blocked = insert(6).finally(() => { settled = true; });
        try {
          await delay(50);
          assert.equal((await fetch(url + "/healthz")).status, 200);
          if (pg) assert.equal((await fetch(url + "/ready")).status, 200);
          assert.equal(settled, false, "the request must finish before the lock is released");
        } finally {
          if (pg) {
            await blocker.query("ROLLBACK");
            await blocker.end();
          } else {
            blocker.exec("ROLLBACK");
            blocker.close();
          }
          await blocked;
        }
        assert.deepEqual(await list(), [3, 4, 6]);
      } finally {
        if (server) await new Promise(resolve => server.close(resolve));
        await store.close();
        await fixture.cleanup();
        await rm(root, { recursive: true, force: true, maxRetries: 4 });
      }
    });
}
