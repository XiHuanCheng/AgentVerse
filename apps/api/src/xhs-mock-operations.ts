import { randomUUID } from "node:crypto";
import type { MetadataStore } from "@datafoundry/metadata";
import { renderXhsMockReport, type XhsMockReportSnapshot } from "./xhs-mock-report.js";

type Metrics = { sales: number; views: number; likes: number; shares: number };
type ActionName = "start" | "confirm_report" | "execute" | "replay";
type Review = { periodLabel: string; summary: string; metrics: Metrics };
type MockOperationsState = {
  status: "report_ready" | "report_confirmed" | "executed" | "reviewed";
  report: { id: string; title: string; storeName: string; summary: string; filename: string; html: string; current: Metrics };
  strategy: { productName: string; planName: string; beforeCreative: string; afterCreative: string };
  plan: { currentCreative: string };
  confirmedAt?: string;
  execution?: { id: string; executedAt: string; currentCreative: string };
  review?: Review;
};

type StoredOperations = MockOperationsState & { nextWeek: Review };
type ResourceScope = { userId: string; workspaceId: string; sessionId: string };
type Transition = { state: MockOperationsState } | { conflict: string };

const STORE_NAME = "山径日用店（模拟）";
const BEFORE_CREATIVE = "笔记 A · 通勤包开箱";
const AFTER_CREATIVE = "笔记 B · 通勤装载实测";
const PERIODS = ["2026-09-07 至 2026-09-13", "2026-09-14 至 2026-09-20", "2026-09-21 至 2026-09-27"] as const;
const DAY_PROPORTIONS = [12, 13, 14, 13, 15, 17, 16];
const ZERO_METRICS: Metrics = { sales: 0, views: 0, likes: 0, shares: 0 };
const SALES_DROP_PERCENT = 10;
const ENGAGEMENT_DROP_PERCENT = 20;
const MIN_WEEKLY_VIEWS = 500;

const PRODUCTS = [
  {
    productName: "轻量通勤包",
    previous: { sales: 100, views: 5_000, likes: 400, shares: 100 },
    current: { sales: 80, views: 5_000, likes: 250, shares: 50 },
    next: { sales: 96, views: 5_200, likes: 364, shares: 83 }
  },
  {
    productName: "随行保温杯",
    previous: { sales: 124, views: 7_100, likes: 426, shares: 142 },
    current: { sales: 130, views: 7_200, likes: 459, shares: 150 },
    next: { sales: 134, views: 7_310, likes: 468, shares: 152 }
  },
  {
    productName: "便携收纳袋",
    previous: { sales: 13, views: 180, likes: 18, shares: 4 },
    current: { sales: 12, views: 160, likes: 10, shares: 1 },
    next: { sales: 14, views: 182, likes: 14, shares: 3 }
  }
];

function addMetrics(first: Metrics, second: Metrics): Metrics {
  return {
    sales: first.sales + second.sales,
    views: first.views + second.views,
    likes: first.likes + second.likes,
    shares: first.shares + second.shares
  };
}

function splitWeek(total: Metrics): Metrics[] {
  let through = 0;
  return DAY_PROPORTIONS.map((weight) => {
    const start = through;
    through += weight;
    const portion = (value: number) => Math.floor(value * through / 100) - Math.floor(value * start / 100);
    return {
      sales: portion(total.sales),
      views: portion(total.views),
      likes: portion(total.likes),
      shares: portion(total.shares)
    };
  });
}

function productSignal(previous: Metrics, current: Metrics): "flagged" | "normal" | "insufficient" {
  const salesDeclined = previous.sales > 0 && current.sales * 100 <= previous.sales * (100 - SALES_DROP_PERCENT);
  const hasEnoughViews = previous.views >= MIN_WEEKLY_VIEWS && current.views >= MIN_WEEKLY_VIEWS;
  const engagementDeclined = (earlierCount: number, laterCount: number) =>
    earlierCount > 0 && laterCount * previous.views * 100 <= earlierCount * current.views * (100 - ENGAGEMENT_DROP_PERCENT);
  if (salesDeclined || (hasEnoughViews && (
    engagementDeclined(previous.likes, current.likes) || engagementDeclined(previous.shares, current.shares)
  ))) return "flagged";
  return hasEnoughViews ? "normal" : "insufficient";
}

const rate = (count: number, views: number) => `${Number((100 * count / views).toFixed(1))}%`;

