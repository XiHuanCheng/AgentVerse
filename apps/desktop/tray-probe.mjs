// Started by verify-tray.ps1 only. No external model, desktop account or database.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createServer as createListener } from "node:net";
import { basename, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { createAuthenticatedTestClient } from "../../scripts/lib/authenticated-test-client.mjs";

const root = resolve(process.argv[2]);
assert.match(basename(root), /^run-[a-f0-9]{32}$/);
const exe = join(root, "agentverse-tray-qa.exe");
const data = join(root, "data");
const web = "http://127.0.0.1:49786";
const api = "http://127.0.0.1:49787";
const id = randomUUID();
const gate = Promise.withResolvers();
const started = Promise.withResolvers();
let blocked = true;
let desktop;
let services;
const provider = createServer(async (req, res) => {
  let raw = "";
  for await (const part of req) raw += part;
  const body = JSON.parse(raw);
  const common = { id: "chatcmpl-local", model: body.model, created: 1 };
  if (!body.stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ...common,
        object: "chat.completion",
        choices: [{ index: 0, message: { role: "assistant", content: "Tray test" }, finish_reason: "stop" }]
      })
    );
    return;
  }
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  function send(delta, finish_reason = null) {
    const chunk = {
      ...common,
      object: "chat.completion.chunk",
      choices: [{ index: 0, delta, finish_reason }]
    };
    res.write("data: " + JSON.stringify(chunk) + "\n\n");
  }
  const ask = !blocked && !body.messages.some((m) => m.role === "tool");
  if (blocked) {
    started.resolve();
    await gate.promise;
  }
  send({ role: "assistant" });
  if (ask) {
    send({
      tool_calls: [
        {
          index: 0,
          id: "call_ask_user",
          type: "function",
          function: {
            name: "ask_user",
            arguments: JSON.stringify({ question: "请选择要分析的数据源", options: [{ label: "tray-demo" }] })
          }
        }
      ]
    });
  } else send({ content: "Test completed." });
  send({}, ask ? "tool_calls" : "stop");
  res.end("data: [DONE]\n\n");
});

async function portsFree() {
  for (const port of [49786, 49787]) {
    const listener = createListener();
    listener.listen(port, "127.0.0.1");
    await once(listener, "listening");
    listener.close();
    await once(listener, "close");
  }
}
function launch() {
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !/^(AV_|LLM_|AUTH_|OTEL_|EMBEDDING_|WORKBUDDY_|WEBVIEW2_|DEEPSEEK_|NODE_OPTIONS|NODE_PATH)/i.test(key)
    )
  );
  return spawn(exe, [], {
    windowsHide: true,
    cwd: root,
    stdio: "inherit",
    env: {
      ...environment,
      DATAFOUNDRY_TRAY_TEST_DIR: data,
      WEBVIEW2_USER_DATA_FOLDER: join(root, "webview"),
      LLM_PROVIDER: "openai-compatible",
      LLM_BASE_URL: "http://127.0.0.1:" + provider.address().port,
      LLM_MODEL: "deepseek-flash",
      LLM_API_KEY: "local-only",
      NEXT_TELEMETRY_DISABLED: "1"
    }
  });
}
async function control(action) {
  const { stdout } = await promisify(execFile)(
    "pwsh.exe",
    [
      "-NoProfile",
      "-File",
      join(import.meta.dirname, "tray-controls.ps1"),
      "-DesktopId",
      String(desktop.pid),
      "-RunPath",
      root,
      "-Action",
      action
    ],
    { windowsHide: true, timeout: 30000 }
  );
  return action === "Quit" ? null : JSON.parse(stdout);
}
async function start() {
  await portsFree();
  desktop = launch();
  const deadline = Date.now() + 360000;
  while (Date.now() < deadline) {
    assert.equal(desktop.exitCode, null, "Desktop exited unexpectedly");
    const ok = async (url) => (await fetch(url, { signal: AbortSignal.timeout(4000) }).catch(() => null))?.ok;
    if ((await ok(api + "/ready")) && (await ok(web + "/api/v1/auth/status"))) {
      services = await control("Status");
      assert.equal(services.visible, true);
      assert.equal(services.children.length, 2);
      console.log("Desktop ready", desktop.pid, services);
      return;
    }
    await delay(500);
  }
  throw new Error("Desktop startup timed out. Inspect the test logs in " + data);
}
async function quit() {
  await control("Quit");
  if (desktop.exitCode === null && desktop.signalCode === null) {
    await once(desktop, "exit", { signal: AbortSignal.timeout(35000) });
  }
  assert.equal(desktop.exitCode, 0);
  for (const pid of services?.children ?? []) {
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
  }
  await portsFree();
  console.log("Native tray quit stopped both Node children and freed both listeners.");
}
function state(runId) {
  const db = new DatabaseSync(join(data, "storage/metadata/workbench.sqlite"), { readOnly: true });
  try {
    const run = db.prepare("SELECT id,session_id,status FROM runs WHERE id=?").get(runId);
    const events = db.prepare("SELECT payload_json FROM run_events WHERE run_id=? ORDER BY seq").all(runId);
    return { run, events: events.map((e) => JSON.parse(e.payload_json)) };
  } finally {
    db.close();
  }
}
const client = createAuthenticatedTestClient({
  baseUrl: web,
  fetchImpl: (url, options) => {
    options.headers.set("Connection", "close");
    return fetch(url, options);
  }
});
const input = (key) => ({
  runId: id + key,
  threadId: "thread-" + id + key,
  state: {},
  tools: [],
  context: [],
  messages: [
    {
      id: "user-message",
      role: "user",
      content: key === "hold" ? "Continue the test." : "需要询问用户之后再继续。"
    }
  ],
  forwardedProps: {
    run_config: {
      activeLlmProfileId: "server-default",
      ...(key === "hold"
        ? { sessionKind: "general" }
        : {
            activeDatasourceId: "tray-demo",
            enabledDatasourceIds: ["tray-demo"],
            enabledKnowledgeIds: [],
            enabledMcpServerIds: [],
            enabledSkillIds: []
          })
    }
  }
});
async function stream(body) {
  const response = await client.fetch("/api/copilotkit", {
    method: "POST",
    expectOk: true,
    signal: AbortSignal.timeout(120000),
    headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
    body: JSON.stringify({ method: "agent/run", params: { agentId: "dataFoundry" }, body })
  });
  const events = (await response.text())
    .split(/\r?\n/)
    .filter((s) => s.startsWith("data: "))
    .map((s) => JSON.parse(s.slice(6)));
  assert.deepEqual(
    events.filter((e) => e.type === "RUN_ERROR"),
    []
  );
  return events;
}

