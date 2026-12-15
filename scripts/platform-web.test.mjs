// Run after build + build:web with AV_TEST_WEB=1. No external model or account.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer as http } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { createAuthenticatedTestClient } from "./lib/authenticated-test-client.mjs";
import { runtimeTestStore } from "./lib/runtime-test-store.mjs";

async function listen(server, port = 0) {
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}
async function stop(server) {
  if (!server?.listening) return;
  const stopped = once(server, "close");
  server.close();
  server.closeAllConnections();
  await stopped;
}

test(
  "production Web proxy delivers incremental SSE, exports trace and preserves files across API restart",
  { skip: process.env.AV_TEST_WEB !== "1", timeout: 90000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), "agentverse-web-"));
    const secretMasterKey = randomUUID();
    const stores = runtimeTestStore({
      databasePath: join(root, "metadata.sqlite"),
      secretMasterKey,
      postgresUrl: process.env.AV_TEST_POSTGRES_URL
    });
    const exports = [];
    const gate = Promise.withResolvers();
    const upstream = http(async (request, response) => {
      const parts = [];
      for await (const chunk of request) parts.push(chunk);
      const payload = Buffer.concat(parts);
      if (request.url === "/v1/traces") {
        exports.push(payload.toString());
        response.writeHead(200, { "content-type": "application/json" });
        response.end("{}");
      } else if (JSON.parse(payload.toString()).stream) {
        await gate.promise;
        response.writeHead(200, { "content-type": "text/event-stream" });
        response.end("data: [DONE]\n\n");
      } else {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            id: "title",
            model: "local",
            object: "chat.completion",
            created: 1,
            choices: [{ index: 0, message: { role: "assistant", content: "Example" }, finish_reason: "stop" }]
          })
        );
      }
    });
    const model = "http://127.0.0.1:" + (await listen(upstream));
    const probe = http();
    const webPort = await listen(probe);
    await stop(probe);
    const baseUrl = "http://127.0.0.1:" + webPort;
    Object.assign(process.env, {
      AUTH_SESSION_SECRET: randomUUID(),
      AUTH_EMAIL_DELIVERY: "test",
      AUTH_PUBLIC_BASE_URL: baseUrl,
      AUTH_REGISTRATION_MODE: "open",
      SECRET_MASTER_KEY: secretMasterKey,
      WORKBUDDY_MODEL_CONFIG: "",
      LLM_PROVIDER: "openai-compatible",
      LLM_MODEL: "deepseek-flash",
      LLM_API_KEY: "local",
      LLM_BASE_URL: model,
      STORAGE_ROOT_DIR: root,
      WORKSPACE_ROOT: join(root, "workspaces"),
      FILE_ASSET_STORAGE_ROOT: join(root, "files"),
      AV_POSTGRES_URL: "",
      AV_WORKER_TOKEN: ""
    });
    let api, web, provider;
    try {
      const { startTracing } = await import("../apps/api/dist/telemetry.js");
      provider = await startTracing(model + "/v1/traces");
      const { createServer } = await import("../apps/api/dist/server.js");
      const start = async (port) => {
        api = await createServer({ metadataStore: await stores.open(), taskStateRuntime: {} });
        return listen(api, port);
      };
      const apiPort = await start();
      const target = "http://127.0.0.1:" + apiPort;
      for (const path of ["/healthz", "/ready"]) assert.equal((await fetch(target + path)).status, 200);
      web = spawn(
        process.execPath,
        [resolve("node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(webPort)],
        {
          cwd: resolve("apps/web"),
          windowsHide: true,
          stdio: "inherit",
          env: { ...process.env, API_PROXY_TARGET: target, NEXT_TELEMETRY_DISABLED: "1" }
        }
      );
      for (let i = 0; i < 120; i++) {
        if (web.exitCode !== null) throw new Error("Next failed to start");
        if ((await fetch(baseUrl + "/login").catch(() => null))?.ok) break;
        await delay(200);
      }
      const client = createAuthenticatedTestClient({ baseUrl });
      const identity = await client.registerAndLogin();
      const form = new FormData();
      form.set("files", new Blob(["file before restart"], { type: "text/plain" }), "test.txt");
      const uploaded = await client.fetchJson("/api/v1/files", {
        method: "POST",
        body: form,
        headers: { "X-Session-Id": "thread" }
      });
      const file = uploaded.body.data.files[0];
      const runId = randomUUID();
      const json = (body) => ({
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(body)
      });
      const response = await client.fetch("/api/copilotkit", {
        ...json({
          method: "agent/run",
          params: { agentId: "dataFoundry" },
          body: {
            threadId: "thread",
            runId,
            messages: [{ id: "q", role: "user", content: "private prompt" }],
            state: {},
            tools: [],
            context: [],
            forwardedProps: { run_config: { sessionKind: "general", activeLlmProfileId: "server-default" } }
          }
        }),
        signal: AbortSignal.timeout(20000)
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-accel-buffering"), "no");
      const reader = response.body.getReader();
      const first = await reader.read();
      assert.equal(first.done, false);
      assert.ok(first.value.length > 0);
      // The model cannot finish yet. A buffering proxy would time out above.
      assert.equal(
        (await client.fetch("/api/v1/runs/" + runId + "/cancel", json({ reason: "user" }))).status,
        200
      );
      gate.resolve();
      let text = Buffer.from(first.value).toString();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        text += Buffer.from(value).toString();
      }
      assert.match(text, /RUN_STARTED/);
      assert.match(text, /canceled/);
      await provider.forceFlush();
      assert.ok(exports.some((body) => body.includes(runId) && body.includes("agent.run")));
      assert.ok(exports.every((body) => !body.includes("private prompt")));
      await stop(api);
      await start(apiPort);
      const me = await client.fetchJson("/api/v1/me");
      assert.equal(me.body.data.user.id, identity.userId);
      const history = await client.fetchJson("/api/v1/sessions?kind=general");
      assert.ok(
        history.body.data.sessions.some((item) => item.id === "thread" || item.sessionId === "thread")
      );
      assert.equal(
        await (await client.fetch("/api/v1/files/" + file.id + "/download")).text(),
        "file before restart"
      );
    } finally {
      gate.resolve();
      if (web && web.exitCode === null) web.kill();
      await stop(api);
      await provider?.shutdown();
      await stop(upstream);
      await stores.cleanup();
      await rm(root, { force: true, recursive: true, maxRetries: 5 });
    }
  }
);
