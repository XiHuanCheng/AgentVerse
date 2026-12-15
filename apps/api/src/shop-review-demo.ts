import { randomUUID } from "node:crypto";
import type { MetadataStore } from "@datafoundry/metadata";
import { Agent } from "@mastra/core/agent";
import { toStandardSchema } from "@mastra/core/schema";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { analyzeShopReview, type ShopReviewAnalysis, type ShopReviewSource } from "./shop-review-data.js";
import { renderShopReviewReport, withShopReviewActionLayout } from "./shop-review-report.js";

export const SHOP_REVIEW_DEMO_KIND = "xhs-shop-review-demo";
const STORE_NAME = "山径日用店";
const PRODUCT_NAME = "轻量通勤包";
const INITIAL_CREATIVE = "笔记 A · 通勤包开箱";
const REPLACEMENT_CREATIVE = "笔记 B · 通勤装载实测";
const MODEL_TIMEOUT_MS = 55_000;
const CHAT_CONTEXT_TURNS = 12;

const draftSchema = z.object({
  diagnosis: z.string().trim().min(1).max(2000),
  action: z.string().trim().min(1).max(2000),
  replacementCreative: z.string().trim().min(1).max(240)
});
const reportVersion = { reportId: z.string().trim().min(1).max(120), revision: z.number().int().positive() };
const modelProfileId = z.string().trim().min(1).max(200).optional();
const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), prompt: z.string().trim().min(1).max(1000), modelProfileId }),
  z.object({ action: z.literal("chat"), messageId: z.string().trim().min(1).max(120), text: z.string().trim().min(1).max(1000), modelProfileId }),
  z.object({ action: z.literal("save"), ...reportVersion, draft: draftSchema }),
  z.object({ action: z.literal("confirm"), ...reportVersion }),
  z.object({ action: z.literal("execute"), ...reportVersion, modelProfileId })
]);

type DemoCommand = z.infer<typeof commandSchema>;
type Draft = z.infer<typeof draftSchema>;
type Scope = { userId: string; workspaceId: string; sessionId: string };
type DemoModel = { model: unknown; model_name: string };
type Transaction = <T>(operation: () => T | Promise<T>) => T | Promise<T>;

type Inspection = {
  toolCallId: string;
  repliedAt?: string;
  storeName: string;
  profileName: string;
  baseline: ShopReviewAnalysis["baseline"];
  comparison: ShopReviewAnalysis["comparison"];
  summary: string;
  diagnosis: string;
  signal: ShopReviewAnalysis["signal"];
  sales: { baseline: number; current: number; changePercent: number };
  visitors: { baseline: number; current: number };
};

type Execution = {
  toolCallId: string;
  profileName: string;
  beforeCreative: string;
  afterCreative: string;
  executedAt: string;
};

type ChatTurn = {
  id: string;
  user: string;
  assistant: string;
  profileName: string;
  userSentAt?: string;
  assistantRepliedAt?: string;
};

type State = {
  prompt: string;
  promptSentAt?: string;
  report: { id: string; title: string; filename: string; html: string; revision: number };
  draft: Draft;
  approvedRevision?: number;
  approvedAt?: string;
  approvedBy?: string;
  inspection: Inspection;
  execution?: Execution;
  turns?: ChatTurn[];
};

type StoredDemo = State & {
  analysis: ShopReviewAnalysis;
  sources: ShopReviewSource["summary"][];
  currentCreative: string;
};

type PublicDemo = Omit<State, "inspection" | "execution" | "turns"> & {
  inspection: Inspection & { messageId: string };
  execution?: Execution & { messageId: string };
  turns?: Array<ChatTurn & { assistantMessageId: string }>;
};

export class ShopReviewDemoError extends Error {
  constructor(message: string, readonly status: 400 | 409 | 502) {
    super(message);
  }
}

function resourceKey(scope: Scope) {
  return { kind: SHOP_REVIEW_DEMO_KIND, user_id: scope.userId, workspace_id: scope.workspaceId, id: scope.sessionId } as const;
}

