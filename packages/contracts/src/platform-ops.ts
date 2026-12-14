/** Shared read models for the isolated Ruihe operations simulation. No customer data. */
export type OpsPlatform = "amazon" | "tiktok" | "temu" | "shopify";
export type OpsView = "overview" | OpsPlatform;
export type OpsFilter = {
  days: 7 | 14 | 30 | 90;
  platform?: OpsPlatform;
  country?: string;
  shopId?: string;
  productId?: string;
  category?: string;
  channel?: string;
  audience?: string;
};
export type OpsShop = { id: string; platform: OpsPlatform; name: string; country: string; currency: string; usdRate: number };
export type OpsProduct = { id: string; name: string; category: string; spec: string };
/** Money is in the stated currency. Rates are percentages (12 means 12%). */
export type OpsMetrics = {
  revenue: number; orders: number; visitors: number; conversion: number; margin: number; profit: number;
  refunds: number; refundRate: number; stockAlerts: number; adSpend: number; acos: number; roas: number;
  impressions: number; clicks: number; ctr: number; stock: number; inbound: number; daysCover: number;
  views: number; completion: number; clickConversion: number; commission: number;
  dailyUnits: number; turnover: number; onTime: number; cac: number; aov: number; repeatRate: number;
  ltv: number; productViews: number; carts: number; checkouts: number; checkoutRate: number;
};
export type OpsRow = { id: string; name: string; detail?: string; productId?: string; metrics: OpsMetrics; previous?: OpsMetrics };
export type OpsAlert = {
  platform: OpsPlatform; shopId: string; productId: string; title: string; evidence: string;
  metric: keyof OpsMetrics; current: number; previous: number; recommendation: string;
};
export type OpsDashboard = {
  filter: OpsFilter; currency: string; startDate: string; endDate: string;
  shops: OpsShop[]; products: OpsProduct[]; channels: string[]; audiences: string[];
  totals: OpsMetrics; previous: OpsMetrics | null;
  trend: { date: string; metrics: OpsMetrics; previous: OpsMetrics | null }[];
  groups: Record<"platform" | "country" | "shop" | "product" | "category" | "channel" | "audience" |
    "keyword" | "creator" | "video" | "live" | "campaign" | "logistics" | "refund", OpsRow[]>;
  alerts: OpsAlert[];
};
export type OpsOutcome = { metric: string; before: string; after: string; status: "improved" | "stable" | "watch";
  summary: string; nextStep: string; trend: { date: string; value: number }[] };
export type OpsDraft = { diagnosis: string; action: string; change: string };
export type OpsRecord = {
  sessionId: string; title: string; view: OpsView; filter: OpsFilter; task?: OpsPlatform;
  updatedAt: string; revision: number; status: "draft" | "confirmed" | "executed" | "reviewed";
};
export type OpsTurn = {
  id: string; user: string; assistant: string; model: string; sentAt: string; repliedAt: string;
  tool?: { id: string; name: string; result: string };
};
export type OpsState = OpsRecord & {
  turns: OpsTurn[]; draft: OpsDraft; reportId: string;
  /** Snapshot retained with the report, independent of further dashboard filtering. */
  snapshot: OpsDashboard;
  approvedAt?: string;
  execution?: { toolId: string; toolName: string; before: string; after: string; at: string; model: string };
  outcome?: OpsOutcome;
};
type OpsVersion = { reportId: string; revision: number };
export type OpsCommand =
  | { action: "start"; view: OpsView; filter: OpsFilter; task?: OpsPlatform; prompt: string; modelProfileId?: string }
  | { action: "chat"; messageId: string; text: string; modelProfileId?: string }
  | ({ action: "save"; draft: OpsDraft } & OpsVersion)
  | ({ action: "confirm" | "replay" } & OpsVersion)
  | ({ action: "execute"; modelProfileId?: string } & OpsVersion);
