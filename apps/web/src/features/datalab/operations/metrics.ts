import type { OpsDashboard, OpsFilter, OpsMetrics, OpsPlatform, OpsRow, OpsView } from "@datafoundry/contracts";

export type Metric = keyof OpsMetrics;
export type Group = keyof OpsDashboard["groups"];

export const platforms = {
  amazon: "Amazon",
  tiktok: "TikTok Shop",
  temu: "Temu",
  shopify: "Shopify",
} as const;
export const titles: Record<OpsView, string> = {
  ...platforms,
  overview: "经营总览",
  amazon: "亚马逊 Amazon",
  shopify: "Shopify 独立站",
};

export const fields: Record<Metric, string> = {
  revenue: "销售额", orders: "支付订单", visitors: "访客数", conversion: "转化率", margin: "毛利率", profit: "毛利",
  refunds: "退款订单", refundRate: "退款率", stockAlerts: "库存预警", adSpend: "广告花费", acos: "ACOS", roas: "ROAS",
  impressions: "展示量", clicks: "点击量", ctr: "点击率", stock: "可用库存", inbound: "在途库存", daysCover: "可售天数",
  views: "播放量", completion: "完播率", clickConversion: "点击成交率", commission: "佣金成本",
  dailyUnits: "日均销量", turnover: "库存周转", onTime: "履约及时率", cac: "获客成本", aov: "客单价", repeatRate: "复购订单占比",
  ltv: "客户生命周期价值", productViews: "商品浏览", carts: "加入购物车", checkouts: "发起结账", checkoutRate: "结账完成率",
};

export const groupNames: Record<Group, string> = {
  platform: "平台", country: "国家", shop: "店铺", category: "品类", product: "商品", channel: "渠道", audience: "人群",
  keyword: "搜索词", creator: "达人", video: "短视频", live: "直播", campaign: "活动", logistics: "物流", refund: "售后",
};

export const metricSets: Record<OpsView, Metric[]> = {
  overview: ["revenue", "orders", "conversion", "margin", "refundRate", "stockAlerts"],
  amazon: ["revenue", "adSpend", "acos", "roas", "ctr", "conversion"],
  tiktok: ["revenue", "views", "completion", "ctr", "clickConversion", "commission"],
  temu: ["dailyUnits", "turnover", "stockAlerts", "onTime", "refundRate", "profit"],
  shopify: ["visitors", "cac", "aov", "checkoutRate", "repeatRate", "ltv"],
};

export type DetailPage = {
  tab: string;
  group: Group;
  metrics: Metric[];
  question: string;
  funnel?: boolean;
};
export const pages: Record<OpsPlatform, DetailPage[]> = {
  amazon: [
    { tab: "商品表现", group: "product", metrics: ["revenue", "orders", "conversion", "profit", "refundRate", "daysCover"], question: "哪些商品销量贡献高，但毛利或库存存在风险？" },
    { tab: "广告分析", group: "campaign", metrics: ["adSpend", "acos", "roas", "impressions", "ctr", "conversion"], question: "对比广告活动的 ACOS 和 ROAS，解释花费和成交不匹配的原因。" },
    { tab: "搜索词", group: "keyword", metrics: ["adSpend", "clicks", "ctr", "orders", "acos", "roas"], question: "识别高花费、低成交的搜索词，分别给出调价或否定词建议。" },
    { tab: "库存", group: "product", metrics: ["stock", "inbound", "dailyUnits", "daysCover", "turnover", "stockAlerts"], question: "考虑在途库存，哪些商品需要优先补货？" },
  ],
  tiktok: [
    { tab: "短视频", group: "video", metrics: ["views", "completion", "clicks", "ctr", "clickConversion", "revenue"], question: "找出播放量高但订单少的短视频。分别比较完播率、商品点击率和点击成交率，给出分母和主要流失环节。结合可验证的素材信息提出同价对照实验，标出缺失的达人或商品关联。" },
    { tab: "达人合作", group: "creator", metrics: ["revenue", "orders", "commission", "clickConversion", "repeatRate", "views"], question: "按达人比较点击成交率、每单佣金、扣佣后毛利与复购订单占比。说明各自样本量和自营流量的处理，区分规模与效率，给出续约、缩量或暂停建议和一周复验门槛。" },
    { tab: "直播表现", group: "live", metrics: ["views", "clicks", "ctr", "orders", "clickConversion", "revenue"], question: "对比达人和自营直播的每千次播放成交额、点击率、点击成交率与每单佣金。找出哪个环节拉开差距，设计一次同品同价对照，说明需要补采的字段和判定标准。" },
    { tab: "商品转化", group: "product", metrics: ["clickConversion", "views", "clicks", "orders", "revenue", "commission"], question: "按商品拆解浏览、加购、结账、支付漏斗，用总量计算各环节转化率。结合退款率和毛利定位优先整改的 SKU，区分流量与成交效率问题，给出调整前后需核验的指标。" },
  ],
  temu: [
    { tab: "商品管理", group: "product", metrics: ["profit", "margin", "orders", "dailyUnits", "stock", "refundRate"], question: "哪些商品毛利贡献高？哪些畅销商品的退款率需要关注？" },
    { tab: "活动表现", group: "campaign", metrics: ["revenue", "orders", "dailyUnits", "conversion", "profit", "margin"], question: "哪些促销活动在带动销量的同时侵蚀了毛利？" },
    { tab: "库存补货", group: "product", metrics: ["daysCover", "stock", "inbound", "dailyUnits", "turnover", "stockAlerts"], question: "结合库存、在途和日均销量，提出具体的补货与调拨计划。" },
    { tab: "订单履约", group: "logistics", metrics: ["onTime", "orders", "refundRate", "revenue"], question: "哪些物流线路存在履约延迟？哪些订单应优先排查？" },
    { tab: "售后", group: "refund", metrics: ["refunds", "orders", "refundRate", "profit"], question: "归纳主要售后原因，给出降低退款的商品与履约改进建议。" },
  ],
  shopify: [
    { tab: "流量渠道", group: "channel", metrics: ["visitors", "cac", "conversion", "orders", "aov", "revenue"], question: "比较各渠道的获客成本、订单和客单价，建议后续投放方向。" },
    { tab: "转化漏斗", group: "product", metrics: ["checkoutRate", "visitors", "productViews", "carts", "checkouts", "orders"], funnel: true, question: "比较商品浏览、加购、发起结账和支付，流失最大的环节在哪里？" },
    { tab: "客户分群", group: "audience", metrics: ["ltv", "visitors", "orders", "aov", "repeatRate", "cac"], question: "比较各类客户的复购和长期价值，给出分群运营建议。" },
    { tab: "弃购分析", group: "logistics", metrics: ["checkoutRate", "carts", "checkouts", "orders", "onTime", "aov"], funnel: true, question: "不同配送方式的弃购表现有何差异？哪些大件商品应先检查运费展示？" },
    { tab: "营销活动", group: "campaign", metrics: ["revenue", "adSpend", "roas", "cac", "aov", "orders"], question: "按销售贡献、获客成本和广告回报评估活动效果。" },
  ],
};