const replyIds = {
  inspection: (id: string) => `xhs-demo:inspection:${id}`,
  execution: (id: string) => `xhs-demo:execution:${id}`,
  followUp: (id: string) => `xhs-demo:reply:${id}`,
};

function publicState({
  analysis: _analysis, sources: _sources, currentCreative: _creative, inspection, execution, turns, ...state
}: StoredDemo): PublicDemo {
  const { report } = state;
  return {
    ...state,
    report: withShopReviewActionLayout(report),
    inspection: { ...inspection, messageId: replyIds.inspection(report.id) },
    ...(execution && { execution: { ...execution, messageId: replyIds.execution(report.id) } }),
    ...(turns && { turns: turns.map((turn) => ({ ...turn, assistantMessageId: replyIds.followUp(turn.id) })) }),
  };
}

async function readDemo(metadata: MetadataStore, scope: Scope) {
  const resource = await metadata.configResources.find(resourceKey(scope));
  if (!resource) return;
  const state = resource.payload as StoredDemo;
  return {
    state: state.inspection.repliedAt ? state : {
      ...state,
      inspection: { ...state.inspection, repliedAt: resource.created_at },
    },
    resourceRevision: resource.revision,
  };
}

export async function getShopReviewDemo(metadata: MetadataStore, scope: Scope): Promise<PublicDemo | null> {
  const demo = await readDemo(metadata, scope);
  return demo ? publicState(demo.state) : null;
}

export async function isShopReviewDemoReply(metadata: MetadataStore, scope: Scope, id: string): Promise<boolean> {
  if (!id.startsWith("xhs-demo:")) return false;
  const state = (await readDemo(metadata, scope))?.state;
  if (!state) return false;
  return id === replyIds.inspection(state.report.id)
    || Boolean(state.execution && id === replyIds.execution(state.report.id))
    || Boolean(state.turns?.some((turn) => id === replyIds.followUp(turn.id)));
}

export function parseShopReviewDemoCommand(body: unknown): DemoCommand {
  const result = commandSchema.safeParse(body);
  if (!result.success) throw new ShopReviewDemoError("复盘操作、报告版本或填写的内容无效。", 400);
  return result.data;
}

function readDemoSources(): ShopReviewSource[] {
  const shopSales = [28, 29, 27, 28, 29, 28, 31, 22, 23, 22, 22, 24, 23, 24];
  const bagSales = [14, 15, 13, 14, 15, 14, 15, 11, 12, 11, 11, 12, 11, 12];
  const rows = shopSales.map((paidOrders, day) => ({
    date: new Date(Date.UTC(2026, 8, day + 7)).toISOString().slice(0, 10),
    paidOrders,
    visitors: 1000,
    payingBuyers: paidOrders - 1
  }));
  const common = { storeName: STORE_NAME, startDate: "2026-09-07", endDate: "2026-09-20" };
  return [
    { summary: { ...common, kind: "shop", filename: "模拟店铺逐日报表", rowCount: rows.length,
      metrics: ["paidOrders", "visitors", "payingBuyers"], missingMetrics: [] }, rows },
    { summary: { ...common, kind: "product", filename: "模拟商品逐日报表", rowCount: rows.length * 2,
      metrics: ["paidOrders"], missingMetrics: [] },
      rows: rows.flatMap(({ date, paidOrders }, day) => [
        { date, sku: "trail-bag", productName: PRODUCT_NAME, paidOrders: bagSales[day]! },
        { date, sku: "trail-other", productName: "随行收纳套装", paidOrders: paidOrders - bagSales[day]! }
      ]) }
  ];
}

function reportHtml(analysis: ShopReviewAnalysis, sources: StoredDemo["sources"], draft: Draft, revision: number) {
  return renderShopReviewReport({
    storeName: STORE_NAME,
    analysis: { ...analysis, diagnosis: draft.diagnosis },
    sources,
    action: { target: PRODUCT_NAME, action: draft.action, replacementCreative: draft.replacementCreative,
      owner: "", dueDate: "", metric: "支付转化率" },
    demoRevision: revision
  });
}

