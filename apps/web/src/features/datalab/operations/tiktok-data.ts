// Frozen seven-day rollups from platform-ops-data.ts, Thailand / bath, in THB.
// The verification week is an independent simulation. Never include it in the alert or its baseline.
type Period = "previous" | "current";
type Sample = [
  id: string, period: Period, assetId: string, audience: string,
  views: number, completed: number, clicks: number, carts: number, checkouts: number, orders: number,
  refunds: number, revenue: number, profit: number, adSpend: number, commission: number,
];
const sample: Sample[] = [
  ["P01", "previous", "V01", "新客", 35067, 12867, 1324, 136, 91, 53, 1, 20488.65, 4554.25, 3169.64, 2253.75],
  ["P02", "previous", "V01", "回购客", 11496, 4255, 434, 53, 37, 21, 0, 8079.75, 1900.5, 1038.99, 888.77],
  ["P03", "previous", "V01", "高价值老客", 5748, 1964, 217, 27, 19, 13, 1, 5067.3, 843.05, 519.5, 557.4],
  ["P04", "previous", "V02", "新客", 11923, 4543, 425, 44, 28, 15, 1, 5745.6, 932.85, 0, 632.02],
  ["P05", "previous", "V02", "回购客", 12963, 4606, 462, 58, 39, 23, 1, 8877.75, 1711, 0, 976.55],
  ["P06", "previous", "V02", "高价值老客", 8306, 3110, 296, 41, 26, 14, 1, 5346.6, 887.95, 0, 588.13],
  ["P07", "previous", "V03", "新客", 21341, 7510, 734, 72, 49, 29, 1, 11211.9, 2279.65, 1757.19, 0],
  ["P08", "previous", "V03", "回购客", 6951, 2478, 239, 29, 18, 9, 1, 3471.3, 424.05, 572.15, 0],
  ["P09", "previous", "V03", "高价值老客", 3491, 1301, 120, 18, 12, 7, 0, 2733.15, 673.4, 287.27, 0],
  ["P10", "previous", "L01", "新客", 3948, 1449, 300, 30, 20, 10, 0, 3870.3, 927.8, 0, 425.73],
  ["P11", "previous", "L01", "回购客", 4253, 1574, 323, 39, 26, 15, 0, 5865.3, 1451.55, 0, 645.18],
  ["P12", "previous", "L01", "高价值老客", 2726, 1017, 207, 28, 20, 10, 1, 3870.3, 528.8, 0, 425.73],
  ["P13", "previous", "L02", "新客", 5059, 1954, 362, 37, 25, 12, 0, 4608.45, 1077.45, 0, 0],
  ["P14", "previous", "L02", "回购客", 1664, 591, 119, 15, 11, 6, 0, 2274.3, 508.8, 0, 0],
  ["P15", "previous", "L02", "高价值老客", 811, 295, 58, 8, 4, 3, 0, 1137.15, 254.4, 0, 0],
  ["C01", "current", "V01", "新客", 50714, 10018, 1715, 167, 112, 19, 0, 7581, 1990.25, 4105.72, 833.91],
  ["C02", "current", "V01", "回购客", 16623, 2909, 562, 63, 42, 8, 2, 3192, 40, 1345.43, 351.12],
  ["C03", "current", "V01", "高价值老客", 8278, 1639, 280, 34, 24, 4, 0, 1596, 419, 670.32, 175.56],
  ["C04", "current", "V02", "新客", 16890, 3232, 568, 56, 37, 7, 0, 2793, 733.25, 0, 307.23],
  ["C05", "current", "V02", "回购客", 18283, 3555, 615, 69, 45, 7, 0, 2793, 733.25, 0, 307.23],
  ["C06", "current", "V02", "高价值老客", 11656, 2325, 392, 51, 33, 4, 0, 1596, 419, 0, 175.56],
  ["C07", "current", "V03", "新客", 28792, 5068, 969, 94, 62, 10, 1, 3990, 648.5, 2319.79, 0],
  ["C08", "current", "V03", "回购客", 9418, 1767, 317, 37, 24, 4, 0, 1596, 419, 758.9, 0],
  ["C09", "current", "V03", "高价值老客", 4754, 906, 160, 23, 16, 2, 0, 798, 209.5, 383.05, 0],
  ["C10", "current", "L01", "新客", 3931, 1368, 270, 25, 15, 8, 0, 3192, 838, 0, 351.12],
  ["C11", "current", "L01", "回购客", 4281, 1563, 294, 32, 23, 14, 0, 5586, 1466.5, 0, 614.46],
  ["C12", "current", "L01", "高价值老客", 2739, 1031, 188, 25, 16, 9, 0, 3591, 942.75, 0, 395.01],
  ["C13", "current", "L02", "新客", 4663, 1735, 337, 35, 22, 13, 0, 5187, 1361.75, 0, 0],
  ["C14", "current", "L02", "回购客", 1535, 591, 111, 13, 10, 6, 0, 2394, 628.5, 0, 0],
  ["C15", "current", "L02", "高价值老客", 759, 269, 55, 7, 7, 5, 0, 1995, 523.75, 0, 0],
];