function buildOperations(): StoredOperations {
  const rows = PRODUCTS.map((product) => ({
    productName: product.productName,
    previous: splitWeek(product.previous),
    current: splitWeek(product.current),
    next: splitWeek(product.next)
  }));
  const products = rows.map((product) => {
    const previous = product.previous.reduce(addMetrics, ZERO_METRICS);
    const current = product.current.reduce(addMetrics, ZERO_METRICS);
    return { productName: product.productName, previous, current, signal: productSignal(previous, current) };
  });
  const flagged = products.find((product) => product.signal === "flagged");
  const replayRows = rows.find((product) => product.productName === flagged?.productName)?.next;
  if (!flagged || !replayRows) throw new Error("The mock operations fixture must have a flagged product and a replay week.");

  const { previous, current, productName } = flagged;
  const summary = `${productName}是本周的主要异常商品。已支付件数从 ${previous.sales} 降至 ${current.sales}，` +
    `点赞率从 ${rate(previous.likes, previous.views)} 降至 ${rate(current.likes, current.views)}，` +
    `转发率从 ${rate(previous.shares, previous.views)} 降至 ${rate(current.shares, current.views)}。`;
  const strategy = { productName, planName: "通勤包模拟投流计划", beforeCreative: BEFORE_CREATIVE, afterCreative: AFTER_CREATIVE };
  const snapshot: XhsMockReportSnapshot = {
    storeName: STORE_NAME,
    baselineLabel: PERIODS[0],
    comparisonLabel: PERIODS[1],
    products,
    dailySales: {
      previous: DAY_PROPORTIONS.map((_, day) => rows.reduce((total, product) => total + (product.previous[day]?.sales ?? 0), 0)),
      current: DAY_PROPORTIONS.map((_, day) => rows.reduce((total, product) => total + (product.current[day]?.sales ?? 0), 0))
    },
    diagnosis: `${summary} 阅读量持平，互动同步走弱。建议用更具体的通勤装载场景替换开箱素材，再观察下一整周。`,
    rulesLabel: `销量环比下降至少 ${SALES_DROP_PERCENT}% 时预警。两周各满 ${MIN_WEEKLY_VIEWS} 次阅读时，` +
      `点赞率或转发率相对下降至少 ${ENGAGEMENT_DROP_PERCENT}% 也会触发预警。`,
    strategy: { productName, previousNote: BEFORE_CREATIVE, nextNote: AFTER_CREATIVE }
  };
  const next = replayRows.reduce(addMetrics, ZERO_METRICS);

  return {
    status: "report_ready",
    report: {
      id: randomUUID(),
      title: "店铺周度监控报告",
      storeName: STORE_NAME,
      summary,
      filename: "datalab-mock-operations-report.html",
      html: renderXhsMockReport(snapshot),
      current
    },
    strategy,
    plan: { currentCreative: BEFORE_CREATIVE },
    nextWeek: {
      periodLabel: PERIODS[2],
      summary: `${productName}在模拟回放周售出 ${next.sales} 件，较预警周增加 ${next.sales - current.sales} 件。` +
        `点赞率回升至 ${rate(next.likes, next.views)}，转发率回升至 ${rate(next.shares, next.views)}。这组固定数据用于比较调整前后的指标。`,
      metrics: next
    }
  };
}

function resourceKey(scope: ResourceScope) {
  return { kind: "xhs-mock-operations" as const, id: scope.sessionId, user_id: scope.userId, workspace_id: scope.workspaceId };
}

function publicState(stored: StoredOperations): MockOperationsState {
  const { nextWeek, ...state } = stored;
  return state;
}

export function isMockOperationsAction(value: unknown): value is ActionName {
  return value === "start" || value === "confirm_report" || value === "execute" || value === "replay";
}

export async function getMockOperations(metadata: MetadataStore, scope: ResourceScope): Promise<MockOperationsState | null> {
  const resource = await metadata.configResources.find(resourceKey(scope));
  return resource ? publicState(resource.payload as StoredOperations) : null;
}

/** Run inside the configuration transaction so session creation and each state change commit together. */
export async function advanceMockOperations(
  metadata: MetadataStore,
  scope: ResourceScope,
  action: ActionName,
  reportId?: string
): Promise<Transition> {
  const key = resourceKey(scope);
  const resource = await metadata.configResources.find(key);
  const current = resource?.payload as StoredOperations | undefined;
  const sessionKey = { user_id: scope.userId, session_id: scope.sessionId };
  const save = async (state: StoredOperations): Promise<Transition> => {
    await metadata.configResources.upsert({
      ...key,
      name: "模拟店铺周度监控",
      payload: state,
      ...(resource ? { expected_revision: resource.revision } : {})
    });
    await metadata.sessions.touchLastMessage(sessionKey);
    return { state: publicState(state) };
  };

  if (action === "start") {
    if (current) return { state: publicState(current) };
    if (!await metadata.sessions.find(sessionKey)) {
      await metadata.sessions.create({ id: scope.sessionId, user_id: scope.userId, title: "模拟店铺周度监控", title_source: "fallback" });
    }
    return await save(buildOperations());
  }
  if (!current || current.report.id !== reportId) return { conflict: "报告不存在或已更新，请重新打开本次模拟监控。" };

  if (action === "confirm_report") {
    return current.status === "report_ready"
      ? await save({ ...current, status: "report_confirmed", confirmedAt: new Date().toISOString() })
      : { state: publicState(current) };
  }
  if (action === "execute") {
    if (current.execution) return { state: publicState(current) };
    if (current.status !== "report_confirmed") return { conflict: "请先确认使用本次报告。" };
    const plan = { currentCreative: current.strategy.afterCreative };
    return await save({
      ...current,
      status: "executed",
      plan,
      execution: { id: randomUUID(), executedAt: new Date().toISOString(), currentCreative: plan.currentCreative }
    });
  }
  if (current.review) return { state: publicState(current) };
  if (current.status !== "executed") return { conflict: "请先执行本次模拟投流策略。" };
  return await save({ ...current, status: "reviewed", review: current.nextWeek });
}