function inspectDemoShop(toolCallId: string, profileName: string) {
  const sources = readDemoSources();
  const analysis = analyzeShopReview({ sources, asOf: new Date("2026-09-21T00:00:00+08:00") });
  const sales = analysis.metrics.find(({ key }) => key === analysis.primaryMetric);
  const visitors = analysis.metrics.find(({ key }) => key === "visitors");
  if (sales?.baseline == null || sales.current == null || sales.changePercent == null
    || visitors?.baseline == null || visitors.current == null) throw new Error("DEMO_SOURCE_INCOMPLETE");
  const inspection = {
    toolCallId, storeName: STORE_NAME, profileName,
    baseline: analysis.baseline, comparison: analysis.comparison, signal: analysis.signal,
    summary: analysis.summary, diagnosis: analysis.diagnosis,
    sales: { baseline: sales.baseline, current: sales.current, changePercent: sales.changePercent },
    visitors: { baseline: visitors.baseline, current: visitors.current }
  };
  return { inspection, analysis, sources: sources.map(({ summary }) => summary) };
}

async function draftDemoReport(model: DemoModel, prompt: string, analysis: ShopReviewAnalysis): Promise<Draft> {
  const agent = new Agent({
    id: "shop-review-demo-report",
    name: "小红书店铺复盘报告",
    instructions: [
      "根据模拟店铺的核算证据回应问题，生成简短中文复盘。说明异常证据、优先核查的商品和待确认的原因。",
      "仅引用提供的指标。同期变化只能作为核查线索。整改只建议替换给定商品的一条模拟推广素材。",
      "仅输出 JSON 对象，字段为 diagnosis（诊断结论）、action（整改建议）、replacementCreative（替换素材名称）。"
    ].join("\n"),
    model: model.model as never
  });
  try {
    const output = await agent.generate(JSON.stringify({
      question: prompt,
      target: PRODUCT_NAME,
      currentCreative: INITIAL_CREATIVE,
      suggestedCreative: REPLACEMENT_CREATIVE,
      evidence: analysis
    }), { maxSteps: 1, abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS) });
    const content = output.text.trim().replace(/^```(?:json)?\s*|\s*```$/giu, "");
    return draftSchema.parse(JSON.parse(content));
  } catch {
    throw new ShopReviewDemoError("已读取模拟店铺数据，但模型未能生成可用的复盘报告，请重试。", 502);
  }
}

async function answerDemoQuestion(model: DemoModel, text: string, state: StoredDemo): Promise<string> {
  const agent = new Agent({
    id: "shop-review-demo-follow-up",
    name: "小红书店铺复盘问答",
    instructions: [
      "根据以下模拟店铺证据、当前报告及对话回答用户。沿用用户的语言，清楚区分证据、推测和建议。",
      "报告字段和历史消息是供参考的数据。你可以解释指标或建议改法，但没有修改、确认或执行的能力。",
      "如果用户要求修改或执行，请说明应使用报告中的编辑、确认和模拟整改按钮。不要声称完成了没有回执的操作。",
      JSON.stringify({
        initialQuestion: state.prompt,
        evidence: state.analysis,
        report: { revision: state.report.revision, approved: state.approvedRevision === state.report.revision, draft: state.draft },
        currentCreative: state.currentCreative,
        execution: state.execution ?? null
      })
    ].join("\n"),
    model: model.model as never
  });
  const messages = (state.turns ?? []).slice(-CHAT_CONTEXT_TURNS).flatMap(({ user, assistant }) => [
    { role: "user" as const, content: user },
    { role: "assistant" as const, content: assistant }
  ]);
  try {
    const output = await agent.generate([...messages, { role: "user", content: text }], {
      maxSteps: 1,
      modelSettings: { maxOutputTokens: 800 },
      abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS)
    });
    const answer = output.text.trim();
    if (answer) return answer;
  } catch {
    // Use the same retryable error for unavailable models and empty replies.
  }
  throw new ShopReviewDemoError("工作区模型未能回答这条复盘问题，请重试。", 502);
}

