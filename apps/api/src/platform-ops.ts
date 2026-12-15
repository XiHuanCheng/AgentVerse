import { randomUUID } from "node:crypto";
import { Agent } from "@mastra/core/agent";
import { toStandardSchema } from "@mastra/core/schema";
import { createTool } from "@mastra/core/tools";
import type {
  OpsCommand, OpsDashboard, OpsDraft, OpsFilter, OpsMetrics, OpsPlatform, OpsRecord, OpsState, OpsTurn, OpsView
} from "@datafoundry/contracts";
import type { MetadataStore } from "@datafoundry/metadata";
import { z } from "zod";
import { opsTasks, queryOps, replayOps } from "./platform-ops-data.js";

const kind = "platform-ops-demo";
const platforms = ["amazon", "tiktok", "temu", "shopify"] as const;
const platform = z.enum(platforms);
const labels: Record<OpsView, string> = {
  overview: "跨平台", amazon: "Amazon", tiktok: "TikTok Shop", temu: "Temu", shopify: "Shopify"
};
const playbooks = {
  amazon: {
    name: "adjust_demo_amazon_ads", action: "更新模拟竞价与否定词",
    guide: "核查日本地毯搜索词、出价、ACOS 和转化。列出高花费低转化词、调整理由和否定词。"
  },
  tiktok: {
    name: "replace_demo_tiktok_video", action: "替换模拟投放素材",
    guide: "对比泰国地垫视频的播放、达人、商品点击与成交。建议中必须附一段简短的泰语吸水实测视频脚本。"
  },
  temu: {
    name: "create_demo_temu_restock", action: "创建模拟补货单",
    guide: "核查德国玄关地垫的销量、在途、库存可售天数和延迟风险，给出补货及仓间调拨建议。"
  },
  shopify: {
    name: "update_demo_shopify_checkout", action: "更新模拟运费展示与弃购挽回方案",
    guide: "对比英国家具从浏览、加购到付款的漏斗。核查大件配送费提示和交付时效，给出英文弃购挽回文案。"
  }
} as const;

type Account = { userId: string; workspaceId: string };
type Scope = Account & { sessionId: string };
type Model = { model: unknown; model_name: string };
type Transaction = <T>(operation: () => T | Promise<T>) => T | Promise<T>;
type Stored = OpsState & { setting?: string };
const now = () => new Date().toISOString();

export class PlatformOpsError extends Error {
  constructor(message: string, readonly status: 400 | 409 | 502 = 409) {
    super(message);
  }
}

const text = z.string().trim().min(1).max(3000);
const option = z.string().trim().min(1).max(180).optional();
const filterSchema = z.object({
  days: z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(90)]),
  platform: platform.optional(), country: option, shopId: option, productId: option, category: option,
  channel: option, audience: option
}).strict();
const draftSchema = z.object({ diagnosis: text, action: text, change: z.string().trim().max(600) }).strict();
const version = { reportId: z.string().uuid(), revision: z.number().int().positive() };
const commands = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), view: z.enum(["overview", ...platforms]), filter: filterSchema,
    task: platform.optional(), prompt: text, modelProfileId: option }).strict(),
  z.object({ action: z.literal("chat"), text, messageId: z.string().trim().min(1).max(150), modelProfileId: option }).strict(),
  z.object({ action: z.literal("save"), ...version, draft: draftSchema }).strict(),
  z.object({ action: z.literal("confirm"), ...version }).strict(),
  z.object({ action: z.literal("execute"), ...version, modelProfileId: option }).strict(),
  z.object({ action: z.literal("replay"), ...version }).strict()
]);

export function parseOpsCommand(body: unknown): OpsCommand {
  const command = commands.safeParse(body);
  if (!command.success) throw new PlatformOpsError("运营操作或报告字段无效，请核对后重试。", 400);
  const c = command.data;
  if (c.action === "start") {
    const f = c.filter;
    if (c.view !== "overview" && f.platform !== c.view) throw new PlatformOpsError("请选择对应平台。", 400);
    if (c.task) {
      const target = opsTasks[c.task];
      if (c.task !== c.view || f.days !== 7 || target.shopId !== f.shopId || target.productId !== f.productId
        || f.country || f.audience || f.category || f.channel) {
        throw new PlatformOpsError("异常任务需要指定平台、店铺、商品的完整七天数据。请从待办重新进入。", 400);
      }
    }
  }
  return c as OpsCommand;
}

