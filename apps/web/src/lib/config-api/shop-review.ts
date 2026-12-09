export type ShopReviewSourceKind = "shop" | "product" | "note";

export type ShopReviewSource = {
  kind: ShopReviewSourceKind;
  filename: string;
  sheet?: string;
  startDate: string;
  endDate: string;
  rowCount: number;
  metrics: string[];
  missingMetrics: string[];
};

export type ShopReviewReport = { id: string; title: string; filename: string; html: string };

export type ShopReviewDraft = {
  target: string;
  action: string;
  owner: string;
  dueDate: string;
  metric: string;
};

type ReviewPeriod = { startDate: string; endDate: string };
type RectificationExecution = { note: string; recordedAt: string; recordedBy: string };
type RectificationStatus = "pending" | "recorded";

type XhsRectificationContext = {
  taskId: string;
  sessionId: string;
  reportId: string;
  storeName: string;
  productKey: string;
  target: string;
  targetScope: "product" | "shop" | "unverified";
  productName?: string;
  sku?: string;
  createdAt: string;
  evidence?: {
    baseline: ReviewPeriod;
    comparison: ReviewPeriod;
    summary: string;
    diagnosis: string;
    shopSales: Array<{ key: "paidUnits" | "paidOrders"; baseline: number | null; current: number | null }>;
    shopConversion?: { baseline: number | null; current: number | null };
    productSales?: { key: "paidUnits" | "paidOrders"; baseline: number; current: number };
  };
};

export type XhsRectificationRecord = XhsRectificationContext & (
  | {
    simulation?: false;
    draft: ShopReviewDraft;
    createdBy: string;
    status: RectificationStatus;
    execution?: RectificationExecution;
  }
  | {
    simulation: true;
    draft: Pick<ShopReviewDraft, "target" | "action" | "metric"> & { replacementCreative: string };
    approvedAt?: string;
    createdBy?: string;
    status: "pending" | "executed";
    execution?: {
      beforeCreative: string;
      afterCreative: string;
      executedAt: string;
      profileName: string;
      toolCallId: string;
    };
  }
);

export type ShopReviewAnalysis = {
  baseline: ReviewPeriod;
  comparison: ReviewPeriod;
  signal: "decline" | "normal" | "insufficient";
  metrics: Array<{
    key: string;
    label: string;
    unit: string;
    source: "shop" | "note";
    baseline: number | null;
    current: number | null;
    changePercent: number | null;
  }>;
  products: Array<{ sku: string; name: string; baseline: number; current: number; delta: number }>;
  summary: string;
  diagnosis: string;
  missingEvidence: string[];
};

export type ShopReviewState = {
  stage: "imported" | "analyzed" | "report_ready" | "confirmed";
  importId: string;
  storeName: string;
  sources: ShopReviewSource[];
  analysis?: ShopReviewAnalysis;
  report?: ShopReviewReport;
  reportAcceptance?: { reportId: string; confirmedBy: string; confirmedAt: string };
  rectificationRequest?: { id: string; reportId: string; revision: number; text: string; requestedAt: string };
  rectificationTask?: {
    id: string;
    status: RectificationStatus;
    reportId: string;
    revision: number;
    requestId: string;
    draft: ShopReviewDraft;
    createdBy: string;
    createdAt: string;
    execution?: RectificationExecution;
  };
  action?: {
    revision: number;
    draft: ShopReviewDraft;
    confirmation?: { confirmedBy: string; confirmedAt: string };
  };
};

export type ShopReviewResponse = { state: ShopReviewState | null };

export type ShopReviewCommand =
  | { action: "analyze" | "generate_report"; importId: string }
  | { action: "save_action"; reportId: string; revision: number; draft: ShopReviewDraft }
  | { action: "accept_report"; reportId: string }
  | { action: "request_rectification"; reportId: string; revision: number; text: string }
  | { action: "confirm_rectification"; reportId: string; revision: number; requestId: string };