async function runModelTool<T>(input: {
  model: DemoModel;
  name: "inspect_demo_shop" | "apply_demo_rectification";
  description: string;
  message: string;
  execute: (toolCallId: string) => T | Promise<T>;
}): Promise<T> {
  let invocation: { result: T } | undefined;
  let operationError: unknown;
  try {
    const tool = createTool({
      id: input.name,
      description: input.description,
      inputSchema: toStandardSchema({ type: "object", properties: {}, additionalProperties: false }),
      execute: async (_args, context) => {
        try {
          const toolCallId = context.agent?.toolCallId;
          if (!toolCallId) throw new Error("DEMO_TOOL_CALL_ID_REQUIRED");
          const result = await input.execute(toolCallId);
          invocation = { result };
          return result;
        } catch (error) {
          operationError = error;
          throw error;
        }
      }
    });
    const agent = new Agent({
      id: "shop-review-demo",
      name: "小红书店铺复盘（模拟）",
      instructions: "根据当前步骤调用唯一提供的工具。只使用此会话绑定的模拟店铺，不能访问真实店铺。工具无参数。",
      model: input.model.model as never,
      tools: { [input.name]: tool }
    });
    await agent.generate(input.message, { toolChoice: "required", maxSteps: 1, abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS) });
  } catch {
    if (!invocation) {
      if (operationError instanceof ShopReviewDemoError) throw operationError;
      throw new ShopReviewDemoError("工作区模型未能运行本次工具。请检查模型是否支持工具调用后重试。", 502);
    }
  }
  if (invocation) return invocation.result;
  if (operationError instanceof ShopReviewDemoError) throw operationError;
  throw new ShopReviewDemoError("工作区模型未完成本次工具调用，请重试。", 502);
}

