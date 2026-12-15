import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { MetadataStore } from "@datafoundry/metadata";
import {
  analyzeShopReview,
  compareProductSales,
  parseShopReviewSource,
  ShopReviewDataError,
  validateShopReviewSources,
  type ShopReviewAnalysis,
  type ShopReviewColumn,
  type ShopReviewSource,
  type ShopReviewSourceSummary
} from "./shop-review-data.js";
import { SHOP_REVIEW_DEMO_KIND, type getShopReviewDemo } from "./shop-review-demo.js";
import { renderShopReviewReport, withShopReviewActionLayout } from "./shop-review-report.js";
import { readMultipartFiles } from "./upload-parser.js";

type WorkspaceScope = { userId: string; workspaceId: string };
type ReviewScope = WorkspaceScope & { sessionId: string };
type ActionDraft = { target: string; action: string; owner: string; dueDate: string; metric: string };
type ActionConfirmation = { confirmedBy: string; confirmedAt: string };
type ReviewAction = { revision: number; draft: ActionDraft; confirmation?: ActionConfirmation };
type ReviewReport = { id: string; title: string; filename: string; html: string };
type ReportAcceptance = ActionConfirmation & { reportId: string };
type RectificationRequest = { id: string; reportId: string; revision: number; text: string; requestedAt: string };
type RectificationExecution = { note: string; recordedAt: string; recordedBy: string };
type RectificationTask = {
  id: string;
  reportId: string;
  revision: number;
  requestId?: string;
  draft: ActionDraft;
  createdBy: string;
  createdAt: string;
} & ({ status: "pending"; execution?: never } | { status: "recorded"; execution: RectificationExecution });

type ReviewState = {
  stage: "imported" | "analyzed" | "report_ready" | "confirmed";
  importId: string;
  storeName: string;
  sources: ShopReviewSourceSummary[];
  analysis?: ShopReviewAnalysis;
  report?: ReviewReport;
  action?: ReviewAction;
  reportAcceptance?: ReportAcceptance;
  rectificationRequest?: RectificationRequest;
  rectificationTask?: RectificationTask;
};

type StoredReview = ReviewState & { normalizedSources: ShopReviewSource[] };
type StoredDemoReview = NonNullable<Awaited<ReturnType<typeof getShopReviewDemo>>> & { analysis: ShopReviewAnalysis };
type ReviewImport = { storeName: string; sources: ShopReviewSource[] };
type ReviewCommand =
  | { action: "analyze" | "generate_report"; importId: string }
  | { action: "accept_report"; reportId: string }
  | { action: "save_action"; reportId: string; revision: number; draft: ActionDraft }
  | { action: "request_rectification"; reportId: string; revision: number; text: string }
  | { action: "confirm_rectification"; reportId: string; revision: number; requestId: string }
  | { action: "confirm_action"; reportId: string; revision: number };
type Transition = { state: ReviewState } | { conflict: string };

const FILE_FIELDS = { shopFile: "shop", productFile: "product", noteFile: "note" } as const;
const REVIEW_UPLOAD_BYTES = 25 * 1024 * 1024;
const fieldKeys = ["target", "action", "owner", "dueDate", "metric"] as const;

function resourceScope(scope: WorkspaceScope) {
  return { kind: "xhs-shop-review" as const, user_id: scope.userId, workspace_id: scope.workspaceId };
}

function resourceKey(scope: ReviewScope) {
  return { ...resourceScope(scope), id: scope.sessionId };
}

function exposeState(stored: StoredReview): ReviewState {
  const { normalizedSources, ...state } = stored;
  return state.report ? { ...state, report: withShopReviewActionLayout(state.report) } : state;
}

function objectValue(input: unknown): Record<string, unknown> | undefined {
  return typeof input === "object" && input !== null && !Array.isArray(input)
    ? input as Record<string, unknown>
    : undefined;
}

function textValue(input: unknown): string | undefined {
  return typeof input === "string" ? input.trim() || undefined : undefined;
}

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) return false;
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
}

