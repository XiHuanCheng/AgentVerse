import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it, vi } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext, type ConfigApiResponse } from "./config-api.js";
import { RunCancelRegistry } from "./run-cancel-registry.js";
import { SHOP_REVIEW_DEMO_KIND, type getShopReviewDemo } from "./shop-review-demo.js";

type DemoState = NonNullable<Awaited<ReturnType<typeof getShopReviewDemo>>>;
const responseState = (response: ConfigApiResponse) => (response.body as { data: { state: DemoState } }).data.state;

function gate() {
  let open!: () => void;
  const closed = new Promise<void>((resolve) => { open = resolve; });
  return { closed, open };
}

it("uses the configured model's actual tool calls and writes only the latest approved demo report once", async () => {
  const root = mkdtempSync(join(tmpdir(), "datalab-shop-review-demo-"));
  const database_path = join(root, "metadata.sqlite");
  const metadataOptions = { database_path, secret_master_key: "demo-test-master-key" };
  let metadataStore = await createMetadataStore(metadataOptions);
  const identity = await createVerifiedTestIdentity(metadataStore);
  const otherIdentity = await createVerifiedTestIdentity(metadataStore);
  const id = "shop-review-demo-thread";
  const demoPath = `/api/v1/sessions/${id}/shop-review-demo`;
  const runCancelRegistry = new RunCancelRegistry();
  const request = async (body?: Record<string, unknown>, actor = identity, path = demoPath, method = body ? "POST" : "GET") => {
    const result = await handleConfigApiRequest(Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
      method, url: path, headers: body ? { "content-type": "application/json" } : {}
    }) as IncomingMessage, path, { ...actor, metadataStore, runCancelRegistry } as unknown as ConfigApiContext);
    if (!result) throw new Error(`Expected a config API response from ${path}`);
    return result;
  };

  let callTools = true;
  let followUpAnswer: string | undefined;
  let pause: (() => Promise<void>) | undefined;
  const modelRequests: { path: string | undefined; tools: string[]; choice: unknown; id: string; input: string }[] = [];
  const modelDraft = {
    diagnosis: "支付订单下降 20%，访客持平。优先核查轻量通勤包的支付转化，仍需确认具体原因。",
    action: "用新的实装视频验证素材表现。",
    replacementCreative: "笔记 B · 通勤装载实测"
  };
  const modelServer = createServer(async (incoming, response) => {
    let raw = "";
    for await (const chunk of incoming) raw += String(chunk);
    const { tools = [], tool_choice } = JSON.parse(raw) as { tools?: { function: { name: string } }[]; tool_choice: unknown };
    const name = tools[0]?.function.name;
    const toolCallId = `demo-call-${modelRequests.length + 1}`;
    modelRequests.push({ path: incoming.url, tools: tools.map((tool) => tool.function.name), choice: tool_choice, id: toolCallId, input: raw });
    await pause?.();
    const message = callTools && name ? {
      role: "assistant", content: null,
      tool_calls: [{ id: toolCallId, type: "function", function: { name, arguments: "{}" } }]
    } : { role: "assistant", content: name ? "我已经处理了。" : followUpAnswer ?? JSON.stringify(modelDraft) };
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: `chat-${toolCallId}`, object: "chat.completion", created: 1, model: "stub-tool-model",
      choices: [{ index: 0, finish_reason: callTools && name ? "tool_calls" : "stop", message }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }));
  });

  const getRecord = async () => await metadataStore.configResources.find({ id, user_id: identity.userId, workspace_id: identity.workspaceId,
    kind: SHOP_REVIEW_DEMO_KIND });
  try {
    const start = { action: "start", prompt: "帮我看看这周店铺有没有问题？" };
    expect(await request()).toMatchObject({ status: 200, body: { data: { state: null } } });
    expect(await request(start)).toMatchObject({ status: 400, body: { error: { code: "PROVIDER_CONFIG_MISSING" } } });
    expect(await getRecord()).toBeUndefined();

    modelServer.listen(0, "127.0.0.1");
    await once(modelServer, "listening");
    const address = modelServer.address();
    if (!address || typeof address === "string") throw new Error("Expected an HTTP test port");
    vi.stubEnv("LLM_PROVIDER", "openai-compatible");
    vi.stubEnv("LLM_BASE_URL", `http://127.0.0.1:${address.port}/v1`);
    vi.stubEnv("LLM_API_KEY", "stub-model-key");
    vi.stubEnv("LLM_MODEL", "stub-tool-model");
    await metadataStore.configResources.upsert({ id: "server-default", user_id: identity.userId, workspace_id: identity.workspaceId,
      kind: "model-profile", name: "Stub model", payload: {}, default_enabled: true, status: "connected" });

    callTools = false;
    expect(await request(start)).toMatchObject({ status: 502 });
    expect(await getRecord()).toBeUndefined();
    expect(await request(undefined, identity, "/api/v1/sessions")).toMatchObject({ body: { data: { sessions: [] } } });

    callTools = true;
    const created = await request(start);
    expect(created).toMatchObject({ status: 200 });
    const v1 = responseState(created);
    expect(v1.promptSentAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(v1.inspection.repliedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(v1).toMatchObject({ prompt: start.prompt, report: { revision: 1 }, inspection: {
      toolCallId: modelRequests[1]?.id, storeName: "山径日用店", profileName: "stub-tool-model", signal: "decline",
      sales: { baseline: 200, current: 160, changePercent: -20 }, visitors: { baseline: 7000, current: 7000 }
    } });
    expect(modelRequests[1]).toMatchObject({ path: "/v1/chat/completions", tools: ["inspect_demo_shop"], choice: "required" });
    expect(modelRequests[2]).toMatchObject({ tools: [] });
    expect(modelRequests[2]?.input).toContain("支付订单数从 200");
    expect(v1.draft).toEqual(modelDraft);
    expect(v1.report.html).toContain("模拟数据 · 第 1 版");
    expect(v1.report.html).toContain(modelDraft.diagnosis);
    expect(await request()).toEqual(created);
    expect(await request(undefined, otherIdentity)).toMatchObject({ body: { data: { state: null } } });
    expect(await request(undefined, identity, "/api/v1/sessions")).toMatchObject({ body: { data: { sessions: [
      { id, taskTemplate: "shop-review-demo" }
    ] } } });
    const command = (action: string, state: DemoState) => ({ action, reportId: state.report.id, revision: state.report.revision });
    expect(await request(command("execute", v1))).toMatchObject({ status: 409 });
    expect(await request(command("confirm", v1))).toMatchObject({ status: 200 });

    const draft = { diagnosis: "转化走弱，素材原因待核实。", action: "将素材改为实装视频并观察。", replacementCreative: "素材 C <实装视频>" };
    const v2 = responseState(await request({ ...command("save", v1), draft }));
    expect(v2).toMatchObject({ report: { id: v1.report.id, revision: 2 }, draft });
    expect(v2.approvedRevision).toBeUndefined();
    expect(v2.report.html).toContain("模拟数据 · 第 2 版");
    expect(v2.report.html).toContain(draft.diagnosis);
    expect(v2.report.html).toContain("素材 C &lt;实装视频&gt;");
    expect(await request(command("execute", v1))).toMatchObject({ status: 409 });
    expect(await request(command("execute", v2))).toMatchObject({ status: 409 });
    expect(await request(command("confirm", v2), otherIdentity)).toMatchObject({ status: 409 });
    expect(modelRequests).toHaveLength(3);
    expect(await request(command("confirm", v2))).toMatchObject({ status: 200 });

    const reachedModel = gate();
    const releaseModel = gate();
    pause = async () => { reachedModel.open(); await releaseModel.closed; };
    const staleExecution = request(command("execute", v2));
    await reachedModel.closed;
    const v3 = responseState(await request({ ...command("save", v2), draft: { ...draft, replacementCreative: "素材 D · 实际装载" } }));
    pause = undefined;
    releaseModel.open();
    expect(await staleExecution).toMatchObject({ status: 409 });
    expect((await getRecord())?.payload).toMatchObject({ currentCreative: "笔记 A · 通勤包开箱" });
    expect(responseState(await request()).execution).toBeUndefined();

    expect(await request(command("confirm", v3))).toMatchObject({ status: 200 });
    callTools = false;
    expect(await request(command("execute", v3))).toMatchObject({ status: 502 });
    expect(responseState(await request())).toMatchObject({ approvedRevision: 3 });
    expect(responseState(await request()).execution).toBeUndefined();

    callTools = true;
    const storageRevision = (await getRecord())!.revision;
    const [first, retry] = await Promise.all([request(command("execute", v3)), request(command("execute", v3))]);
    expect(first.status).toBe(200);
    expect(first).toEqual(retry);
    const executed = responseState(first);
    expect(executed.execution).toMatchObject({ beforeCreative: "笔记 A · 通勤包开箱", afterCreative: "素材 D · 实际装载", profileName: "stub-tool-model" });
    expect(modelRequests.find(({ id: callId }) => callId === executed.execution?.toolCallId)?.tools).toEqual(["apply_demo_rectification"]);
    expect((await getRecord())?.payload.currentCreative).toBe(executed.execution?.afterCreative);
    expect((await getRecord())?.revision).toBe(storageRevision + 1);
    expect(await request({ ...command("save", v3), draft })).toMatchObject({ status: 409 });

    await metadataStore.close();
    metadataStore = await createMetadataStore(metadataOptions);
    const requestsBeforeRetry = modelRequests.length;
    expect(await request()).toEqual(first);
    expect(await request(command("execute", v3))).toEqual(first);
    expect(modelRequests).toHaveLength(requestsBeforeRetry);

    const selectedProfileId = "explicit-follow-up-profile";
    const selection = { user_id: identity.userId, workspace_id: identity.workspaceId, kind: "model-profile" as const };
    const secret_ref = await metadataStore.secrets.put({ ...selection, owner_kind: selection.kind, owner_id: selectedProfileId,
      value: { apiKey: "selected-stub-key" } });
    await metadataStore.configResources.upsert({ ...selection, id: selectedProfileId, name: "Selected profile", secret_ref,
      payload: { provider: "openai-compatible", modelName: "selected-stub-model", baseUrl: `http://127.0.0.1:${address.port}/v1` },
      default_enabled: false, status: "connected" });
    const foreignProfileId = "foreign-follow-up-profile";
    await metadataStore.configResources.upsert({ ...selection, user_id: otherIdentity.userId, workspace_id: otherIdentity.workspaceId,
      id: foreignProfileId, name: "Foreign profile", payload: {}, default_enabled: true, status: "connected" });

    const followUp = { action: "chat", messageId: "first-follow-up", text: "请再改一次素材，解释原因", modelProfileId: selectedProfileId };
    expect(await request({ ...followUp, modelProfileId: foreignProfileId })).toMatchObject({ status: 400, body: { error: { code: "PROVIDER_CONFIG_MISSING" } } });
    expect(modelRequests).toHaveLength(requestsBeforeRetry);
    followUpAnswer = "请在整改入口操作。我可以解释订单减少 40 的计算。";
    const replied = await request(followUp);
    expect(replied.status).toBe(200);
    expect(responseState(replied)).toMatchObject({ execution: executed.execution, report: v3.report,
      turns: [{ id: followUp.messageId, user: followUp.text, assistant: followUpAnswer, profileName: "selected-stub-model" }] });
    expect(modelRequests.at(-1)?.tools).toEqual([]);
    expect(modelRequests.at(-1)?.input).toContain("selected-stub-model");
    expect(modelRequests.at(-1)?.input).toContain(executed.execution?.afterCreative);
    expect(modelRequests.at(-1)?.input).toContain(draft.diagnosis);
    expect(await request(followUp)).toEqual(replied);
    expect(modelRequests).toHaveLength(requestsBeforeRetry + 1);
    expect(await request({ ...followUp, text: "同 ID 不同问题" })).toMatchObject({ status: 409 });

    const earlierAnswer = followUpAnswer;
    followUpAnswer = "200 减去 160 等于 40。";
    const further = await request({ action: "chat", messageId: "another-question", text: "怎么算出 40 的？" });
    expect(further.status).toBe(200);
    expect(modelRequests.at(-1)?.input).toContain(earlierAnswer);
    expect(modelRequests.at(-1)?.input).toContain(followUp.text);
    expect(responseState(further).turns).toHaveLength(2);
    expect(await request()).toEqual(further);
    expect((await getRecord())?.payload.currentCreative).toBe(executed.execution?.afterCreative);

    const firstReply = responseState(replied).turns?.[0];
    expect(firstReply?.userSentAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(firstReply?.assistantRepliedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const feedbackPath = `/api/v1/sessions/${id}/message-feedback`;
    const vote = { messageId: firstReply?.assistantMessageId, vote: "like" };
    expect(await request(vote, identity, feedbackPath)).toMatchObject({ status: 200, body: { data: vote } });
    expect(await request(vote, otherIdentity, feedbackPath)).toMatchObject({ status: 404 });
    expect(await request({ ...vote, messageId: followUp.messageId }, identity, feedbackPath)).toMatchObject({ status: 404 });
    expect(await request(undefined, identity, feedbackPath)).toMatchObject({ body: { data: { feedback: [vote] } } });
    expect(await request({ ...vote, vote: "dislike" }, identity, feedbackPath)).toMatchObject({ status: 200 });
    expect(await request({ ...vote, vote: null }, identity, feedbackPath)).toMatchObject({ status: 200 });
    expect(await request(undefined, identity, feedbackPath)).toMatchObject({ body: { data: { feedback: [] } } });

    expect(await request(undefined, identity, `/api/v1/sessions/${id}`, "DELETE")).toMatchObject({ status: 200 });
    expect(await getRecord()).toBeUndefined();
  } finally {
    vi.unstubAllEnvs();
    await metadataStore.close();
    modelServer.closeAllConnections();
    await new Promise<void>((resolve) => modelServer.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
}, 20_000);