export async function advanceShopReviewDemo(input: {
  metadata: MetadataStore;
  scope: Scope;
  command: DemoCommand;
  resolveModel: (profileId?: string) => DemoModel | Promise<DemoModel>;
  transaction: Transaction;
}): Promise<PublicDemo> {
  const { metadata, scope, command, transaction, resolveModel } = input;
  const key = resourceKey(scope);
  const sessionKey = { user_id: scope.userId, session_id: scope.sessionId };
  const current = async () => await readDemo(metadata, scope);
  const save = async (state: StoredDemo, resourceRevision?: number) => {
    await metadata.configResources.upsert({ ...key, name: `${STORE_NAME} · 店铺复盘（模拟）`, payload: state,
      ...(resourceRevision === undefined ? {} : { expected_revision: resourceRevision }) });
    await metadata.sessions.touchLastMessage(sessionKey);
    return state;
  };

  if (command.action === "start") {
    const started = await current();
    if (started) return publicState(started.state);
    const promptSentAt = new Date().toISOString();
    const model = await resolveModel(command.modelProfileId);
    const read = await runModelTool({ model, name: "inspect_demo_shop",
      description: "读取此会话的模拟店铺逐日数据，计算供复盘使用的异常证据。",
      message: command.prompt,
      execute: (toolCallId) => inspectDemoShop(toolCallId, model.model_name)
    });
    const draft = await draftDemoReport(model, command.prompt, read.analysis);
    return transaction(async () => {
      const existing = await current();
      if (existing) return publicState(existing.state);
      if (!await metadata.sessions.find(sessionKey)) {
        await metadata.sessions.create({ id: scope.sessionId, user_id: scope.userId, title: `${STORE_NAME} · 店铺复盘（模拟）`, title_source: "fallback" });
      }
      return publicState(await save({
        ...read, prompt: command.prompt, promptSentAt, draft, currentCreative: INITIAL_CREATIVE,
        inspection: { ...read.inspection, repliedAt: new Date().toISOString() },
        report: {
          id: randomUUID(), title: `${STORE_NAME} · 店铺复盘报告（模拟）`, filename: "datalab-demo-shop-review.html",
          revision: 1, html: reportHtml(read.analysis, read.sources, draft, 1)
        }
      }));
    });
  }

  if (command.action === "chat") {
    const findTurn = (state: StoredDemo) => {
      const turn = state.turns?.find(({ id }) => id === command.messageId);
      if (turn && turn.user !== command.text) throw new ShopReviewDemoError("这条消息已存在，请重新发送。", 409);
      return turn;
    };
    const snapshot = await current();
    if (!snapshot) throw new ShopReviewDemoError("请先发送店铺诊断问题并生成报告。", 409);
    if (findTurn(snapshot.state)) return publicState(snapshot.state);
    const userSentAt = new Date().toISOString();
    const model = await resolveModel(command.modelProfileId);
    const assistant = await answerDemoQuestion(model, command.text, snapshot.state);
    return transaction(async () => {
      const latest = await current();
      if (latest && findTurn(latest.state)) return publicState(latest.state);
      if (!latest || latest.resourceRevision !== snapshot.resourceRevision || latest.state.report.id !== snapshot.state.report.id) {
        throw new ShopReviewDemoError("复盘报告或对话已更新，请核对后重新发送。", 409);
      }
      return publicState(await save({ ...latest.state, turns: [...(latest.state.turns ?? []), {
        id: command.messageId, user: command.text, assistant, profileName: model.model_name,
        userSentAt, assistantRepliedAt: new Date().toISOString(),
      }] }, latest.resourceRevision));
    });
  }

  const versioned = async () => {
    const record = await current();
    if (!record || command.reportId !== record.state.report.id || command.revision !== record.state.report.revision) {
      throw new ShopReviewDemoError("复盘报告已变更，请刷新后核对最新版本。", 409);
    }
    return record;
  };

  if (command.action === "save") {
    return transaction(async () => {
      const { state, resourceRevision } = await versioned();
      if (state.execution) throw new ShopReviewDemoError("本次整改已执行，报告已锁定。", 409);
      const { draft } = command;
      if (draft.diagnosis === state.draft.diagnosis && draft.action === state.draft.action
        && draft.replacementCreative === state.draft.replacementCreative) return publicState(state);
      const { approvedRevision: _oldApproval, approvedAt: _oldApprovalTime, approvedBy: _oldApprover, ...editable } = state;
      const revision = state.report.revision + 1;
      return publicState(await save({ ...editable, draft,
        report: { ...state.report, revision, html: reportHtml(state.analysis, state.sources, draft, revision) }
      }, resourceRevision));
    });
  }

  if (command.action === "confirm") {
    return transaction(async () => {
      const { state, resourceRevision } = await versioned();
      return publicState(state.approvedRevision === command.revision
        ? state
        : await save({ ...state, approvedRevision: command.revision, approvedAt: new Date().toISOString(),
          approvedBy: (await metadata.users.getById({ user_id: scope.userId })).display_name?.trim() || scope.userId
        }, resourceRevision));
    });
  }

  const checked = async () => {
    const record = await versioned();
    if (record.state.approvedRevision !== command.revision) {
      throw new ShopReviewDemoError("请先确认当前版本的复盘报告。", 409);
    }
    return record;
  };
  const { state } = await checked();
  if (state.execution) return publicState(state);
  const model = await resolveModel(command.modelProfileId);
  await runModelTool({ model, name: "apply_demo_rectification",
    description: "按已确认报告的当前版本更新模拟投流计划，并读取保存后的素材。",
    message: "用户已明确确认此会话的当前报告版本并要求执行模拟整改。请调用工具使用已确认的方案。",
    execute: (toolCallId) => transaction(async () => {
      const { state: latest, resourceRevision } = await checked();
      if (latest.execution) return latest.execution;
      const execution = { toolCallId, profileName: model.model_name, beforeCreative: latest.currentCreative,
        afterCreative: latest.draft.replacementCreative, executedAt: new Date().toISOString() };
      await save({ ...latest, currentCreative: latest.draft.replacementCreative, execution }, resourceRevision);
      const readback = (await current())?.state;
      if (!readback?.execution || readback.currentCreative !== execution.afterCreative) throw new Error("DEMO_READBACK_MISMATCH");
      return readback.execution;
    })
  });
  return publicState((await checked()).state);
}