function importMapping(value: string | undefined): Partial<Record<ShopReviewColumn, string>> | undefined {
  if (!value) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new ShopReviewDataError("字段映射格式不正确。");
  }
  const mapping = objectValue(parsed);
  if (!mapping || Object.values(mapping).some((header) => typeof header !== "string")) {
    throw new ShopReviewDataError("字段映射格式不正确。");
  }
  return mapping as Partial<Record<ShopReviewColumn, string>>;
}

/** Parse in bounded memory and pass only mapped, normalized values to persistence. */
export async function readShopReviewImport(request: IncomingMessage): Promise<ReviewImport> {
  const { fields, files } = await readMultipartFiles(request, { maxFiles: 3, maxFileBytes: REVIEW_UPLOAD_BYTES }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "UPLOAD_FILE_COUNT_EXCEEDED") {
      throw new ShopReviewDataError("请分别选择一份店铺、商品或笔记报表，最多上传三个文件。");
    }
    if (error instanceof Error && ["UPLOAD_FILE_TOO_LARGE", "UPLOAD_TOTAL_TOO_LARGE"].includes(error.message)) {
      throw new ShopReviewDataError("每份报表最多 25 MB。可缩小日期范围后重新导出。");
    }
    throw error;
  });
  const storeName = textValue(fields.storeName);
  if (fields.action !== "import" || !storeName || storeName.length > 100) {
    throw new ShopReviewDataError("请填写 100 字以内的店铺名称，并选择经营报表。");
  }

  const seen = new Set<string>();
  const sources = [];
  for (const file of files) {
    const name = file.fieldName as keyof typeof FILE_FIELDS;
    const kind = Object.hasOwn(FILE_FIELDS, name) ? FILE_FIELDS[name] : undefined;
    if (!kind || seen.has(kind)) throw new ShopReviewDataError("每种报表只能选择一个文件。");
    seen.add(kind);
    const sheet = textValue(fields[`${kind}Sheet`]);
    const mapping = importMapping(fields[`${kind}Mapping`]);
    sources.push(await parseShopReviewSource({
      kind,
      filename: file.filename,
      buffer: file.content,
      ...(sheet ? { sheet } : {}),
      ...(mapping ? { mapping } : {})
    }));
  }
  validateShopReviewSources(sources);
  if (sources.some(({ summary }) => summary.storeName && summary.storeName !== storeName)) {
    throw new ShopReviewDataError("填写的店铺名称和报表中的店铺名称不同，请核对后重新导入。");
  }
  return { storeName, sources };
}

export function parseShopReviewCommand(body: Record<string, unknown>): ReviewCommand {
  const action = body.action;
  if (action === "analyze" || action === "generate_report") {
    const importId = textValue(body.importId);
    if (importId) return { action, importId };
  }
  const reportId = textValue(body.reportId);
  const revision = body.revision;
  if (reportId) {
    if (action === "accept_report") return { action, reportId };
    if (typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0) {
      if (action === "confirm_action") return { action, reportId, revision };
      if (action === "request_rectification") {
        const text = textValue(body.text);
        if (!text || text.length > 500) throw new ShopReviewDataError("请输入 500 字以内的整改请求。");
        return { action, reportId, revision, text };
      }
      if (action === "confirm_rectification") {
        const requestId = textValue(body.requestId);
        if (requestId) return { action, reportId, revision, requestId };
      }
      if (action === "save_action") {
        const values = objectValue(body.draft);
        const target = textValue(values?.target);
        const actionText = textValue(values?.action);
        const owner = textValue(values?.owner);
        const dueDate = textValue(values?.dueDate);
        const metric = textValue(values?.metric);
        if (!target || !actionText || !owner || !dueDate || !metric || !validDate(dueDate)
          || target.length > 300 || owner.length > 100 || actionText.length > 2_000 || metric.length > 300) {
          throw new ShopReviewDataError("请完整填写改动对象、具体动作、负责人、截止日期和观察指标。");
        }
        return { action, reportId, revision, draft: { target, action: actionText, owner, dueDate, metric } };
      }
    }
  }
  throw new ShopReviewDataError("复盘操作或版本标识无效，请刷新会话后重试。");
}

export async function getShopReview(metadata: MetadataStore, scope: ReviewScope): Promise<ReviewState | null> {
  const resource = await metadata.configResources.find(resourceKey(scope));
  return resource ? exposeState(resource.payload as StoredReview) : null;
}

