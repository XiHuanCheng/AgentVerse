import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer as httpServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runtimeTestStore } from "../../../scripts/lib/runtime-test-store.mjs";
import { expect, it, vi } from "vitest";
import { createAuthenticatedTestClient } from "../../../scripts/lib/authenticated-test-client.mjs";
import { createServer } from "./server.js";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

const testUrl = process.env.AV_TEST_POSTGRES_URL;
const backends = testUrl ? ["sqlite", "postgres"] : ["sqlite"];

it.each(backends)("%s keeps a live run on API B startup, then cancels it from B while API A is waiting for a token", async backend => {
  const root = mkdtempSync(join(tmpdir(), "agentverse-multi-api-"));
  const secretMasterKey = "runtime-test-master";
  const stores = runtimeTestStore({
    databasePath: join(root, "shared.sqlite"), secretMasterKey,
    postgresUrl: backend === "postgres" ? testUrl : undefined
  });
  const modelStarted = Promise.withResolvers();
  const release = Promise.withResolvers();
  const model = httpServer(async (request, response) => {
    let raw = "";
    for await (const part of request) raw += part;
    const body = JSON.parse(raw);
    const base = { id: "chatcmpl-1", model: body.model, created: 1 };
    if (!body.stream) {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ ...base, object: "chat.completion",
        choices: [{ index: 0, message: { role: "assistant", content: "Session" }, finish_reason: "stop" }] }));
      return;
    }
    modelStarted.resolve();
    await release.promise;
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.end("data: [DONE]\n\n");
  });
  const servers = [model];
  try {
    for (const [key, value] of Object.entries({
      AUTH_SESSION_SECRET: "agentverse-multi-test-session-secret-32",
      AUTH_PUBLIC_BASE_URL: "http://127.0.0.1:3000", AUTH_EMAIL_DELIVERY: "test", AUTH_REGISTRATION_MODE: "open",
      WORKBUDDY_MODEL_CONFIG: "", LLM_PROVIDER: "openai-compatible",
      LLM_BASE_URL: await listen(model), LLM_API_KEY: "local-test", LLM_MODEL: "deepseek-flash",
      STORAGE_ROOT_DIR: root, WORKSPACE_ROOT: join(root, "workspaces"), FILE_ASSET_STORAGE_ROOT: join(root, "files"),
      SECRET_MASTER_KEY: secretMasterKey
    })) vi.stubEnv(key, value);
    const api = async (metadataStore) => {
      // General conversations do not require the Mastra DataLab store.
      const server = await createServer({ metadataStore, taskStateRuntime: {} }).catch(async error => {
        await metadataStore.close();
        throw error;
      });
      servers.push(server);
      return createAuthenticatedTestClient({ baseUrl: await listen(server) });
    };
    const owner = await stores.open();
    const a = await api(owner);
    const identity = await a.registerAndLogin({ displayName: "Run owner" });
    const scope = { user_id: identity.userId, run_id: "shared-run" };
    const response = a.fetch("/api/copilotkit", {
      method: "POST", headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "agent/run", params: { agentId: "dataFoundry" },
        body: {
          threadId: "shared-thread", runId: scope.run_id,
          messages: [{ id: "turn-user", role: "user", content: "Tell me a story" }],
          state: {}, tools: [], context: [],
          forwardedProps: { run_config: { sessionKind: "general", activeLlmProfileId: "server-default" } }
        }
      })
    }).then(result => result.text());
    await Promise.race([
      modelStarted.promise,
      response.then(text => { throw new Error("Unexpected early completion: " + text.slice(-1000)); })
    ]);
    const b = await api(await stores.open());
    b.cookies.replace(a.cookies.snapshot());
    expect((await owner.runs.get(scope)).status).toBe("running");
    const cancel = await b.fetch("/api/v1/runs/shared-run/cancel", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "user" })
    });
    expect(cancel.status).toBe(200);
    expect(await owner.runs.get(scope)).toMatchObject({ status: "canceled", version: 1 });
    // The owner's heartbeat must close the stream without a model response or Redis.
    const text = await response;
    expect(text).toContain('"value":"canceled"');
    expect((await owner.runEvents.listByRun(scope)).filter(row => row.event_type === "RUN_FINISHED")).toHaveLength(1);
  } finally {
    release.resolve();
    await Promise.all(servers.map(server => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    })));
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true, maxRetries: 4 });
    await stores.cleanup();
  }
}, 30_000);
