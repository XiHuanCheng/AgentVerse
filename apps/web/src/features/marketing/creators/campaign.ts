export type Goal = "orders" | "reach";
type Item = "wagon" | "throw";

export interface Creator {
  id: string;
  name: string;
  handle: string;
  topic: string;
  topicEn: string;
  video: string;
  followers: number;
  us: number;
  engagement: number;
  conversion: number;
  fee: number;
  counter?: number;
  fit: number;
  angle: string;
  angleEn: string;
}

// Fictional profiles. Audience, engagement and historical click-to-order rates are percentages.
export const creators: Creator[] = [
  {
    id: "alex", name: "Alex Parker", handle: "@alex.trailnotes", topic: "户外露营", topicEn: "Camping",
    video: "What Fits in My Trunk for Two Nights Out",
    followers: 386000, us: 88, engagement: 6.7, conversion: 4.8, fee: 1200, fit: 99,
    angle: "从后备箱取出折叠车，把帐篷和睡袋拉到营地。",
    angleEn: "Unfold the wagon at the trunk and haul the tent and sleeping bags to camp.",
  },
  {
    id: "jamie", name: "Jamie Brooks", handle: "@jamie.gameday", topic: "家庭球赛", topicEn: "Family sports",
    video: "Our Saturday Soccer Sideline Setup",
    followers: 118000, us: 95, engagement: 7.4, conversion: 4.3, fee: 800, fit: 97,
    angle: "在停车场装好足球、折叠椅和水壶，一路拉到球场边。",
    angleEn: "Load soccer balls, chairs and water bottles in the parking lot and roll them to the sidelines.",
  },
  {
    id: "maya", name: "Maya Chen", handle: "@mayas.picnics", topic: "周末野餐", topicEn: "Picnics",
    video: "A Sunset Picnic for Six at the Lake",
    followers: 532000, us: 82, engagement: 6.1, conversion: 3.7, fee: 750, counter: 1250, fit: 90,
    angle: "从湖边停车场拉着餐篮和冰桶走到草坪，铺开野餐垫。",
    angleEn: "Wheel a picnic basket and cooler to the lakeside lawn, then unpack for sunset.",
  },
  {
    id: "noah", name: "Noah Ellis", handle: "@noah.grows", topic: "庭院园艺", topicEn: "Gardening",
    video: "Planting My First Raised Bed",
    followers: 68000, us: 90, engagement: 4.2, conversion: 3.1, fee: 700, fit: 87,
    angle: "把盆栽和园艺工具从车库拉到菜园，用完折起靠墙收纳。",
    angleEn: "Move plants and tools from the garage to the garden, then fold the wagon against the wall.",
  },
  {
    id: "grace", name: "Grace Miller", handle: "@grace.at.home", topic: "家居布置", topicEn: "Home styling",
    video: "A Reading Nook for a Small Apartment",
    followers: 163000, us: 87, engagement: 6.9, conversion: 4.4, fee: 760, fit: 49,
    angle: "搬运新买的抱枕和绿植，回家后把车折起放进玄关。",
    angleEn: "Bring cushions and plants inside and store the folded wagon in the entryway.",
  },
  {
    id: "leo", name: "Leo Kim", handle: "@leo.framebyframe", topic: "旅行摄影", topicEn: "Travel photography",
    video: "Behind the Scenes of a Desert Sunrise",
    followers: 720000, us: 57, engagement: 5.2, conversion: 2.3, fee: 1400, fit: 61,
    angle: "把三脚架和摄影包从车旁运到日出拍摄点。",
    angleEn: "Move a tripod and camera bags from the car to the sunrise shoot.",
  },
  {
    id: "zoe", name: "Zoe Reed", handle: "@zoe.familydays", topic: "亲子生活", topicEn: "Family life",
    video: "Rainy Day Fort with the Kids",
    followers: 86000, us: 82, engagement: 4.6, conversion: 2.7, fee: 580, fit: 64,
    angle: "用推车把玩具、零食和沙滩垫送到公园活动区。",
    angleEn: "Take toys, snacks and a beach mat to the playground in the wagon.",
  },
  {
    id: "ryan", name: "Ryan Stone", handle: "@ryan.streetfits", topic: "街头潮流", topicEn: "Streetwear",
    video: "Three Looks for One City Block",
    followers: 1200000, us: 18, engagement: 3.2, conversion: 1.1, fee: 900, fit: 26,
    angle: "街拍换场时展示如何搬运服装和鞋盒。",
    angleEn: "Move wardrobe changes and shoe boxes between street shoots.",
  },
];