function legacyRectificationTask(review: ReviewState): RectificationTask | undefined {
  if (review.stage !== "confirmed" || !review.report || !review.action?.confirmation) return undefined;
  return {
    id: `legacy-${review.report.id}`,
    status: "pending",
    reportId: review.report.id,
    revision: review.action.revision,
    draft: review.action.draft,
    createdBy: review.action.confirmation.confirmedBy,
    createdAt: review.action.confirmation.confirmedAt
  };
}

function readRectificationTarget(review: StoredReview, target: string) {
  if (target === review.storeName || target === "店铺") return { targetScope: "shop" as const };
  const rows = review.normalizedSources?.find(({ summary }) => summary.kind === "product")?.rows ?? [];
  const candidates = new Set(rows.flatMap(({ sku, productName }) => sku && (sku === target || productName === target) ? [sku] : []));
  const sku = candidates.values().next().value;
  if (candidates.size !== 1 || !sku) return { targetScope: "unverified" as const };
  const productRows = rows.filter((row) => row.sku === sku);
  const productName = productRows.reduce<string | undefined>((lastName, row) => row.productName ?? lastName, undefined);
  const analysis = review.analysis;
  const productSales = analysis && compareProductSales(productRows, analysis.primaryMetric, analysis.baseline, analysis.comparison);
  return { targetScope: "product" as const, sku, productName, productSales };
}

function rectificationRecord(sessionId: string, review: StoredReview, task: RectificationTask) {
  const target = task.draft.target;
  const { targetScope, sku, productName, productSales } = readRectificationTarget(review, target);
  const analysis = review.analysis;
  const shopConversion = analysis?.metrics.find(({ key, source }) => source === "shop" && key === "conversion");
  return {
    taskId: task.id,
    sessionId,
    reportId: task.reportId,
    storeName: review.storeName,
    productKey: JSON.stringify([review.storeName, targetScope, sku ?? (targetScope === "shop" ? review.storeName : target)]),
    target,
    targetScope,
    ...(sku ? { sku } : {}),
    ...(productName ? { productName } : {}),
    draft: task.draft,
    createdBy: task.createdBy,
    createdAt: task.createdAt,
    status: task.status,
    ...(task.execution ? { execution: task.execution } : {}),
    ...(analysis ? {
      evidence: {
        baseline: analysis.baseline,
        comparison: analysis.comparison,
        summary: analysis.summary,
        diagnosis: analysis.diagnosis,
        shopSales: analysis.metrics.flatMap(({ key, source, baseline, current }) =>
          source === "shop" && (key === "paidUnits" || key === "paidOrders") ? [{ key, baseline, current }] : []),
        ...(shopConversion ? { shopConversion: { baseline: shopConversion.baseline, current: shopConversion.current } } : {}),
        ...(productSales ? { productSales } : {})
      }
    } : {})
  };
}

export async function listXhsRectifications(metadata: MetadataStore, scope: WorkspaceScope) {
  const key = resourceScope(scope);
  const manual = (await metadata.configResources.list(key)).flatMap((resource) => {
    const review = resource.payload as StoredReview;
    const task = review.rectificationTask ?? legacyRectificationTask(review);
    return task ? [rectificationRecord(resource.id, review, task)] : [];
  });
  const demo = (await metadata.configResources.list({ ...key, kind: SHOP_REVIEW_DEMO_KIND })).flatMap((resource) => {
    const review = resource.payload as StoredDemoReview;
    if (review.approvedRevision !== review.report.revision) return [];
    return [demoRectificationRecord(resource.id, resource.created_at, review)];
  });
  return [...manual, ...demo];
}