const money = new Set<Metric>(["revenue", "profit", "adSpend", "commission", "aov", "cac", "ltv"]);
const percent = new Set<Metric>(["conversion", "margin", "refundRate", "acos", "ctr", "completion", "clickConversion", "onTime", "repeatRate", "checkoutRate"]);
const moneyMarks: Record<string, string> = { USD: "$", JPY: "¥", EUR: "€", GBP: "£", THB: "฿", VND: "₫" };

export function numberFor(key: Metric, value: number, currency: string, compact = false) {
  if (!Number.isFinite(value)) return "—";
  const symbol = money.has(key) ? moneyMarks[currency] ?? currency + " " : "";
  const suffix = percent.has(key) ? "%" : key === "daysCover" ? " 天" : key === "turnover" ? " 次" : key === "roas" ? "×" : "";
  const digits = symbol && (currency === "VND" || currency === "JPY") ? 0 : 2;
  const abs = Math.abs(value);
  if (compact && abs >= 100000) {
    const divisor = abs >= 100000000 ? 100000000 : 10000;
    return symbol + +(value / divisor).toFixed(1) + (divisor === 10000 ? "万" : "亿") + suffix;
  }
  return symbol + value.toLocaleString("zh-CN", { maximumFractionDigits: digits }) + suffix;
}

export function metricChange(key: Metric, value: number, previous: number | undefined) {
  if (previous == null) return null;
  if (value === previous) return { text: "持平", tone: "same" };
  if (!previous && !percent.has(key)) return { text: "上期为零", tone: "same" };
  const delta = value - previous;
  const favorable = ["refunds", "refundRate", "stockAlerts", "acos", "cac"].includes(key) ? delta < 0 : delta > 0;
  const amount = percent.has(key) ? +Math.abs(delta).toFixed(2) + " 个百分点" : +(100 * Math.abs(delta / previous)).toFixed(1) + "%";
  return { text: (delta > 0 ? "↑ " : "↓ ") + amount, tone: favorable ? "gain" : "loss" };
}

export const dimensions = {
  platform: "platform", shop: "shopId", country: "country", product: "productId",
  category: "category", channel: "channel", audience: "audience",
} as const;
export type Dimension = keyof typeof dimensions;

export function withFilter(filter: OpsFilter, key: keyof OpsFilter, value: string): OpsFilter {
  const next = { ...filter };
  if (key === "platform") {
    delete next.country;
    delete next.shopId;
    delete next.channel;
  } else if (key === "country") delete next.shopId;
  else if (key === "category") delete next.productId;
  if (key === "days") next.days = Number(value) as OpsFilter["days"];
  else if (!value) delete next[key];
  else if (key === "platform") next.platform = value as OpsPlatform;
  else next[key] = value;
  return next;
}

export function rankRows(rows: OpsRow[], key: Metric, ascending: boolean) {
  const order = ascending ? 1 : -1;
  return [...rows].sort((a, b) => order * (a.metrics[key] - b.metrics[key]));
}