const shops = [{ shopId: "tiktok-th", name: "瑞和 · TikTok Shop 泰国店", currency: "THB" }];
const products = [
  { shopId: "tiktok-th", productId: "bath", name: "浴室吸水地垫", spec: "燕麦色 · 40 × 60 cm", price: 399 },
];
const creators = [
  { creatorId: "C1", name: "Ploy Home", partnership: "佣金合作 + 付费推广", commissionRate: 11 },
  { creatorId: "C2", name: "Mali Studio", partnership: "纯佣合作", commissionRate: 11 },
  { creatorId: "S1", name: "泰国自营", partnership: "店铺自营", commissionRate: 0 },
];
const assets = [
  { assetId: "V01", creatorId: "C1", name: "浴室布置 · 静态介绍", channel: "达人短视频" },
  { assetId: "V02", creatorId: "C2", name: "开箱实测", channel: "达人短视频" },
  { assetId: "V03", creatorId: "S1", name: "细节展示", channel: "自营短视频" },
  { assetId: "L01", creatorId: "C2", name: "Mali Studio 好物专场", channel: "达人直播" },
  { assetId: "L02", creatorId: "S1", name: "泰国店晚场", channel: "自营直播" },
].map(asset => ({ ...asset, shopId: "tiktok-th", productId: "bath" }));
const performance = sample.map(([id, period, assetId, audience, views, completed, clicks, carts, checkouts, orders]) =>
  ({ id, period, assetId, audience, views, completed, clicks, carts, checkouts, orders }));
const settlements = sample.map(([id, , , , , , , , , , refunds, revenue, profit, adSpend, commission]) =>
  ({ id, refunds, revenue, profit, adSpend, commission }));

export const tkTables = { shops, products, creators, assets, performance, settlements };

const round = (n: number) => Math.round(n * 100) / 100;
const percent = (n: number, d: number) => d ? round(100 * n / d) : 0;
const additive = [
  "views", "completed", "clicks", "carts", "checkouts", "orders", "refunds", "revenue", "profit", "adSpend", "commission",
] as const;
type Counts = Record<typeof additive[number], number>;

// Sum counts first. Averaging rates would overweight the smallest cohorts.
export function tkTotals(facts: readonly Counts[]) {
  const total = {} as Counts;
  for (const key of additive) total[key] = round(facts.reduce((sum, row) => sum + row[key], 0));
  return {
    ...total, completion: percent(total.completed, total.views), ctr: percent(total.clicks, total.views),
    clickConversion: percent(total.orders, total.clicks), checkoutRate: percent(total.orders, total.checkouts),
    refundRate: percent(total.refunds, total.orders),
    // Gross profit already accounts for refunds. Contribution excludes fixed costs.
    net: round(total.profit - total.adSpend - total.commission),
  };
}
export type TkTotals = ReturnType<typeof tkTotals>;

const rows = performance.map(fact => {
  const asset = assets.find(a => a.assetId === fact.assetId)!;
  const creator = creators.find(c => c.creatorId === asset.creatorId)!;
  const product = products.find(p => p.productId === asset.productId && p.shopId === asset.shopId)!;
  const shop = shops.find(s => s.shopId === product.shopId)!;
  const settlement = settlements.find(s => s.id === fact.id)!;
  return {
    ...fact, ...tkTotals([{ ...fact, ...settlement }]),
    creatorId: creator.creatorId, creator: creator.name, channel: asset.channel, asset: asset.name,
    shopId: shop.shopId, shop: shop.name, productId: product.productId, product: product.name,
  };
});
export type TkRow = typeof rows[number];

const minimumClicks = 500;
type Signal = Pick<TkTotals, "views" | "clicks" | "orders">;
export function tkAlert(previous: Signal, current: Signal) {
  // Compare whole counts to keep an exact one-point drop on the inclusive boundary.
  return previous.clicks >= minimumClicks && current.clicks >= minimumClicks && current.views > previous.views &&
    (previous.orders * current.clicks - current.orders * previous.clicks) * 100 >= previous.clicks * current.clicks;
}