function demoRectificationRecord(sessionId: string, reportCreatedAt: string, review: StoredDemoReview) {
  const { analysis, draft, inspection, report, approvedAt, approvedBy, execution } = review;
  const product = analysis.products[0];
  const target = product?.name ?? inspection.storeName;
  const targetScope = product ? "product" as const : "shop" as const;
  const shopConversion = analysis.metrics.find(({ key, source }) => key === "conversion" && source === "shop");
  return {
    taskId: report.id,
    sessionId,
    reportId: report.id,
    simulation: true as const,
    storeName: inspection.storeName,
    productKey: JSON.stringify(["simulation", inspection.storeName, targetScope, product?.sku ?? target]),
    target,
    targetScope,
    ...(product ? { sku: product.sku, productName: product.name } : {}),
    draft: { target, action: draft.action, replacementCreative: draft.replacementCreative, metric: "支付转化率" },
    createdAt: approvedAt ?? reportCreatedAt,
    ...(approvedAt ? { approvedAt } : {}),
    ...(approvedBy ? { createdBy: approvedBy } : {}),
    status: execution ? "executed" as const : "pending" as const,
    ...(execution ? { execution } : {}),
    evidence: {
      baseline: inspection.baseline,
      comparison: inspection.comparison,
      summary: inspection.summary,
      diagnosis: draft.diagnosis,
      shopSales: [{ key: analysis.primaryMetric, baseline: inspection.sales.baseline, current: inspection.sales.current }],
      ...(shopConversion ? { shopConversion: { baseline: shopConversion.baseline, current: shopConversion.current } } : {}),
      ...(product ? { productSales: { key: analysis.primaryMetric, baseline: product.baseline, current: product.current } } : {})
    }
  };
}

/** Run inside the configuration transaction to serialize capture of an execution receipt. */
export async function recordXhsRectification(metadata: MetadataStore, scope: WorkspaceScope, taskId: string, note: string) {
  const key = resourceScope(scope);
  for (const resource of await metadata.configResources.list(key)) {
    const review = resource.payload as StoredReview;
    const task = review.rectificationTask ?? legacyRectificationTask(review);
    if (task?.id !== taskId) continue;
    if (task.execution) {
      if (task.execution.note !== note) return { conflict: true } as const;
      return { record: rectificationRecord(resource.id, review, task) };
    }
    const recorded: RectificationTask = {
      ...task,
      status: "recorded",
      execution: { note, recordedBy: await getActorName(metadata, scope.userId), recordedAt: new Date().toISOString() }
    };
    await metadata.configResources.upsert({
      ...key, id: resource.id, name: resource.name,
      payload: { ...review, rectificationTask: recorded }, expected_revision: resource.revision
    });
    return { record: rectificationRecord(resource.id, review, recorded) };
  }
  return undefined;
}

