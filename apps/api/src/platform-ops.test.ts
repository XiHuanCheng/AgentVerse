import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { OpsCommand, OpsPlatform, OpsState } from "@datafoundry/contracts";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext, type ConfigApiResponse } from "./config-api.js";
import { RunCancelRegistry } from "./run-cancel-registry.js";
import { opsTasks } from "./platform-ops-data.js";

const state = (result: ConfigApiResponse) => (result.body as { data: { state: OpsState } }).data.state;

it("keeps scoped simulated actions idempotent across model calls, draft revisions, concurrent execution, refresh and deletion", async () => {
  const root = mkdtempSync(join(tmpdir(), "agentverse-ops-"));
  const options = { database_path: join(root, "metadata.sqlite"), secret_master_key: "demo-test-master-key" };
  let metadataStore = await createMetadataStore(options);
  const owner = await createVerifiedTestIdentity(metadataStore);
  const other = await createVerifiedTestIdentity(metadataStore);
  const wrongWorkspace = { ...owner, workspaceId: "another-workspace" };
  const runCancelRegistry = new RunCancelRegistry();
  const calls: string[] = [];
  let useTools = true;
  let text = '【复盘结论】需检查本周异常\n【建议行动】核查库存和投放\n脚本 "ลองดู"';
  let waitForWrite: (() => Promise<void>) | undefined;
  const provider = createServer(async (incoming, response) => {
    let raw = "";
    for await (const chunk of incoming) raw += String(chunk);
    const name: string | undefined = JSON.parse(raw).tools?.[0]?.function?.name;
    calls.push(name ?? "text");
    const id = "call-" + calls.length;
    if (name && name !== "query_platform_ops") await waitForWrite?.();
    const message = useTools && name ? {
      role: "assistant", content: null,
      tool_calls: [{ id, type: "function", function: { name, arguments: "{}" } }]
    } : { role: "assistant", content: text };
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: "ops-" + id, object: "chat.completion", created: 1, model: "ops-test",
      choices: [{ index: 0, finish_reason: name && useTools ? "tool_calls" : "stop", message }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }));
  });
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening");
  const address = provider.address();
  if (!address || typeof address === "string") throw new Error("Test server did not open.");
  const query = "/api/v1/platform-ops/query";
  const request = async (path: string, body?: object, actor = owner, method = body ? "POST" : "GET") => {
    const result = await handleConfigApiRequest(Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
      method, url: path, headers: body ? { "content-type": "application/json" } : {}
    }) as IncomingMessage, path, { ...actor, metadataStore, runCancelRegistry, serverModelEnv: {
      LLM_PROVIDER: "openai-compatible", LLM_BASE_URL: `http://127.0.0.1:${address.port}/v1`,
      LLM_API_KEY: "ops-test", LLM_MODEL: "ops-test"
    } } as unknown as ConfigApiContext);
    if (!result) throw new Error("No response: " + path);
    return result;
  };
  const start = (task: OpsPlatform): OpsCommand => ({
    action: "start", view: task, task, prompt: "分析近七天异常",
    filter: { days: 7, platform: task, shopId: opsTasks[task].shopId, productId: opsTasks[task].productId }
  });
  const sessions = "/api/v1/sessions";
  const opsPath = (id: string) => sessions + "/" + id + "/platform-ops-demo";
  const amazon = opsPath("amazon");
  try {
    expect(await request(query, { days: 31 })).toMatchObject({ status: 400 });
    expect(await request(query, { days: 7 })).toMatchObject({ status: 200, body: { data: { records: [] } } });
    expect(await request(amazon, start("amazon"))).toMatchObject({ status: 400, body: { error: { code: "PROVIDER_CONFIG_MISSING" } } });
    expect(await request(amazon, { ...start("amazon"), task: "temu" })).toMatchObject({ status: 400 });
    expect(await request(opsPath("av-general-test"), start("amazon"))).toMatchObject({ status: 409 });
    await metadataStore.configResources.upsert({ kind: "model-profile", id: "server-default",
      user_id: owner.userId, workspace_id: owner.workspaceId, name: "Ops test", default_enabled: true, status: "connected" });
    useTools = false;
    expect(await request(amazon, start("amazon"))).toMatchObject({ status: 502 });
    expect(state(await request(amazon))).toBeNull();
    useTools = true;

    const items = [
      ["amazon", "adjust_demo_amazon_ads", "54 日元/次，否定「ラグ 激安」"],
      ["tiktok", "replace_demo_tiktok_video", "吸水实测 · โชว์การซับน้ำ"],
      ["temu", "create_demo_temu_restock", "248 件调拨至德国仓"],
      ["shopify", "update_demo_shopify_checkout", "商品页提前说明配送费 £49"]
    ] as const;
    for (const [platform, toolName, change] of items) {
      const path = opsPath(platform);
      const created = await request(path, start(platform));
      expect(created.status).toBe(200);
      const v1 = state(created);
      expect(v1).toMatchObject({ task: platform, status: "draft", revision: 1, draft: { change: opsTasks[platform].change },
        turns: [{ tool: { name: "query_platform_ops" } }] });
      expect(state(await request(path, start(platform)))).toEqual(v1);
      const old = { reportId: v1.reportId, revision: 1 };
      expect(await request(path, { action: "execute", ...old })).toMatchObject({ status: 409 });
      expect(await request(path, { action: "replay", ...old })).toMatchObject({ status: 409 });
      expect(state(await request(path, { action: "confirm", ...old })).status).toBe("confirmed");
      expect(await request(path, { action: "execute", ...old, change: "改写已确认的变更" })).toMatchObject({ status: 400 });
      if (platform === "temu" || platform === "amazon") {
        expect(await request(path, { action: "save", ...old, draft: { ...v1.draft, change: "-300" } }))
          .toMatchObject({ status: 400 });
      }
      const saved = await request(path, { action: "save", ...old, draft: { ...v1.draft, change } });
      expect(state(saved)).toMatchObject({ revision: 2, status: "draft" });
      expect(state(saved).approvedAt).toBeUndefined();
      expect(await request(path, { action: "execute", ...old })).toMatchObject({ status: 409 });
      const version = { ...old, revision: 2 };
      const execute = { action: "execute", ...version };
      expect(await request(path, execute)).toMatchObject({ status: 409 });
      expect(state(await request(path, { ...version, action: "confirm" })).status).toBe("confirmed");
      if (platform === "amazon") {
        useTools = false;
        expect(await request(path, execute)).toMatchObject({ status: 502 });
        expect(state(await request(path)).execution).toBeUndefined();
        useTools = true;
      }
      const [first, second] = await Promise.all([request(path, execute), request(path, execute)]);
      expect(state(first)).toMatchObject({ status: "executed", execution: {
        toolName, before: opsTasks[platform].before, after: change
      } });
      expect(state(first).execution).toEqual(state(second).execution);
      const done = calls.length;
      expect(state(await request(path, execute))).toEqual(state(first));
      expect(calls.length).toBe(done);
      expect(await request(path, { action: "save", draft: v1.draft, ...version })).toMatchObject({ status: 409 });
      const replay = { action: "replay", ...version };
      const reviewed = state(await request(path, replay));
      expect(reviewed).toMatchObject({ status: "reviewed", execution: state(first).execution });
      expect(reviewed.outcome?.trend).toHaveLength(7);
      expect(reviewed.snapshot).toEqual(v1.snapshot);
      expect(state(await request(path, replay))).toEqual(reviewed);
      expect(calls).toContain(toolName);
    }

    await metadataStore.close();
    metadataStore = await createMetadataStore(options);
    const restored = state(await request(amazon));
    expect(restored).toMatchObject({ task: "amazon", status: "reviewed", revision: 2 });
    expect(state(await request(amazon, undefined, other))).toBeNull();
    expect(await request(amazon, undefined, wrongWorkspace)).toMatchObject({ status: 404 });
    expect(await request(sessions + "/amazon", undefined, wrongWorkspace, "DELETE")).toMatchObject({ status: 404 });
    expect(await request(sessions, undefined, wrongWorkspace)).toMatchObject({ body: { data: { sessions: [] } } });
    expect(await request(query, { days: 7 }, other)).toMatchObject({ body: { data: { records: [] } } });
    expect(await request(sessions)).toMatchObject({ body: { data: { sessions: expect.arrayContaining([
      expect.objectContaining({ id: "amazon", taskTemplate: "platform-ops-demo" })
    ]) } } });
    const question = { action: "chat", text: "调整后的出价是多少？", messageId: "question-1" };
    const title = "搜索广告调整效果";
    expect(await request(sessions + "/amazon", { title }, owner, "PATCH")).toMatchObject({ status: 200 });
    expect(state(await request(amazon)).title).toBe(title);
    text = "54 日元/次";
    const answer = state(await request(amazon, question));
    expect(answer.title).toBe(title);
    expect(answer.turns.at(-1)).toMatchObject({ id: "question-1", assistant: text });
    expect(state(await request(amazon, question))).toEqual(answer);
    expect(await request(sessions + "/amazon/message-feedback", { messageId: "question-1", vote: "like" }))
      .toMatchObject({ status: 200 });
    expect(await request(query, { days: 14 })).toMatchObject({ body: { data: {
      records: expect.arrayContaining([expect.objectContaining({ sessionId: "amazon", status: "reviewed" })])
    } } });
    expect(await request(sessions + "/amazon", undefined, owner, "DELETE")).toMatchObject({ status: 200 });
    expect(state(await request(amazon))).toBeNull();

    const general = opsPath("overview");
    const cross = { action: "start", prompt: "哪个国家利润下降？", filter: { days: 14 }, view: "overview" };
    expect(await request(general, cross)).toMatchObject({ status: 502 });
    text = "【复盘结论】检查订单\n【建议行动】核对变化";
    const report = state(await request(general, cross));
    expect(report.snapshot.trend).toHaveLength(14);
    expect(report.task).toBeUndefined();
    expect(await request(general, { action: "confirm", reportId: report.reportId, revision: 1 }))
      .toMatchObject({ status: 409 });

    // An edited version cannot be executed by a tool call that was already in flight.
    const newer = opsPath("another-round");
    const pending = state(await request(newer, start("temu")));
    const v = { reportId: pending.reportId, revision: pending.revision };
    await request(newer, { ...v, action: "confirm" });
    waitForWrite = async () => {
      await request(newer, { ...v, action: "save", draft: { ...pending.draft, change: "500 件" } });
    };
    expect(await request(newer, { ...v, action: "execute" })).toMatchObject({ status: 409 });
    expect(state(await request(newer)).execution).toBeUndefined();
  } finally {
    provider.closeAllConnections();
    provider.close();
    await metadataStore.close();
    rmSync(root, { recursive: true, force: true });
  }
}, 45_000);