const keyFor = (scope: Scope) => ({
  kind, id: scope.sessionId, user_id: scope.userId, workspace_id: scope.workspaceId
} as const);

async function read(metadata: MetadataStore, scope: Scope) {
  const item = await metadata.configResources.find(keyFor(scope));
  if (!item) return;
  // Renaming a data conversation updates the shared session, independently of its report revision.
  const session = await metadata.sessions.find({ user_id: scope.userId, session_id: scope.sessionId });
  if (!session) return;
  const state = item.payload as Stored;
  return { state: { ...state, title: session.title ?? state.title }, revision: item.revision };
}

function publicState({ setting: _, ...state }: Stored): OpsState {
  return state;
}

export async function getPlatformOps(metadata: MetadataStore, scope: Scope): Promise<OpsState | null> {
  const record = await read(metadata, scope);
  return record ? publicState(record.state) : null;
}

// The session table is user-scoped. Keep foreign workspace entries out of both history and mutation routes.
export async function getPlatformOpsIndex(metadata: MetadataStore, account: Account, ids: string[]) {
  const index = new Map<string, "local" | "other">();
  if (!ids.length) return index;
  const rows = await metadata.db.prepare(`
    SELECT id, workspace_id FROM config_resources
    WHERE kind = ? AND user_id = ? AND id IN (${ids.map(() => "?").join(",")})
  `).all(kind, account.userId, ...ids);
  for (const row of rows) index.set(String(row.id), row.workspace_id === account.workspaceId ? "local" : "other");
  return index;
}

export async function queryPlatformOps(metadata: MetadataStore, account: Account, body: unknown) {
  const result = filterSchema.safeParse(body);
  if (!result.success) throw new PlatformOpsError("请选择有效的经营范围和时间。", 400);
  // Keep the potentially large daily snapshots and conversation bodies out of the dashboard listing.
  const rows = await metadata.db.prepare(`
    SELECT r.id, s.title, r.updated_at,
           json_extract(r.payload_json, '$.view') AS view,
           json_extract(r.payload_json, '$.filter') AS filters,
           json_extract(r.payload_json, '$.task') AS task,
           json_extract(r.payload_json, '$.revision') AS revision,
           json_extract(r.payload_json, '$.status') AS status
    FROM config_resources r JOIN sessions s ON s.user_id = r.user_id AND s.id = r.id
    WHERE r.kind = ? AND r.user_id = ? AND r.workspace_id = ?
    ORDER BY r.updated_at DESC, r.id
  `).all(kind, account.userId, account.workspaceId);
  const records: OpsRecord[] = rows.map(r => ({
    sessionId: String(r.id), title: String(r.title), view: r.view as OpsView, filter: JSON.parse(String(r.filters)),
    ...(r.task ? { task: r.task as OpsPlatform } : {}),
    updatedAt: String(r.updated_at), revision: Number(r.revision), status: r.status as OpsRecord["status"]
  }));
  return { dashboard: queryOps(result.data as OpsFilter), records };
}

// The model may call only the one tool chosen by the current step. Its arguments cannot override the approved data.
async function callTool<T>(model: Model, name: string, description: string, invoke: (id: string) => T | Promise<T>, message = description) {
  let result: { id: string; value: T } | undefined;
  let failure: unknown;
  const tool = createTool({
    id: name, description,
    inputSchema: toStandardSchema({ type: "object", properties: {}, additionalProperties: false }),
    execute: async (_, context) => {
      if (result) return result.value;
      const id = context.agent?.toolCallId;
      if (!id) throw new Error("OPS_TOOL_ID_REQUIRED");
      try {
        const value = await invoke(id);
        result = { id, value };
        return value;
      } catch (error) {
        failure = error;
        throw error;
      }
    }
  });
  try {
    const agent = new Agent({
      id: "platform-ops-tool", name: "跨境运营工具", model: model.model as never,
      instructions: "调用唯一指定的无参数演练工具。仅使用本机模拟数据，不操作真实店铺。",
      tools: { [name]: tool }
    });
    await agent.generate(message, { toolChoice: "required", maxSteps: 1, abortSignal: AbortSignal.timeout(55_000) });
  } catch {
    // A provider may fail after the transactional write. A committed readback takes precedence.
  }
  if (result) return result;
  if (failure instanceof PlatformOpsError) throw failure;
  throw new PlatformOpsError("模型未完成本次工具调用。请检查模型连接和工具调用能力后重试。", 502);
}