export function tkPass(week: Pick<TkTotals, "clicks" | "orders" | "net" | "refunds">) {
  return week.clicks >= minimumClicks && week.orders / week.clicks >= .035 &&
    week.net > 0 && week.refunds / week.orders <= .04;
}

function compare(cohort: TkRow[]) {
  const previous = tkTotals(cohort.filter(row => row.period === "previous"));
  const current = tkTotals(cohort.filter(row => row.period === "current"));
  return { previous, current };
}

const { previous, current } = compare(rows);
const breakdown = assets.map(({ assetId, name: asset, channel }) => {
  const cohort = rows.filter(row => row.assetId === assetId);
  const { previous, current } = compare(cohort);
  // Estimate upside at the current traffic mix. Do not count over-performing streams as losses.
  const expected = previous.clicks ? Math.round(current.clicks * previous.orders / previous.clicks) : 0;
  return { assetId, asset, channel, creator: cohort[0]!.creator, previous, current,
    lostOrders: Math.max(0, expected - current.orders) };
}).sort((a, b) => b.lostOrders - a.lostOrders);
const focus = breakdown[0]!;
const lostOrders = breakdown.reduce((sum, row) => sum + row.lostOrders, 0);
const videos = compare(rows.filter(row => row.channel.endsWith("短视频")));
const live = compare(rows.filter(row => row.channel.endsWith("直播")));

// Simulated 12/14–12/20. Assume a relisted SKU at THB 399, same unit costs as the
// dashboard, lower paid traffic, and 151 creator orders at the contracted 11%.
const after = tkTotals([{
  views: 163200, completed: 55880, clicks: 6310, carts: 745, checkouts: 510, orders: 236,
  refunds: 7, revenue: 236 * 399, profit: (236 - 7) * 399 - 236 * (399 * .55 + 2.2 * 34),
  adSpend: 5800, commission: 151 * 399 * .11,
}]);
const passed = tkPass(after);
const replacement = "泰语吸水实测 · 规格与到手价";
const actions = [
  `暂停 ${focus.creator} 的 ${focus.assetId} 投放，保留旧版作对照`,
  `将「${focus.asset}」换成「${replacement}」`,
  "核对视频、商品卡和结账页的 40 × 60 cm 规格、399 泰铢售价及泰国店链接",
];

export const tkAnalysis = {
  rows, previous, current, breakdown, focus, lostOrders, after, passed, replacement, actions,
  triggered: tkAlert(previous, current),
  rule: `两周各至少 ${minimumClicks} 次商品点击，播放量上升且点击成交率下降至少 1 个百分点。`,
  alert: `泰国店 · 浴室吸水地垫近 7 天播放量增长 ${percent(current.views - previous.views, previous.views)}%，` +
    `点击成交率从 ${previous.clickConversion}% 降至 ${current.clickConversion}%，订单从 ${previous.orders} 单降至 ${current.orders} 单。`,
  diagnosis: `短视频点击成交率从 ${videos.previous.clickConversion}% 降至 ${videos.current.clickConversion}%，` +
    `直播同期从 ${live.previous.clickConversion}% 变为 ${live.current.clickConversion}%。` +
    `短视频进入结账后的支付率从 ${videos.previous.checkoutRate}% 降至 ${videos.current.checkoutRate}%。` +
    `按各素材上周成交率和本周点击量估算，未达基准的素材合计缺口约 ${lostOrders} 单，` +
    `${focus.creator} 的「${focus.asset}」约占 ${focus.lostOrders} 单，扣除广告费和佣金后贡献额为 ${focus.current.net} 泰铢。`,
  recommendation: `优先排查 ${focus.creator}。短视频普遍下滑，需同时核对结账价格和促销变化，` +
    `再用「${replacement}」和原视频做同价对照，避免把跌幅全部归因于达人。`,
  verification: `重新上架后 7 天模拟复验，${after.clicks} 次点击、${after.orders} 单，点击成交率 ${after.clickConversion}%，` +
    `退款率 ${after.refundRate}%，贡献额 ${after.net} 泰铢。` +
    `验收要求为至少 ${minimumClicks} 次点击、成交率不低于 3.5%、退款率不超过 4%、贡献额为正。${passed ? "已通过复验。" : "需继续整改。"}`,
};