try {
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening");
  await start();
  const identity = await client.registerAndLogin();
  const hold = input("hold");
  const response = stream(hold);
  await Promise.race([
    started.promise,
    response.then(() => {
      throw new Error("Model was never called");
    })
  ]);
  const active = state(hold.runId).run;
  assert.equal(active.status, "running");
  assert.equal(active.session_id, hold.threadId);
  const check = async (action, visible) => {
    assert.deepEqual(await control(action), { ...services, visible });
    assert.deepEqual(state(hold.runId).run, active);
    console.log(action, visible ? "visible" : "hidden", "with the same active run and processes.");
  };
  await check("Close", false);
  const second = launch();
  assert.equal((await once(second, "exit", { signal: AbortSignal.timeout(15000) }))[0], 0);
  await check("Status", true);
  await check("Close", false);
  await check("Open", true);
  await check("Close", false);
  await check("MenuOpen", true);
  gate.resolve();
  await response;
  assert.equal(state(hold.runId).run.status, "completed");
  console.log(
    "Close, second launch and tray reopen preserved the window, both services and active run",
    hold.runId
  );

  blocked = false;
  const demo = join(data, id + ".sqlite");
  const db = new DatabaseSync(demo);
  db.exec("CREATE TABLE orders(id INTEGER); INSERT INTO orders VALUES (1)");
  db.close();
  await client.fetchJson("/api/v1/datasources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "tray-demo", name: "Tray demo", type: "sqlite", settings: { filePath: demo } })
  });
  const pending = input("ask");
  const events = await stream(pending);
  const raw = events.find((e) => e.name === "on_interrupt")?.value;
  assert.ok(raw, "Missing approval");
  const interrupt = typeof raw === "string" ? JSON.parse(raw) : raw;
  assert.equal(state(pending.runId).run.status, "suspended");
  await quit();
  await start();
  assert.equal((await client.verifyCurrentUser()).user.id, identity.userId);
  assert.equal(state(pending.runId).run.status, "suspended");
  const resume = {
    ...pending,
    runId: randomUUID(),
    messages: [
      ...pending.messages,
      {
        id: "ask",
        role: "assistant",
        content: interrupt.args.question,
        toolCalls: [
          {
            id: interrupt.toolCallId,
            type: "function",
            function: { name: interrupt.toolName, arguments: JSON.stringify(interrupt.args) }
          }
        ]
      }
    ],
    forwardedProps: {
      ...pending.forwardedProps,
      command: { resume: "tray-demo", interruptEvent: JSON.stringify(interrupt) }
    }
  };
  await stream(resume);
  const done = state(pending.runId);
  assert.equal(done.run.status, "completed");
  assert.equal(done.events.filter((e) => e.name === "interaction.resolved").length, 1);
  assert.equal(done.events.filter((e) => e.type === "RUN_FINISHED").length, 1);
  await stream(resume);
  assert.deepEqual(state(pending.runId), done);
  console.log("After native restart the pending interaction was resolved once", pending.runId);
  await quit();
} finally {
  gate.resolve();
  provider.close();
  provider.closeAllConnections();
  if (desktop?.exitCode === null && desktop.signalCode === null) {
    try {
      await quit();
    } catch (error) {
      console.error("Could not close the isolated desktop via the tray", error);
      desktop.unref();
    }
  }
}