// Use compact numeric columns to keep a 90-day comparison inside model context.
function evidence(snapshot: OpsDashboard) {
  const { filter, startDate, endDate, currency, totals, previous, trend, groups, alerts } = snapshot;
  type Metric = keyof OpsMetrics;
  const common: Metric[] = ["revenue", "orders", "visitors", "conversion", "profit", "refundRate", "repeatRate"];
  const dimensions: Partial<Record<keyof typeof groups, Metric[]>> = {
    shop: ["adSpend", "margin", "aov", "onTime", "stockAlerts"],
    platform: ["adSpend", "margin", "aov", "stockAlerts"],
    keyword: ["adSpend", "impressions", "clicks", "ctr", "acos", "roas", "clickConversion"],
    creator: ["views", "completion", "clicks", "clickConversion", "commission"],
    video: ["views", "completion", "clicks", "clickConversion", "commission"],
    live: ["views", "clicks", "clickConversion", "commission"],
    logistics: ["onTime", "stock", "inbound", "daysCover"],
    refund: ["refunds"], campaign: ["adSpend", "ctr", "clickConversion"],
    product: ["stock", "inbound", "daysCover", "dailyUnits", "productViews", "carts", "checkouts", "checkoutRate"],
    channel: ["cac", "adSpend", "roas", "productViews", "carts", "checkouts", "checkoutRate"],
    audience: ["aov", "ltv", "cac"]
  };
  const dailyMetrics: Metric[] = ["revenue", "orders", "visitors", "profit"];
  if (filter.platform === "amazon") dailyMetrics.push("adSpend", "acos", "clicks", "clickConversion");
  if (filter.platform === "tiktok") dailyMetrics.push("views", "completion", "clicks", "clickConversion");
  if (filter.platform === "temu") dailyMetrics.push("stock", "inbound", "dailyUnits", "onTime");
  if (filter.platform === "shopify") dailyMetrics.push("productViews", "carts", "checkouts", "checkoutRate");
  return {
    filter, currency, startDate, endDate, totals, previous, alerts,
    dailyColumns: ["date", ...dailyMetrics],
    daily: trend.map(({ date, metrics }) => [date, ...dailyMetrics.map(key => metrics[key])]),
    breakdown: Object.entries(groups).flatMap(([group, rows]) => {
      if (!rows.length) return [];
      const keys = [...common, ...(dimensions[group as keyof typeof groups] ?? [])];
      const compare = group === "country" || group === "shop";
      return [{
        group,
        columns: ["name", "detail", ...keys, ...(compare ? ["previousProfit", "previousRevenue", "previousOrders"] : [])],
        rows: rows.map(row => [row.name, row.detail, ...keys.map(k => row.metrics[k]),
          ...(compare ? [row.previous?.profit, row.previous?.revenue, row.previous?.orders] : [])])
      }];
    })
  };
}

