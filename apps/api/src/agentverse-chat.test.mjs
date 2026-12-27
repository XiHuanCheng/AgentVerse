import { once } from "node:events";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer as httpServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMetadataStore } from "@datafoundry/metadata";
import { expect, it, vi } from "vitest";
import { createAuthenticatedTestClient } from "../../../scripts/lib/authenticated-test-client.mjs";
import { createServer } from "./server.js";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

it("keeps home chat, its history and its model isolated from DataLab across runs, failures and branches", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentverse-chat-"));
  const modelCalls = [];
  const auxiliaryCalls = [];
  const instructions = (call) => call.messages
    .filter(({ role }) => role === "system" || role === "developer")
    .map(({ content }) => content).join("\n");
  const model = httpServer(async (request, response) => {
    let raw = "";
    for await (const part of request) raw += part;
    const body = JSON.parse(raw);
    const base = { id: "chatcmpl-1", model: body.model, created: 1 };
    if (!body.stream) {
      auxiliaryCalls.push(body);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ ...base, object: "chat.completion",
        choices: [{ index: 0, message: { role: "assistant", content: "对话标题" }, finish_reason: "stop" }] }));
      return;
    }
    modelCalls.push(body);
    response.writeHead(200, { "content-type": "text/event-stream" });
    for (const delta of [{ role: "assistant" }, { content: "通用会话答复" }, {}]) {
      const chunk = { ...base, object: "chat.completion.chunk",
        choices: [{ index: 0, delta, finish_reason: Object.keys(delta).length ? null : "stop" }] };
      response.write("data: " + JSON.stringify(chunk) + "\n\n");
    }
    response.end("data: [DONE]\n\n");
  });
  const env = {
    AUTH_SESSION_SECRET: "agentverse-chat-test-session-secret-32",
    AUTH_PUBLIC_BASE_URL: "http://127.0.0.1:3000", AUTH_EMAIL_DELIVERY: "test", AUTH_REGISTRATION_MODE: "open",
    WORKBUDDY_MODEL_CONFIG: "",
    LLM_BASE_URL: await listen(model), LLM_PROVIDER: "openai-compatible", LLM_API_KEY: "local-test", LLM_MODEL: "deepseek-flash",
    STORAGE_ROOT_DIR: root, WORKSPACE_ROOT: join(root, "workspaces"),
    FILE_ASSET_STORAGE_ROOT: join(root, "files"), SECRET_MASTER_KEY: "agentverse-chat-test-secret"
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const metadataStore = await createMetadataStore({ database_path: join(root, "test.sqlite"), secret_master_key: env.SECRET_MASTER_KEY });
  let server;
  try {
    // A home conversation must never open DataLab's shared Mastra task memory.
    const taskStateRuntime = { get memory() { throw new Error("DataLab memory accessed"); } };
    server = await createServer({ metadataStore, taskStateRuntime });
    const client = createAuthenticatedTestClient({ baseUrl: await listen(server) });
    const { userId, workspaceId } = await client.registerAndLogin({ displayName: "Home test" });
    const sessions = "/api/v1/sessions";
    const request = async (path, body, method = body ? "POST" : "GET") => {
      const result = await client.fetch(sessions + path, {
        method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
      });
      const text = await result.text();
      expect(result.ok, text).toBe(true);
      return JSON.parse(text).data;
    };
    const run = async (threadId, runId, content, run_config) => {
      const response = await client.fetch("/api/copilotkit", {
        method: "POST", headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
        body: JSON.stringify({
          method: "agent/run", params: { agentId: "dataFoundry" },
          body: { threadId, runId, messages: [{ id: runId + "-user", role: "user", content }],
            state: {}, tools: [], context: [], forwardedProps: { run_config } }
        })
      });
      return (await response.text()).split("\n").filter((line) => line.startsWith("data: ")).map((line) => JSON.parse(line.slice(6)));
    };
    const recall = vi.spyOn(metadataStore.longTermMemories, "listRelevant");
    const store = vi.spyOn(metadataStore.longTermMemories, "upsert");
    const thread = "av-general-main";
    const png = { type: "binary", mimeType: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" };
    const question = { type: "text", text: "请分析订单趋势，代号白云" };
    const first = await run(thread, "turn1", [question, png], {
      reasoningEffort: "max",
      sessionKind: "general", activeLlmProfileId: "server-default", protocol: { id: "data-analysis", version: "1" },
      enabledDatasourceIds: ["unavailable"], enabledSkillIds: ["unavailable"], enabledMcpServerIds: ["unavailable"],
      fileIds: ["unavailable"], enabledKnowledgeIds: ["unavailable"]
    });
    expect(first.filter((e) => e.type === "RUN_ERROR")).toEqual([]);
    const messageId = first.find((e) => e.type === "TEXT_MESSAGE_CONTENT").messageId;
    const conversation = await request("/" + thread + "/conversation");
    expect(JSON.stringify(conversation)).not.toContain(png.data);
    // CopilotKit's transient RUN_STARTED echoes the caller's own input.
    expect(JSON.stringify(first.filter((e) => e.type !== "RUN_STARTED"))).not.toContain(png.data);
    expect(conversation.messages[0].contentText).toBe(question.text);
    expect(modelCalls[0]).toMatchObject({ model: "deepseek-flash", thinking: { type: "enabled" }, reasoning_effort: "max" });
    expect(instructions(modelCalls[0])).toContain("One image is attached");
    expect(instructions(modelCalls[0])).not.toContain(png.data);
    expect(modelCalls[0].messages.at(-1).content).toEqual([
      question, { type: "image_url", image_url: { url: "data:image/png;base64," + png.data } }
    ]);
    expect(conversation.sessionKind).toBe("general");
    expect(conversation.messages.at(-1)).toMatchObject({ messageId, contentText: "通用会话答复" });
    expect(conversation.checkpoints[0].status).toBe("completed");
    expect(await request("/" + thread + "/message-feedback", { messageId, vote: "like" })).toMatchObject({ messageId, vote: "like" });
    await run(thread, "turn2", "代号是什么？", { reasoningEffort: "off" });
    expect(modelCalls).toHaveLength(2);
    expect(modelCalls[1].thinking).toEqual({ type: "disabled" });
    expect(modelCalls[1]).not.toHaveProperty("reasoning_effort");
    expect(JSON.stringify(modelCalls[1])).not.toContain(png.data);
    expect(JSON.stringify(modelCalls[1].messages)).toContain("白云");
    expect(instructions(modelCalls[1])).toContain("No image is attached");
    expect(instructions(modelCalls[1])).not.toContain("One image is attached");
    for (const call of modelCalls) {
      const prompt = instructions(call);
      expect(prompt).toContain("AgentVerse");
      expect(prompt).toContain("You can see and analyze images");
      expect(prompt).toContain("Only this turn's image is available");
      expect(prompt).toContain("cannot generate or edit image files");
      expect(prompt).toContain("cannot open local paths");
      expect(call.tools ?? []).toEqual([]);
    }
    expect(recall).toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();
    expect((await metadataStore.sessionIntents.resolveForSession({ user_id: userId, session_id: thread })).protocol_id).toBe("general-task");
    const existing = { user_id: userId, run_id: "turn2" };
    const completed = await metadataStore.runs.get(existing);
    const history = await metadataStore.runEvents.listByRun(existing);
    const rejected = await run(thread, "turn2", "new input", { activeLlmProfileId: "missing" });
    expect(rejected.some(event => event.type === "RUN_ERROR")).toBe(true);
    expect(await metadataStore.runs.get(existing)).toEqual(completed);
    expect(await metadataStore.runEvents.listByRun(existing)).toEqual(history);
    const failed = await run("failed", "bad-model", "首次发送", { sessionKind: "general", activeLlmProfileId: "missing" });
    expect(failed.some((e) => e.type === "RUN_ERROR")).toBe(true);
    expect(await request("/failed/conversation")).toMatchObject({ sessionKind: "general", messages: [{ contentText: "首次发送" }] });
    const retry = await run("failed", "retry", "再次发送", {
      sessionKind: "datalab", enabledDatasourceIds: ["missing"], reasoningEffort: "high"
    });
    expect(retry.filter((e) => e.type === "RUN_ERROR")).toEqual([]);
    expect(modelCalls.at(-1).tools ?? []).toEqual([]);
    expect(modelCalls.at(-1)).toMatchObject({ thinking: { type: "enabled" }, reasoning_effort: "high" });
    expect(JSON.stringify(modelCalls.at(-1).messages)).not.toContain("白云");
    expect((await request("/failed/conversation")).sessionKind).toBe("general");
    expect((await client.fetch(sessions + "?kind=unknown")).status).toBe(400);
    expect((await client.fetch(sessions + "/" + thread + "/shop-review-demo")).status).toBe(409);
    expect(await request("/av-general-rename", { title: "先重命名" }, "PATCH")).toMatchObject({ sessionKind: "general" });
    expect(await request("/old", { title: "DataLab" }, "PATCH")).toMatchObject({ sessionKind: "datalab" });
    const fork = await request("/" + thread + "/branches", { runId: "turn2" });
    expect(fork.session.sessionKind).toBe("general");
    expect((await request("")).sessions.map((s) => s.id)).toEqual(["old"]);
    let cursor = "";
    const ids = [];
    do {
      const page = await request("?kind=general&limit=2&cursor=" + encodeURIComponent(cursor));
      ids.push(...page.sessions.map((s) => s.id));
      cursor = page.nextCursor;
    } while (cursor && ids.length < 5);
    expect(ids.sort()).toEqual([thread, "av-general-rename", "failed", fork.session.id].sort());

    for (const modelName of ["deepseek-ai/DeepSeek-V4.1-Flash", "other-model"]) {
      const scope = { user_id: userId, workspace_id: workspaceId };
      await metadataStore.configResources.upsert({
        ...scope, id: modelName, kind: "model-profile", name: modelName, status: "connected",
        payload: {
          provider: "openai-compatible", baseUrl: env.LLM_BASE_URL, modelName,
          ...(modelName === "other-model" ? {} : { fallbackProfileId: "other-model" })
        },
        secret_ref: await metadataStore.secrets.put({
          ...scope, owner_kind: "model-profile", owner_id: modelName, value: { apiKey: "local-only" }
        })
      });
    }
    const flash = { activeLlmProfileId: "deepseek-ai/DeepSeek-V4.1-Flash", reasoningEffort: "high" };
    const custom = { activeLlmProfileId: "other-model", reasoningEffort: "max" };
    const ask = async (id, parts, config) => run(thread, id, [question, ...parts], config);
    // Capability questions are usually text-only and may omit the thinking setting.
    const textOnly = await run(thread, "vision", "能看图吗？能生图吗？", { activeLlmProfileId: flash.activeLlmProfileId });
    expect(textOnly.filter((e) => e.type === "RUN_ERROR")).toEqual([]);
    expect(instructions(modelCalls.at(-1))).toContain("You can see and analyze images");
    expect(instructions(modelCalls.at(-1))).toContain("No image is attached");
    expect(instructions(modelCalls.at(-1))).toContain("cannot generate or edit image files");
    expect((await ask("flash", [png], flash)).filter((e) => e.type === "RUN_ERROR")).toEqual([]);
    expect(modelCalls.at(-1)).toMatchObject({
      model: flash.activeLlmProfileId, thinking: { type: "enabled" }, reasoning_effort: "high"
    });
    expect(JSON.stringify(modelCalls.at(-1).messages.at(-1))).toContain(png.data);
    expect(instructions(modelCalls.at(-1))).toContain("One image is attached");
    expect((await ask("other", [], custom)).filter((e) => e.type === "RUN_ERROR")).toEqual([]);
    expect(modelCalls.at(-1).model).toBe("other-model");
    expect(instructions(modelCalls.at(-1))).toContain("Image input is unavailable");
    expect(instructions(modelCalls.at(-1))).not.toContain("You can see and analyze images");
    expect(modelCalls.at(-1)).not.toHaveProperty("thinking");
    expect(modelCalls.at(-1)).not.toHaveProperty("reasoning_effort");
    expect(JSON.stringify(modelCalls.at(-1))).not.toContain(png.data);
    for (const [id, images, settings, error] of [
      ["unsupported", [png], custom, "CHAT_IMAGE_MODEL_UNSUPPORTED"],
      ["bad-type", [{ ...png, mimeType: "image/jpeg" }], flash, "CHAT_IMAGE_INVALID_FORMAT"],
      ["too-many", [png, png], flash, "CHAT_IMAGE_ONLY_ONE"],
      ["remote", [{ type: "binary", mimeType: "image/png", url: "https://example.test/a.png" }], flash, "CHAT_IMAGE_LOCAL_DATA_REQUIRED"],
      ["too-large", [{ ...png, data: Buffer.alloc(1024 * 1024 + 1).toString("base64") }], flash, "CHAT_IMAGE_TOO_LARGE"]
    ]) {
      const events = await ask(id, images, settings);
      expect(events.find((e) => e.type === "RUN_ERROR")?.message).toContain(error);
    }
    // An unavailable tier must never issue a request to a repurposed profile or a paid fallback.
    for (const [id, profile, options] of [
      ["changed-profile", custom, { standardMode: true }],
      ["paid-fallback", flash, { modelRoute: "standard" }],
      ["advanced-profile", custom, { modelRoute: "advanced" }],
      ["qwen-profile", custom, { modelRoute: "standard-qwen" }],
      ["wrong-default-host", { activeLlmProfileId: "server-default" }, { modelRoute: "fast" }]
    ]) {
      const events = await run(thread, id, "test", { activeLlmProfileId: profile.activeLlmProfileId, ...options });
      expect(events.some((event) => event.type === "RUN_ERROR")).toBe(true);
    }
    expect(modelCalls).toHaveLength(6);
    expect(JSON.stringify(auxiliaryCalls)).not.toContain(png.data);
    expect(auxiliaryCalls.every((body) => body.reasoning_effort === undefined)).toBe(true);
    for (const file of readdirSync(root).filter((name) => name.startsWith("test.sqlite"))) {
      expect(readFileSync(join(root, file)).includes(png.data)).toBe(false);
    }

    // Cover the gap between claiming a run and registering its cancel handle.
    const claim = { user_id: userId, run_id: "active-fork" };
    await metadataStore.runs.create({ user_id: userId, id: claim.run_id, session_id: fork.session.id, user_input: "继续" });
    for (const status of ["queued", "running", "suspended"]) {
      await metadataStore.runs.updateStatus({ ...claim, status });
      for (const target of [fork.session.id, thread]) {
        const response = await client.fetch(sessions + "/" + target, { method: "DELETE" });
        expect(response.status).toBe(409);
        expect((await response.json()).error.code).toBe("CONFLICT");
      }
      expect((await metadataStore.runs.get(claim)).status).toBe(status);
    }
    expect((await request("/old", undefined, "DELETE")).deleted).toBe(true);
    await metadataStore.runs.updateStatus({ ...claim, status: "running" });
    await metadataStore.runs.updateStatus({ ...claim, status: "completed" });
    const deleted = await request("/" + thread, undefined, "DELETE");
    expect(deleted.deletedSessionIds.sort()).toEqual([thread, fork.session.id].sort());

    // A cross-border thread must never accept a regular CopilotKit run, even when an
    // invalid model would normally create an early failure message in session history.
    for (const workspace of [workspaceId, "other-workspace"]) {
      const id = "ops-" + workspace;
      const scope = { user_id: userId, session_id: id };
      const before = await metadataStore.sessions.create({ id, user_id: userId });
      await metadataStore.configResources.upsert({
        kind: "platform-ops-demo", name: "运营报告", id, workspace_id: workspace, user_id: userId
      });
      const events = await run(id, id, "发到错误会话", { activeLlmProfileId: "not-configured" });
      expect(events.find(e => e.type === "RUN_ERROR")?.message).toContain("跨境平台运营");
      expect(await metadataStore.runs.find({ user_id: userId, run_id: id })).toBeUndefined();
      expect(await metadataStore.conversationMessages.listRecent({ ...scope, limit: 1 })).toEqual([]);
      expect(await metadataStore.sessions.get(scope)).toEqual(before);
    }

    // Verify home business memory REST management, Chinese 2-gram + pinned profile recall,
    // automatic cross-border memory extraction, and opt-in knowledge base tool exposure.
    const badMemory = await client.fetch("/api/v1/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "business_rule", contentText: "我的 api_key 是 sk-123456" })
    });
    expect(badMemory.status).toBe(400);

    const createdRuleRes = await client.fetch("/api/v1/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "business_rule",
        contentText: "五点描述严禁虚构环保认证，日语回复统一使用敬语。"
      })
    });
    expect(createdRuleRes.status).toBe(201);
    const createdRule = (await createdRuleRes.json()).data.memory;
    expect(createdRule).toMatchObject({ kind: "business_rule", source: "manual", confidence: 1 });

    await metadataStore.longTermMemories.upsert({
      id: "ltm:product-restock",
      user_id: userId,
      scope: "user",
      kind: "product_fact",
      content_text: "主力硅藻泥地垫海外仓补货周期为25天，关注退款率。",
      confidence: 0.85,
      source: "test"
    });

    await metadataStore.configResources.upsert({
      user_id: userId,
      workspace_id: workspaceId,
      id: "kb-shop-sop",
      kind: "knowledge-base",
      name: "店铺售后SOP知识库",
      status: "ready",
      default_enabled: true,
      payload: { description: "退换货与尺码规范" }
    });

    const bizEvents = await run("av-general-biz", "biz-turn1", "我们主营亚马逊日本站家居类目，看看上个月退款率和海外仓补货建议", {
      sessionKind: "general",
      activeLlmProfileId: "server-default",
      enabledKnowledgeIds: ["kb-shop-sop"]
    });
    expect(bizEvents.filter(e => e.type === "RUN_ERROR")).toEqual([]);
    expect(bizEvents.some(e => e.type === "CUSTOM" && e.name === "memory.long-term.extracted")).toBe(true);
    const bizCall = modelCalls.at(-1);
    const bizSerialized = JSON.stringify(bizCall.messages);
    // Pinned manual business_rule is recalled even without lexical overlap; Chinese 2-grams recall product_fact.
    expect(bizSerialized).toContain("严禁虚构环保认证");
    expect(bizSerialized).toContain("硅藻泥地垫海外仓补货周期为25天");
    expect((bizCall.tools ?? []).map(t => t.function?.name)).toEqual(["retrieve_knowledge"]);
    expect(instructions(bizCall)).toContain("kb-shop-sop");

    // Image turn on home chat suppresses tools so provider vision transport remains valid.
    const imgWithKb = await run("av-general-biz", "biz-turn2", [question, png], {
      sessionKind: "general",
      activeLlmProfileId: "server-default",
      enabledKnowledgeIds: ["kb-shop-sop"]
    });
    expect(imgWithKb.filter(e => e.type === "RUN_ERROR")).toEqual([]);
    expect(modelCalls.at(-1).tools ?? []).toEqual([]);

    const listedMemories = await (await client.fetch("/api/v1/memories")).json();
    expect(listedMemories.data.memories.some(m => m.id === createdRule.id)).toBe(true);
    expect(listedMemories.data.memories.some(m => m.kind === "shop_profile" && m.contentText.includes("亚马逊日本站"))).toBe(true);

    const delMemory = await client.fetch("/api/v1/memories/" + encodeURIComponent(createdRule.id), { method: "DELETE" });
    expect(delMemory.status).toBe(200);
    const afterDelete = await (await client.fetch("/api/v1/memories")).json();
    expect(afterDelete.data.memories.some(m => m.id === createdRule.id)).toBe(false);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await Promise.all([server, model].filter(Boolean).map((s) => new Promise((resolve) => s.close(resolve))));
    if (!server) await metadataStore.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  }
}, 45_000);