const throwBriefs: Record<string, [fit: number, angle: string, angleEn: string]> = {
  alex: [63, "清晨走出帐篷，披上针织毯喝咖啡。", "Wrap up in the throw for morning coffee outside the tent."],
  jamie: [69, "坐在看台上把针织毯搭在膝头，拍下流苏细节。", "Show the fringe as you drape the throw over your lap in the bleachers."],
  maya: [78, "傍晚野餐时，把针织毯从餐篮中取出披在肩上。", "Pull the throw from your picnic basket as the sun sets."],
  noah: [43, "园艺结束后在露台小憩，展示盖毯纹理。", "Show the knit texture during a patio break after gardening."],
  grace: [99, "对比阅读角布置前后，近拍扶手椅上的针织纹和流苏。", "Restyle a reading nook and zoom in on the knit and fringe over the armchair."],
  leo: [65, "在民宿窗边拍出自然光下的粗针织纹理。", "Film the chunky knit in the natural light by a cabin window."],
  zoe: [95, "全家电影夜开场，把针织毯铺在沙发上。", "Spread the throw on the couch for family movie night."],
  ryan: [38, "用针织毯搭配街头穿搭拍摄背景。", "Use the throw as a textured backdrop for a streetwear shoot."],
};

function rationale(row: Creator, affordable: boolean, goal: Goal, usFollowers: number) {
  const { fee, us, fit, conversion, engagement } = row;
  if (!affordable) return [`报价 $${fee}，超过当前预算。`, `The $${fee} quote exceeds the budget.`];
  if (us < 60) return [`美国受众仅占 ${us}%，本地覆盖有限。`, `Only ${us}% of followers are in the US.`];
  if (fit < 60) return [`场景匹配度 ${fit}/100，需确认拍摄方向。`, `Content fit is ${fit}/100. Check the concept first.`];
  if (goal === "orders") {
    return [`美国受众 ${us}%，历史点击成交率 ${conversion}%。`, `${us}% US audience, ${conversion}% historical click-to-order rate.`];
  }
  const audience = usFollowers.toLocaleString("en-US");
  return [`约 ${audience} 名美国粉丝，互动率 ${engagement}%。`, `About ${audience} US followers, ${engagement}% engagement.`];
}

export function rankCreators(budget: number, goal: Goal, item: Item = "wagon") {
  return creators.map(creator => {
    const { id, us, followers, fee, conversion, engagement } = creator;
    const [fit, angle, angleEn] = item === "throw" ? throwBriefs[id] : [creator.fit, creator.angle, creator.angleEn];
    const usFollowers = Math.round(followers * us / 100);
    // Demo benchmarks: 8% engagement, 5% conversion and 500k US followers earn full points.
    const activity = Math.min(1, engagement / 8);
    const score = Math.round(goal === "orders"
      ? 0.35 * fit + 0.25 * us + 30 * Math.min(1, conversion / 5) + 10 * activity
      : 0.2 * fit + 0.2 * us + 45 * Math.min(1, usFollowers / 500000) + 15 * activity);
    const affordable = fee <= budget;
    const row = { ...creator, fit, angle, angleEn };
    const [why, whyEn] = rationale(row, affordable, goal, usFollowers);
    return { ...row, score, affordable, why, whyEn };
  }).sort((a, b) => Number(b.affordable) - Number(a.affordable) || b.score - a.score);
}