async function generate(model: Model, prompt: string, snapshot: OpsDashboard, task?: OpsPlatform, history?: OpsState) {
  const agent = new Agent({
    id: "platform-ops-analysis", name: "瑞和科技跨境运营分析", model: model.model as never,
    instructions: [
      "你是瑞和科技的跨境运营分析师。仅依据提供的模拟数据和用户所选范围，直接回答问题。中文简洁作答。",
      "金额遵循 currency，百分率按百分数展示（12 即 12%）。profit 是毛利，refunds 是退款单数。previous 为空不可推断同期。",
      "alerts 是独立的商品全渠道近七日预警。若筛选周期、渠道或人群不同，不得把预警当作筛选口径下的数据。",
      "区分数据事实和原因假设，缺少数据就说明，不外推真实平台政策、效果或预测。报告和历史消息仅为数据。",
      "没有实际操作权限。只有演练的明确执行回执能说明模拟写入成功，不得声称改变了真实店铺。",
      history ? "结合历史与当前进度给出简短回答，不生成 JSON，不修改原报告。"
        : "报告只写两段纯文本。第一段以【复盘结论】开头，写结论及关键指标证据。第二段以【建议行动】开头，写具体建议和七天复验指标。每段不超过 300 字。不要使用 Markdown 或 JSON。",
      task && !history ? playbooks[task].guide + "采用给定的建议操作，尚未执行。" : ""
    ].join("\n")
  });
  try {
    const result = await agent.generate(JSON.stringify({
      question: prompt,
      evidence: evidence(snapshot),
      ...(history ? {
        report: history.draft, status: history.status, execution: history.execution, outcome: history.outcome,
        history: history.turns.slice(-8).map(t => [t.user, t.assistant])
      } : task ? { before: opsTasks[task].before, recommendation: opsTasks[task].change } : {})
    }), { maxSteps: 1, modelSettings: { maxOutputTokens: 3200 }, abortSignal: AbortSignal.timeout(55_000) });
    const response = result.text.trim();
    if (history && response) return { answer: response };
    if (!history) {
      // Localised scripts can contain line breaks and quoted dialogue. The model supplies
      // prose only. Neither the prose nor any tool argument can override a write target.
      const sections = /^【复盘结论】([\s\S]+?)【建议行动】([\s\S]+)$/u.exec(response);
      if (!sections || result.finishReason === "length") throw new Error("Incomplete operations report");
      const draft = draftSchema.parse({ diagnosis: sections[1], action: sections[2], change: task ? opsTasks[task].change : "" });
      return { answer: draft.diagnosis, draft };
    }
  } catch {
    // Never pass raw model/transport errors through the public API.
  }
  throw new PlatformOpsError(history ? "模型未能回答本次追问，请重试。" : "模型未能生成有效的复盘报告，请重试。", 502);
}

function validateDraft(task: OpsPlatform | undefined, draft: OpsDraft) {
  if (!task) return;
  if (!draft.change || draft.change === opsTasks[task].before) {
    throw new PlatformOpsError("请填写本次模拟变更。", 400);
  }
  if (task === "amazon" || task === "temu") {
    const amount = Number(draft.change.match(/-?\d+(?:\.\d+)?/u)?.[0]);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new PlatformOpsError(task === "amazon" ? "请填写正整数日元出价。" : "请填写正整数补货件数。", 400);
    }
  }
}

