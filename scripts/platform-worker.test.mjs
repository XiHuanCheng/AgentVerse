// Run after npm run build. Only explicit AV_TEST_* settings can enable external services.
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client } from "pg";
import { createAuthenticatedTestClient } from "./lib/authenticated-test-client.mjs";

const python = process.env.AV_TEST_PYTHON || "python";
const workerPath = fileURLToPath(new URL("../services/worker-python/worker.py", import.meta.url));
const pillow = spawnSync(python, ["-c", "from PIL import Image"], { timeout: 10000 });
const skip =
  pillow.status === 0 ? false : "Install services/worker-python/requirements.txt or set AV_TEST_PYTHON";
const draft = {
  productId: "chair",
  language: "en",
  channel: "Amazon",
  kind: "image",
  variant: "poster",
  style: "natural",
  copyText: "Moss armchair — Low seat with wraparound arms"
};

async function fixture(usePg, run, offlineRedis = false) {
  const original = { ...process.env };
  const root = mkdtempSync(join(tmpdir(), "agentverse-posters-"));
  const schema = "av_test_" + randomUUID().replaceAll("-", "");
  let pg,
    server,
    storage,
    unavailable,
    created = false;
  let redisConnections = 0;
  try {
    delete process.env.AV_POSTGRES_URL;
    delete process.env.AV_PG_SCHEMA;
    delete process.env.AV_REDIS_URL;
    Object.assign(process.env, {
      AV_WORKER_TOKEN: randomUUID(),
      AUTH_SESSION_SECRET: randomUUID(),
      SECRET_MASTER_KEY: randomUUID(),
      AUTH_EMAIL_DELIVERY: "test",
      AUTH_PUBLIC_BASE_URL: "http://127.0.0.1:3000",
      AUTH_REGISTRATION_MODE: "open",
      METADATA_DB_PATH: join(root, "meta.sqlite"),
      MASTRA_STORAGE_PATH: join(root, "mastra.sqlite"),
      FILE_ASSET_STORAGE_ROOT: join(root, "files"),
      WORKSPACE_ROOT: join(root, "workspaces"),
      STORAGE_ROOT_DIR: root,
      EMBEDDING_API_KEY: "",
      LLM_API_KEY: ""
    });
    if (usePg) {
      const url = new URL(process.env.AV_TEST_POSTGRES_URL);
      pg = new Client({ connectionString: url.href });
      await pg.connect();
      process.env.AV_PG_SCHEMA = schema;
      created = true;
      process.env.AV_POSTGRES_URL = url.href;
      if (process.env.AV_TEST_REDIS_URL) process.env.AV_REDIS_URL = process.env.AV_TEST_REDIS_URL;
    }
    if (offlineRedis) {
      // Fail only our own Redis connection, never stop the shared test service.
      unavailable = createTcpServer((socket) => {
        redisConnections++;
        socket.destroy();
      });
      await new Promise((resolve) => unavailable.listen(0, "127.0.0.1", resolve));
      process.env.AV_REDIS_URL = `redis://127.0.0.1:${unavailable.address().port}`;
    }
    const { createServer } = await import("../apps/api/dist/server.js");
    // No model runs in this test. Keep Mastra in memory to avoid libSQL's
    // delayed file release on Windows while exercising real auth and metadata.
    const { LibSQLStore } = await import("@mastra/libsql");
    const { Memory } = await import("@mastra/memory");
    storage = new LibSQLStore({ id: schema, url: ":memory:" });
    await storage.init();
    const memory = new Memory({ storage, vector: false });
    server = await createServer({ taskStateRuntime: { storage, memory, close: () => storage.close() } });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    // Advance only our isolated fixture's lease, without waiting on wall-clock timing.
    const expire = async (id) => {
      if (pg) {
        const { rowCount } = await pg.query(`UPDATE ${schema}.av_poster_jobs SET lease_until=0 WHERE id=$1`, [
          id
        ]);
        assert.equal(rowCount, 1);
      } else {
        const db = new DatabaseSync(join(root, "metadata", "posters.sqlite"));
        try {
          assert.equal(db.prepare("UPDATE av_poster_jobs SET lease_until=0 WHERE id=?").run(id).changes, 1);
        } finally {
          db.close();
        }
      }
    };
    await run(baseUrl, expire);
    if (offlineRedis) assert.ok(redisConnections > 0);
    if (pg) {
      const { rows } = await pg.query(`SELECT COUNT(*) AS n FROM ${schema}.users`);
      assert.equal(Number(rows[0].n), 2);
    }
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (unavailable) await new Promise((resolve) => unavailable.close(resolve));
    await storage?.close();
    if (created) await pg.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await pg?.end();
    for (const key of Object.keys(process.env)) if (!Object.hasOwn(original, key)) delete process.env[key];
    Object.assign(process.env, original);
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
}

async function verify(baseUrl, expire) {
  const route = "/api/v1/marketing/jobs";
  const owner = createAuthenticatedTestClient({ baseUrl });
  const stranger = createAuthenticatedTestClient({ baseUrl });
  const post = (value, token) => ({
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: JSON.stringify(value)
  });
  const internal = (action, body, token = process.env.AV_WORKER_TOKEN) =>
    fetch(baseUrl + "/internal/marketing/" + action, post(body, token));
  const data = async (suffix, payload) =>
    (await owner.fetchJson(route + suffix, payload ? post(payload) : {})).body.data;
  const create = (key) => data("", { idempotencyKey: key, draft });
  const runWorker = async (fault = "") => {
    const { stdout } = await promisify(execFile)(python, [workerPath], {
      timeout: 15000,
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("AV_"))),
        AV_WORKER_TOKEN: process.env.AV_WORKER_TOKEN,
        AV_API_URL: baseUrl,
        AV_WORKER_ONCE: "1",
        AV_WORKER_FAULT: fault,
        AV_WORKER_ID: "real-python",
        AV_WORKER_RENDER_DELAY_MS: "0"
      }
    });
    return stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line).event);
  };
  const workerId = "lease-test";
  assert.equal((await internal("claim", { workerId }, randomUUID())).status, 401);
  assert.equal((await owner.fetch(route)).status, 401);
  await owner.registerAndLogin();
  await stranger.registerAndLogin();

  const [a, b] = await Promise.all([create("same"), create("same")]);
  assert.equal(a.jobId, b.jobId);
  const path = "/" + a.jobId;
  assert.equal((await stranger.fetch(route + path)).status, 404);
  assert.equal((await stranger.fetch(route + path + "/cancel", post({}))).status, 404);
  assert.equal(
    (await owner.fetch(route, post({ idempotencyKey: "same", draft: { ...draft, style: "warm" } }))).status,
    409
  );
  assert.deepEqual(await runWorker("fail"), ["claimed", "failed"]);
  assert.equal((await data(path)).status, "failed");
  assert.equal((await data(path + "/retry", {})).status, "queued");
  assert.deepEqual(await runWorker(), ["claimed", "completed"]);
  const completed = await data(path);
  assert.equal(completed.status, "completed");
  assert.equal(completed.attempt, 2);
  assert.deepEqual(
    completed.history.map((x) => x.event),
    ["claimed", "failed", "retry", "claimed", "completed"]
  );
  assert.equal((await create("same")).artifactId, completed.artifactId);
  assert.equal((await data("")).jobs.length, 1);
  assert.equal((await stranger.fetch(completed.artifactUrl)).status, 404);
  const artifact = await owner.fetch(completed.artifactUrl, { expectOk: true });
  assert.equal(artifact.headers.get("content-type"), "image/jpeg");
  const image = Buffer.from(await artifact.arrayBuffer());
  assert.ok(image.length > 10000 && image.length < 2097152);
  assert.equal(image.readUInt16BE(0), 0xffd8);
  assert.equal(image.readUInt16BE(image.length - 2), 0xffd9);
  assert.equal((await owner.fetch(route + path + "/review", post({ artifactId: "obsolete" }))).status, 409);
  assert.equal((await data(path + "/review", { artifactId: completed.artifactId })).reviewed, true);

  const pending = await create("cancel");
  const claim = async () => (await (await internal("claim", { workerId })).json()).job;
  const job = await claim();
  assert.equal(job.jobId, pending.jobId);
  const ticket = { jobId: job.jobId, leaseToken: job.leaseToken, workerId };
  assert.equal((await internal("heartbeat", { ...ticket, workerId: "other" })).status, 409);
  assert.equal((await internal("heartbeat", ticket)).status, 200);
  assert.equal(await claim(), null);
  assert.equal((await data("/" + job.jobId + "/cancel", {})).status, "canceled");
  assert.equal((await internal("heartbeat", ticket)).status, 409);
  assert.equal(
    (await internal("complete", { ...ticket, imageBase64: image.toString("base64") })).status,
    409
  );
  assert.equal((await owner.fetch(route + "/" + job.jobId + "/artifact")).status, 404);

  const crash = await create("crash");
  await assert.rejects(runWorker("crash"), (error) => error.code === 86);
  assert.equal((await data("/" + crash.jobId)).status, "running");
  await expire(crash.jobId);
  const reclaimed = await claim();
  assert.equal(reclaimed.attempt, 2);
  await expire(crash.jobId);
  assert.deepEqual(await runWorker(), ["claimed", "completed"]);
  assert.equal(
    (
      await internal("complete", {
        workerId,
        jobId: crash.jobId,
        leaseToken: reclaimed.leaseToken,
        imageBase64: image.toString("base64")
      })
    ).status,
    409
  );
  const recovered = await data("/" + crash.jobId);
  assert.equal(recovered.attempt, 3);
  assert.equal(recovered.status, "completed");
  assert.deepEqual(Buffer.from(await (await owner.fetch(recovered.artifactUrl)).arrayBuffer()), image);
}

test("real Python poster worker and authenticated API on temporary SQLite", { skip }, () =>
  fixture(false, verify)
);
test(
  "real Python poster worker on isolated PostgreSQL schema",
  {
    skip: skip || (!process.env.AV_TEST_POSTGRES_URL && "set AV_TEST_POSTGRES_URL for PostgreSQL")
  },
  () => fixture(true, verify)
);
test("database polling and lease recovery continue when Redis disconnects", { skip }, () =>
  fixture(Boolean(process.env.AV_TEST_POSTGRES_URL), verify, true)
);