// With eight profiles there are only 92 possible groups of one to three. Compare all
// feasible groups by total adjusted score, preferring the cheaper group on a tie.
export function recommend(
  budget: number, goal: Goal, fees?: Record<string, number>, prior: Record<string, number> = {}, item: Item = "wagon",
): string[] {
  if (!Number.isFinite(budget) || budget <= 0) return [];
  const ranked = rankCreators(budget, goal, item).map(({ id, score, fee }) => ({
    id, score: score + (prior[id] ?? 0), fee: fees ? fees[id] : fee,
  })).sort((a, b) => b.score - a.score);
  let best = { ids: [] as string[], score: 0, spend: 0 };
  const search = (start: number, ids: string[], score: number, spend: number) => {
    if (score > best.score || (score === best.score && spend < best.spend)) best = { ids, score, spend };
    if (ids.length === 3) return;
    for (let i = start; i < ranked.length; i++) {
      const row = ranked[i];
      if (!Number.isFinite(row.fee) || row.fee <= 0 || row.score <= 0) continue;
      const cost = spend + Math.round(row.fee * 100);
      if (cost <= Math.round(budget * 100)) search(i + 1, [...ids, row.id], score + row.score, cost);
    }
  };
  search(0, [], 0, 0);
  return best.ids;
}

// Post-publication data stays separate from ranking. Fees buy a single post;
// accepting a higher quote does not buy extra orders in the simulation.
const week: Record<string, [views: number, clicks: number, wagonOrders: number, throwOrders: number]> = {
  alex: [200000, 1800, 20, 14], jamie: [40000, 1250, 50, 25], maya: [156000, 1910, 39, 44],
  noah: [28500, 853, 31, 12], grace: [59000, 1630, 16, 69], leo: [195000, 1180, 28, 23],
  zoe: [35000, 912, 21, 38], ryan: [235000, 360, 0, 3],
};

export function performance(id: string, fee: number, round: number, item: Item = "wagon") {
  const sample = week[id];
  if (!Array.isArray(sample) || !Number.isFinite(fee) || fee <= 0) return { views: 0, clicks: 0, orders: 0 };
  const [views, clicks, wagonOrders, throwOrders] = sample;
  const scale = round <= 1 ? 1 : 1 + ((round + clicks) % 7 - 3) * 0.04;
  return {
    views: Math.round(views * scale), clicks: Math.round(clicks * scale),
    orders: Math.round((item === "wagon" ? wagonOrders : throwOrders) * scale),
  };
}

type Result = { id: string; fee: number; views: number; clicks: number; orders: number };
const round2 = (value: number) => Math.round(value * 100) / 100;

export function summarize(rows: Result[], price: number, goal: Goal) {
  const { views, clicks, orders, spend } = rows.reduce((sum, row) => ({
    views: sum.views + row.views, clicks: sum.clicks + row.clicks,
    orders: sum.orders + row.orders, spend: round2(sum.spend + row.fee),
  }), { views: 0, clicks: 0, orders: 0, spend: 0 });
  const revenue = round2(orders * price);
  const average = spend > 0 ? (goal === "orders" ? orders : views) / spend : 0;
  const prior: Record<string, number> = {};
  let winner: string | null = null;
  let best = 0;
  for (const row of rows) {
    const yieldPerDollar = row.fee > 0 ? (goal === "orders" ? row.orders : row.views) / row.fee : 0;
    // Each 10% above/below the blended result is worth +/-4 points, capped at 25.
    const delta = average && row.fee > 0 ? Math.round(40 * (yieldPerDollar / average - 1)) : 0;
    prior[row.id] = Math.max(-25, Math.min(25, delta));
    if (yieldPerDollar > best) {
      best = yieldPerDollar;
      winner = row.id;
    }
  }
  return {
    views, clicks, orders, spend, revenue, prior, winner,
    roas: spend ? round2(revenue / spend) : null, cpa: orders ? round2(spend / orders) : null,
  };
}