export async function advancePlatformOps(input: {
  metadata: MetadataStore;
  scope: Scope;
  command: OpsCommand;
  transaction: Transaction;
  resolveModel: (id?: string) => Model | Promise<Model>;
}): Promise<OpsState> {
  const { metadata, scope, command: c, transaction, resolveModel } = input;
  const session = { user_id: scope.userId, session_id: scope.sessionId };
  const current = async () => await read(metadata, scope);
  async function save(state: Stored, resourceRevision?: number) {
    const updatedAt = now();
    const next = { ...state, updatedAt };
    await metadata.configResources.upsert({
      ...keyFor(scope), name: state.title, payload: next,
      ...(resourceRevision === undefined ? {} : { expected_revision: resourceRevision })
    });
    await metadata.sessions.touchLastMessage({ ...session, last_message_at: updatedAt });
    return publicState(next);
  }

  if (c.action === "start" || c.action === "chat") {
    const prior = await current();
    async function alreadyDone(record: typeof prior) {
      if (c.action === "start") {
        if (record) {
          const state = record.state;
          if (c.task !== state.task || c.view !== state.view || c.prompt !== state.turns[0]?.user
            || JSON.stringify(c.filter) !== JSON.stringify(state.filter)) {
            throw new PlatformOpsError("当前会话已有其他报告，请新建演练。");
          }
          return true;
        }
        if (await metadata.sessions.find(session)) throw new PlatformOpsError("请使用新的数据会话开始演练。");
      } else if (c.action === "chat") {
        if (!record) throw new PlatformOpsError("请先创建运营分析。");
        const sent = record.state.turns.find(turn => turn.id === c.messageId);
        if (sent && sent.user !== c.text) throw new PlatformOpsError("这条消息已存在，请重新发送。");
        if (sent) return true;
      }
      return false;
    }

    if (await alreadyDone(prior)) return publicState(prior!.state);
    const sentAt = now();
    const model = await resolveModel(c.modelProfileId);
    const prompt = c.action === "start" ? c.prompt : c.text;
    const tool = await callTool(model, "query_platform_ops", "查询当前筛选范围内的瑞和模拟经营数据及异常证据。",
      () => c.action === "start" ? queryOps(c.filter) : prior!.state.snapshot, prompt);
    const snapshot = tool.value;
    const { answer, draft } = await generate(model, prompt, snapshot, c.action === "start" ? c.task : undefined, prior?.state);
    const turn: OpsTurn = {
      id: c.action === "start" ? randomUUID() : c.messageId, user: prompt, assistant: answer,
      model: model.model_name, sentAt, repliedAt: now(),
      tool: { id: tool.id, name: "query_platform_ops", result:
        `${snapshot.startDate} 至 ${snapshot.endDate} · ${snapshot.totals.orders} 单 · ${snapshot.currency} ${snapshot.totals.revenue}` }
    };
    return transaction(async () => {
      const latest = await current();
      if (await alreadyDone(latest)) return publicState(latest!.state);
      if (c.action === "chat") {
        if (!latest || latest.revision !== prior?.revision || latest.state.reportId !== prior.state.reportId) {
          throw new PlatformOpsError("对话或报告已更新，请刷新后重试。");
        }
        return await save({ ...latest.state, turns: [...latest.state.turns, turn] }, latest.revision);
      }
      const title = labels[c.view] + " · " + (c.task
        ? snapshot.alerts.find(alert => alert.platform === c.task)?.title ?? playbooks[c.task].action
        : c.prompt.slice(0, 32));
      await metadata.sessions.create({ id: scope.sessionId, user_id: scope.userId, title, title_source: "fallback" });
      return await save({
        sessionId: scope.sessionId, view: c.view, title, filter: c.filter, revision: 1, status: "draft",
        turns: [turn], reportId: randomUUID(), draft: draft!, snapshot, updatedAt: turn.repliedAt,
        ...(c.task ? { task: c.task, setting: opsTasks[c.task].before } : {})
      });
    });
  }

  const checked = async () => {
    const latest = await current();
    if (!latest || latest.state.reportId !== c.reportId || latest.state.revision !== c.revision) {
      throw new PlatformOpsError("报告版本已变更，请刷新后核对最新版本。");
    }
    return latest;
  };
  if (c.action === "save") {
    return transaction(async () => {
      const { state, revision } = await checked();
      if (state.execution) throw new PlatformOpsError("已有执行回执，报告已锁定。请重新演练。");
      validateDraft(state.task, c.draft);
      if (JSON.stringify(state.draft) === JSON.stringify(c.draft)) return publicState(state);
      const { approvedAt: _, ...editable } = state;
      return await save({ ...editable, draft: c.draft, revision: state.revision + 1, status: "draft" }, revision);
    });
  }
  const task = (await checked()).state.task;
  if (!task) throw new PlatformOpsError("自由分析不执行变更，请从平台待办进入演练。");
  if (c.action === "confirm") {
    return transaction(async () => {
      const { state, revision } = await checked();
      if (state.approvedAt) return publicState(state);
      validateDraft(task, state.draft);
      return await save({ ...state, status: "confirmed", approvedAt: now() }, revision);
    });
  }
  if (c.action === "replay") {
    return transaction(async () => {
      const { state, revision } = await checked();
      if (!state.execution || !state.setting) throw new PlatformOpsError("请先执行模拟操作。");
      if (state.outcome) return publicState(state);
      return await save({ ...state, status: "reviewed", outcome: replayOps(task, state.setting) }, revision);
    });
  }

  const approved = async () => {
    const latest = await checked();
    if (!latest.state.approvedAt || !latest.state.setting) throw new PlatformOpsError("请先确认当前版本。");
    return latest;
  };
  const prior = (await approved()).state;
  if (prior.execution) return publicState(prior);
  if (c.action !== "execute") throw new PlatformOpsError("未知的演练操作。", 400);
  const model = await resolveModel(c.modelProfileId);
  const tool = playbooks[task];
  await callTool(model, tool.name, `按已确认报告${tool.action}并回读结果。`, toolId => transaction(async () => {
    const { state, revision } = await approved();
    if (state.execution) return state.execution;
    const setting = state.draft.change;
    await save({
      ...state, status: "executed", setting,
      execution: { toolId, toolName: tool.name, before: state.setting!, after: setting, at: now(), model: model.model_name }
    }, revision);
    const result = (await checked()).state;
    if (result.setting !== setting || result.execution?.after !== setting) throw new PlatformOpsError("模拟变更回读失败，请重试。", 502);
    return result.execution;
  }));
  return publicState((await checked()).state);
}