/** Run inside the configuration transaction to keep all transitions atomic. */
export async function advanceShopReview(
  metadata: MetadataStore,
  scope: ReviewScope,
  command: ReviewCommand | { action: "import"; input: ReviewImport }
): Promise<Transition> {
  const key = resourceKey(scope);
  const resource = await metadata.configResources.find(key);
  const current = resource?.payload as StoredReview | undefined;
  const sessionKey = { user_id: scope.userId, session_id: scope.sessionId };
  const save = async (state: StoredReview): Promise<Transition> => {
    await metadata.configResources.upsert({
      ...key,
      name: `${state.storeName} · 店铺复盘`,
      payload: state,
      ...(resource ? { expected_revision: resource.revision } : {})
    });
    await metadata.sessions.touchLastMessage(sessionKey);
    return { state: exposeState(state) };
  };

  if (command.action === "import") {
    if (current?.reportAcceptance || current?.stage === "confirmed") {
      return { conflict: "本次复盘已确认。请新建对话开展下一次复盘。" };
    }
    if (!await metadata.sessions.find(sessionKey)) {
      await metadata.sessions.create({ id: scope.sessionId, user_id: scope.userId, title: `${command.input.storeName} · 店铺复盘`, title_source: "fallback" });
    }
    return await save({
      stage: "imported",
      importId: randomUUID(),
      storeName: command.input.storeName,
      sources: command.input.sources.map((source) => source.summary),
      normalizedSources: command.input.sources
    });
  }

  if (!current) return { conflict: "请先导入店铺报表。" };
  if (command.action === "analyze" || command.action === "generate_report") {
    if (command.importId !== current.importId) return { conflict: "店铺报表已更新，请核对本次导入。" };
    if (command.action === "analyze") {
      if (current.analysis) return { state: exposeState(current) };
      return await save({ ...current, stage: "analyzed", analysis: analyzeShopReview({ sources: current.normalizedSources }) });
    }
    if (current.report) return { state: exposeState(current) };
    if (!current.analysis) return { conflict: "请先确认导入数据并完成诊断。" };
    const owner = await getActorName(metadata, scope.userId);
    const recommendation = current.analysis.recommendation;
    const draft: ActionDraft = {
      ...recommendation,
      target: recommendation.target === "店铺" ? current.storeName : recommendation.target,
      owner,
      dueDate: nextReviewDate()
    };
    return await save({
      ...current,
      stage: "report_ready",
      report: {
        id: randomUUID(),
        title: `${current.storeName} · 店铺复盘报告`,
        filename: `datalab-shop-review-${current.analysis.comparison.endDate}.html`,
        html: renderShopReviewReport({ storeName: current.storeName, sources: current.sources, analysis: current.analysis, action: draft })
      },
      action: { revision: 1, draft }
    });
  }

  if (!("reportId" in command) || !current.report || !current.action || command.reportId !== current.report.id) {
    return { conflict: "复盘报告不存在或已更新，请重新打开本次报告。" };
  }
  if (command.action === "accept_report") {
    if (current.reportAcceptance) return { state: exposeState(current) };
    return await save({
      ...current,
      reportAcceptance: {
        reportId: current.report.id,
        confirmedBy: await getActorName(metadata, scope.userId),
        confirmedAt: new Date().toISOString()
      }
    });
  }
  if (command.revision !== current.action.revision) {
    return { conflict: "行动草稿已更新，请核对最新版本。" };
  }
  // Earlier clients may retry an already confirmed action. New actions require a rectification request.
  if (command.action === "confirm_action") {
    return current.action.confirmation
      ? { state: exposeState(current) }
      : { conflict: "请先确认报告，再在对话中发起并确认整改。" };
  }
  if (current.reportAcceptance?.reportId !== current.report.id) {
    return { conflict: "请先确认本次复盘报告。" };
  }
  if (command.action === "save_action") {
    if (current.action.confirmation) return { conflict: "行动已经确认。" };
    const existingDraft = current.action.draft;
    if (fieldKeys.every((key) => existingDraft[key] === command.draft[key])) return { state: exposeState(current) };
    const { rectificationRequest: _invalidatedRequest, ...state } = current;
    return await save({ ...state, action: { revision: current.action.revision + 1, draft: command.draft } });
  }
  if (command.action === "request_rectification") {
    if (current.rectificationRequest) return { state: exposeState(current) };
    return await save({
      ...current,
      rectificationRequest: {
        id: randomUUID(),
        reportId: command.reportId,
        revision: command.revision,
        text: command.text,
        requestedAt: new Date().toISOString()
      }
    });
  }
  const request = current.rectificationRequest;
  if (request?.id !== command.requestId || request.reportId !== command.reportId || request.revision !== command.revision) {
    return { conflict: "请在对话中发起本版整改，再确认创建任务。" };
  }
  if (current.rectificationTask) return { state: exposeState(current) };
  const createdBy = await getActorName(metadata, scope.userId);
  const createdAt = new Date().toISOString();
  const legacyTask = legacyRectificationTask(current);
  return await save({
    ...current,
    stage: "confirmed",
    action: {
      ...current.action,
      confirmation: current.action.confirmation ?? { confirmedBy: createdBy, confirmedAt: createdAt }
    },
    rectificationTask: {
      id: legacyTask?.id ?? randomUUID(),
      status: "pending",
      reportId: request.reportId,
      revision: request.revision,
      requestId: request.id,
      draft: current.action.draft,
      createdBy: legacyTask?.createdBy ?? createdBy,
      createdAt: legacyTask?.createdAt ?? createdAt
    }
  });
}

async function getActorName(metadata: MetadataStore, userId: string): Promise<string> {
  return (await metadata.users.getById({ user_id: userId })).display_name?.trim() || userId;
}

function nextReviewDate(): string {
  const oneWeekLater = Date.now() + 7 * 24 * 60 * 60 * 1_000;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(oneWeekLater);
}
