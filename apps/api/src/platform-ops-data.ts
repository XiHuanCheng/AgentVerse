import type {
  OpsAlert, OpsDashboard, OpsFilter, OpsMetrics, OpsOutcome, OpsPlatform, OpsProduct, OpsRow, OpsShop
} from "@datafoundry/contracts";

// Replays and historical reports must not drift as the machine's date or rates change.
const HISTORY = 90;
const WEEK = 7;
const date = (day: number) => new Date(Date.UTC(2026, 11, 13 + day - HISTORY + 1)).toISOString().slice(0, 10);
const round = (n: number) => Math.round(n * 100) / 100;
const percent = (n: number, d: number) => d ? round(100 * n / d) : 0;
const platforms = { amazon: "Amazon", tiktok: "TikTok Shop", temu: "Temu", shopify: "Shopify" };

export const opsTasks: Record<OpsPlatform, { shopId: string; productId: string; before: string; change: string }> = {
  amazon: {
    shopId: "amazon-jp", productId: "rug", before: "88 日元/次，未否定搜索词",
    change: "62 日元/次，否定「ラグ 激安」"
  },
  tiktok: {
    shopId: "tiktok-th", productId: "bath", before: "浴室布置 · 静态介绍",
    change: "吸水实测 · เช็ดเท้าให้แห้งในก้าวเดียว โชว์การซับน้ำ"
  },
  temu: {
    shopId: "temu-de", productId: "entry", before: "0 件，未下补货单",
    change: "240 件，优先调拨至德国仓"
  },
  shopify: {
    shopId: "shopify-gb", productId: "sofa", before: "仅在结账页展示 £49 运费",
    change: "商品页展示 £49 大件配送费，并发送弃购提醒"
  }
};

// Keep product IDs in sync with Ruihe's marketing catalog, including image filenames.
type Item = OpsProduct & { usd: number; traffic: number; reason: string };
function item(id: string, name: string, category: string, spec: string, usd: number, traffic: number, reason: string): Item {
  return { id, name, category, spec, usd, traffic, reason };
}
const catalog = [
  item("rug", "奶油风客厅地毯", "地毯", "象牙白 · 160 × 230 cm", 68, 420, "尺寸偏小"),
  item("jute", "黄麻编织圆毯", "地毯", "原麻色 · 直径 120 cm", 40, 270, "材质手感"),
  item("bath", "浴室吸水地垫", "地垫", "燕麦色 · 40 × 60 cm", 14, 580, "吸水表现"),
  item("entry", "弧线玄关地垫", "地垫", "椰棕 · 50 × 80 cm", 22, 435, "厚度影响开门"),
  item("runner", "格纹厨房长垫", "地垫", "格纹 · 45 × 150 cm", 18, 350, "规格不合"),
  item("pillow", "焦糖丝绒抱枕", "家纺", "焦糖色 · 45 × 45 cm", 19, 290, "实物色差"),
  item("throw", "流苏针织毯", "家纺", "米杏色 · 130 × 170 cm", 32, 280, "色系不匹配"),
  item("oak", "原木圆边几", "小件家具", "橡木色 · 直径 40 cm", 45, 194, "桌面磕碰"),
  item("night", "胡桃木床头柜", "小件家具", "单抽屉 · 42 × 38 × 52 cm", 89, 191, "运输磕碰"),
  item("sofa", "云朵布艺沙发", "大件家具", "羊羔绒 · 三人位 218 cm", 789, 246, "配送时效"),
  item("chair", "苔绿休闲椅", "大件家具", "苔绿色 · 76 × 80 × 71 cm", 259, 174, "入户尺寸")
];

type Merchant = OpsShop & { products: string[]; delivery: string; demand: number };
function store(platform: OpsPlatform, code: string, country: string, currency: string, usdRate: number,
  demand: number, delivery: string, assortment: string): Merchant {
  return { id: platform + "-" + code, name: "瑞和 · " + platforms[platform] + " " + country + "店",
    platform, country, currency, usdRate, demand, delivery, products: assortment.split(" ") };
}
const stores = [
  store("amazon", "us", "美国", "USD", 1, 1.24, "洛杉矶仓", "rug jute bath entry pillow throw night oak"),
  store("amazon", "jp", "日本", "JPY", 1 / 152, 1.08, "大阪仓", "rug jute bath entry pillow throw night"),
  store("tiktok", "th", "泰国", "THB", 1 / 34, 1.15, "曼谷仓", "bath runner jute pillow throw oak"),
  store("tiktok", "vn", "越南", "VND", 1 / 25000, 1.04, "河内仓", "bath runner entry pillow throw oak"),
  store("temu", "de", "德国", "EUR", 1.08, 0.98, "杜伊斯堡仓", "entry bath runner rug jute pillow"),
  store("temu", "fr", "法国", "EUR", 1.08, 0.86, "里昂仓", "entry bath runner rug jute throw"),
  store("shopify", "us", "美国", "USD", 1, 0.95, "新泽西仓", "sofa chair oak night pillow throw rug"),
  store("shopify", "gb", "英国", "GBP", 1.27, 0.88, "伯明翰仓", "sofa chair oak night pillow throw jute")
];
const audiences = ["新客", "回购客", "高价值老客"];

type Source = {
  name: string; weight: number; campaign: string; paid?: boolean; keyword?: string;
  creator?: string; video?: string; live?: string;
};
function sources(shop: Merchant, product: Item): Source[] {
  switch (shop.platform) {
    case "amazon": {
      const jp = shop.country === "日本";
      const term = jp
        ? ({ rug: "リビング ラグ", jute: "ジュートラグ", bath: "バスマット", entry: "玄関マット",
          pillow: "クッション", throw: "ブランケット", night: "ナイトテーブル" } as Record<string, string>)[product.id]!
        : ({ rug: "cream rug", jute: "jute rug", bath: "bath mat", entry: "doormat", pillow: "cushion",
          throw: "knit throw", night: "nightstand", oak: "oak table" } as Record<string, string>)[product.id]!;
      const broad = jp && product.id === "rug" ? "ラグ 激安" : (jp ? term + " おすすめ" : "cheap " + term);
      return [
        { name: "搜索广告", weight: .24, paid: true, campaign: "精准词投放", keyword: term },
        { name: "搜索广告", weight: .14, paid: true, campaign: "广泛词拓新", keyword: broad },
        { name: "自然搜索", weight: .43, campaign: "自然搜索" },
        { name: "商品推荐", weight: .19, campaign: "关联推荐" }
      ];
    }
    case "tiktok": {
      const th = shop.country === "泰国";
      const a = th ? "Ploy Home" : "Mai Nhà";
      const b = th ? "Mali Studio" : "Linh Decor";
      return [
        { name: "达人短视频", weight: .35, paid: true, creator: a, campaign: "达人种草",
          video: product.id === "bath" ? opsTasks.tiktok.before : "家居焕新" },
        { name: "达人短视频", weight: .21, creator: b, campaign: "达人测评", video: "开箱实测" },
        { name: "自营短视频", weight: .19, paid: true, campaign: "新品试投", video: "细节展示" },
        { name: "达人直播", weight: .15, creator: b, campaign: "周末专场", live: b + " 好物专场" },
        { name: "自营直播", weight: .10, campaign: "店铺自播", live: shop.country + "店晚场" }
      ];
    }
    case "temu": return [
      { name: "平台推荐", weight: .37, campaign: "猜你喜欢" },
      { name: "活动会场", weight: .29, campaign: "限时特卖" },
      { name: "站内搜索", weight: .34, campaign: "日常销售" }
    ];
    case "shopify": return [
      { name: "社媒广告", weight: .42, paid: true, campaign: "Meta · 客厅搭配" },
      { name: "自然搜索", weight: .23, campaign: "SEO · 家居指南" },
      { name: "邮件营销", weight: .13, campaign: "会员召回" },
      { name: "直接访问", weight: .22, campaign: "品牌直达" }
    ];
  }
}

// Each fact is one non-overlapping store/SKU/day/source/buyer segment. One unit per order.
// All tables, trends, alert evidence and reports use the same facts and inventory snapshots.
type Fact = {
  source: Source; audience: string; impressions: number; clicks: number; completed: number;
  visitors: number; productViews: number; carts: number; checkouts: number; orders: number;
  revenue: number; profit: number; refunds: number; adSpend: number; commission: number;
  late: number; priorSpend: number; interval: number;
};
type Day = { facts: Fact[]; stock: number; inbound: number; units: number; lowStock: boolean };
type Listing = { shop: Merchant; product: Item; days: Day[] };
function randomStream(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function price(shop: Merchant, product: Item) {
  const special: Record<string, number> = {
    "amazon-jp-rug": 8900, "amazon-jp-night": 14000, "tiktok-th-bath": 399, "tiktok-th-jute": 1290,
    "tiktok-vn-oak": 690000, "tiktok-vn-runner": 320000, "tiktok-vn-throw": 490000, "shopify-gb-sofa": 649
  };
  return special[shop.id + "-" + product.id] ?? Math.round(product.usd * (shop.platform === "temu" ? .81 : 1) / shop.usdRate);
}

/** Seed the complete 90-day sequence once, so filtering never redraws random orders. */
function makeListing(shop: Merchant, product: Item, seed: number): Listing {
  const rand = randomStream(seed);
  const count = (expected: number) => Math.floor(expected + rand());
  const unit = price(shop, product);
  const feeds = sources(shop, product);
  const large = product.category === "大件家具";
  const tk = shop.platform === "tiktok";
  const special = opsTasks[shop.platform];
  const incident = special.shopId === shop.id && special.productId === product.id;
  const days = Array.from({ length: HISTORY }, (_, day) => {
    const holiday = day === 57 || (day >= 73 && day <= 76); // 11/11 and Black Friday weekend
    const weekend = day % 7 === 4 || day % 7 === 5;
    const risk = incident && day >= HISTORY - WEEK;
    const traffic = product.traffic * shop.demand * (weekend ? 1.2 : 1) *
      (holiday ? 1.55 : 1) * (.94 + .12 * rand()) * (.92 + day / 600);
    const facts: Fact[] = [];
    let units = 0;
    for (const source of feeds) {
      const adRisk = risk && source.keyword === "ラグ 激安";
      const clipRisk = risk && tk && source.video;
      const promoRisk = risk && source.name === "活动会场";
      const checkoutRisk = risk && shop.platform === "shopify";
      const adjustment = adRisk ? 2.5 : clipRisk ? 1.45 : promoRisk ? 4.6 : 1;
      const clicksBase = traffic * source.weight * adjustment * (.9 + rand() * .2);
      const ctr = (source.live ? .071 : tk ? .035 : source.paid ? .018 : .054) * (.86 + rand() * .28);
      for (const [i, audience] of audiences.entries()) {
        const loyal = source.name === "邮件营销" || source.creator?.startsWith("Mali") || source.creator?.startsWith("Linh");
        const share = (loyal ? [.36, .39, .25] : [.67, .22, .11])[i]!;
        const clicks = count(clicksBase * share);
        const impressions = count(clicks / ctr);
        const completed = tk ? count(impressions * (clipRisk ? .19 : .37) * (.85 + .3 * rand())) : 0;
        const visitors = count(clicks * (.89 + .09 * rand()));
        const productViews = count(visitors * (.82 + rand() * .13));
        const carts = count(productViews * (large ? .087 : .127) * (.94 + i * .15) *
          (holiday || promoRisk ? 1.25 : checkoutRisk ? 1.08 : 1));
        const checkouts = count(carts * (adRisk ? .32 : .67));
        const paid = adRisk ? .12 : clipRisk ? .16 : checkoutRisk ? .21 : large ? .47 : .56;
        const orders = count(checkouts * paid);
        const late = count(orders * (promoRisk ? .21 : large ? .072 : .026));
        const refunds = count(orders * (large ? .066 : .035) + late * .16);
        const revenue = round(orders * unit * (holiday || promoRisk ? .85 : 1));
        const cpc = shop.id === "amazon-jp" && product.id === "rug" ? (risk ? 88 : 55) : unit * .006;
        const adSpend = source.paid ? round(clicks * cpc) : 0;
        const commission = source.creator ? round(revenue * .11) : 0;
        const cost = unit * (large ? .67 : .55) * orders + (large ? 49 : 2.2) / shop.usdRate * orders;
        const profit = round(revenue - cost - (orders ? refunds * revenue / orders : 0));
        const priorSpend = (i === 2 ? 165 + rand() * 250 : i === 1 ? 17 + rand() * 130 : 0) / shop.usdRate;
        const interval = i ? count((i === 2 ? 18 : 35) + 25 * rand()) : 0;
        facts.push({ source, audience, impressions, clicks, completed, visitors, productViews, carts, checkouts,
          orders, revenue, profit, refunds, adSpend, commission, late, priorSpend, interval });
        units += orders;
      }
    }
    return { facts, stock: 0, inbound: 0, units, lowStock: false };
  });

  // Replenish weekly. The promotion SKU has a shipment delayed beyond the last day.
  const weekly = days.slice(-14, -7).reduce((sum, d) => sum + d.units, 0);
  const shortage = incident && shop.platform === "temu";
  const target = shortage ? 23 + days.slice(-7).reduce((sum, d) => sum + d.units, 0) : Math.max(weekly * 3, 60);
  let balance = target;
  for (const [i, current] of days.entries()) {
    if ((HISTORY - i) % WEEK === 0) balance = target;
    balance -= current.units;
    current.stock = Math.max(0, balance);
    current.inbound = shortage && i >= HISTORY - WEEK ? 64 : Math.max(weekly, 12);
    const recent = days.slice(Math.max(0, i - WEEK + 1), i + 1);
    current.lowStock = current.stock < recent.reduce((sum, d) => sum + d.units, 0) * WEEK / recent.length;
  }
  return { shop, product, days };
}

let snapshot: Listing[] | undefined;
function listings() {
  return snapshot ??= stores.flatMap((shop, index) =>
    catalog.filter(product => shop.products.includes(product.id))
      .map((product, n) => makeListing(shop, product, (index + 1) * 1009 + n * 307)));
}

/** Count inventory once per SKU and day, even for multi-channel and multi-cohort groups. */
class Totals {
  revenue = 0;
  localRevenue = 0;
  profit = 0;
  orders = 0;
  visitors = 0;
  refunds = 0;
  late = 0;
  paidRevenue = 0;
  adSpend = 0;
  impressions = 0;
  clicks = 0;
  views = 0;
  completed = 0;
  commission = 0;
  productViews = 0;
  carts = 0;
  checkouts = 0;
  repeats = 0;
  priorSpend = 0;
  interval = 0;
  stock = 0;
  inbound = 0;
  stockAlerts = 0;
  stockSum = 0;
  private lastDay?: Day;

  add(fact: Fact, day: Day, last: boolean, rate: number) {
    const { source, orders, audience } = fact;
    this.orders += orders;
    this.visitors += fact.visitors;
    this.productViews += fact.productViews;
    this.carts += fact.carts;
    this.checkouts += fact.checkouts;
    this.refunds += fact.refunds;
    this.late += fact.late;
    // Keep the full exchange-rate precision until the group is rendered.
    this.localRevenue += fact.revenue;
    this.revenue += fact.revenue * rate;
    this.profit += fact.profit * rate;
    this.adSpend += fact.adSpend * rate;
    if (source.paid) this.paidRevenue += fact.revenue * rate;
    this.impressions += fact.impressions;
    this.clicks += fact.clicks;
    if (source.live || source.video) this.views += fact.impressions;
    this.completed += fact.completed;
    this.commission += fact.commission * rate;
    if (audience !== audiences[0]) this.repeats += orders;
    this.priorSpend += orders * fact.priorSpend * rate;
    this.interval += orders * fact.interval;
    if (this.lastDay !== day) {
      this.lastDay = day;
      this.stockSum += day.stock;
      if (last) {
        this.stock += day.stock;
        this.inbound += day.inbound;
        if (day.lowStock) this.stockAlerts++;
      }
    }
  }

  metrics(days: number): OpsMetrics {
    const { orders, visitors, refunds, impressions, clicks, views, stock, inbound, stockAlerts,
      productViews, carts, checkouts } = this;
    const revenue = round(this.revenue);
    const profit = round(this.profit);
    const adSpend = round(this.adSpend);
    return {
      revenue, orders, visitors, conversion: percent(orders, visitors), margin: percent(profit, revenue), profit,
      refunds, refundRate: percent(refunds, orders), stockAlerts, adSpend,
      acos: percent(adSpend, this.paidRevenue), roas: adSpend ? round(this.paidRevenue / adSpend) : 0,
      impressions, clicks, ctr: percent(clicks, impressions), stock, inbound,
      daysCover: orders ? round(stock * days / orders) : 0, views, completion: percent(this.completed, views),
      clickConversion: percent(orders, clicks), commission: round(this.commission), dailyUnits: round(orders / days),
      turnover: this.stockSum ? round(orders * days / this.stockSum) : 0, onTime: percent(orders - this.late, orders),
      cac: orders > this.repeats ? round(adSpend / (orders - this.repeats)) : 0,
      aov: orders ? round(revenue / orders) : 0, repeatRate: percent(this.repeats, orders),
      ltv: orders ? round((this.priorSpend + revenue) / orders) : 0,
      productViews, carts, checkouts, checkoutRate: percent(orders, checkouts)
    };
  }
}

type Dimension = keyof OpsDashboard["groups"];
type Group = {
  id: string;
  name: string;
  detail: string;
  productId?: string;
  total: Totals;
  previous?: Totals;
  preferences?: Map<string, number>;
};
type Breakdown = Map<Dimension, Map<string, Group>>;

function collect(groups: Breakdown, listing: Listing, day: Day, fact: Fact, rate: number, last: boolean, previous: boolean) {
  const { shop, product } = listing;
  const { source, audience } = fact;
  function add(key: Dimension, id: string, name = id, detail = "", item?: Item) {
    let rows = groups.get(key);
    if (!rows) groups.set(key, rows = new Map());
    let entry = rows.get(id);
    if (!entry) {
      entry = { id, name, detail, ...(item && { productId: item.id }), total: new Totals() };
      rows.set(id, entry);
    }
    const bucket = previous ? (entry.previous ??= new Totals()) : entry.total;
    bucket.add(fact, day, last, rate);
    return entry;
  }
  add("country", shop.country);
  add("shop", shop.id, shop.name);
  if (previous) return;
  add("platform", shop.platform, platforms[shop.platform]);
  add("product", product.id, product.name, product.spec, product);
  add("category", product.category);
  add("channel", source.name);
  const segment = add("audience", audience);
  const preferences = segment.preferences ??= new Map<string, number>();
  preferences.set(product.category, (preferences.get(product.category) ?? 0) + fact.orders);
  add("campaign", shop.id + "/" + source.campaign, source.campaign, shop.name);
  const freight = product.category === "大件家具";
  const delivery = freight ? "大件专送" : "标准包裹";
  const fee = shop.id === "shopify-gb" && freight ? " · 配送费 £49" : "";
  add("logistics", shop.id + "/" + delivery, shop.delivery + " · " + delivery, shop.country + fee);
  add("refund", product.id, product.name, "主要售后原因 · " + product.reason, product);
  if (source.keyword) {
    add("keyword", shop.id + "/" + source.keyword, source.keyword, product.name, product);
  }
  if (source.creator) add("creator", source.creator, source.creator, shop.country + " · 达人合作");
  if (source.video) {
    const creator = source.creator ?? shop.country + "自营";
    add("video", creator + "/" + product.id, product.name + " · " + source.video, creator, product);
  }
  if (source.live) add("live", source.live, source.live, shop.country + " · " + source.name);
}

function detail(key: Dimension, group: Group, currency: string) {
  const { id, total } = group;
  if (key === "shop") {
    const shop = stores.find(store => store.id === id)!;
    return shop.country + " · " + shop.currency + " " + round(total.localRevenue).toLocaleString("en-US");
  }
  if (key === "audience") {
    const tier = id === audiences[0] ? "首次消费" : id === audiences[1] ? "历史消费 < $150" : "历史消费 ≥ $150";
    const cycle = total.repeats ? " · 平均复购 " + Math.round(total.interval / total.repeats) + " 天" : "";
    const favorite = [...group.preferences!].sort((a, b) => b[1] - a[1])[0];
    return tier + cycle + (favorite && favorite[1] ? " · 偏好" + favorite[0] : "");
  }
  if (key === "keyword" && total.clicks) {
    return group.detail + " · " + currency + " " + round(total.adSpend / total.clicks) + "/点击";
  }
  return group.detail;
}

function matches({ shop, product }: Listing, filter: OpsFilter) {
  return (!filter.platform || shop.platform === filter.platform) &&
    (!filter.country || shop.country === filter.country) &&
    (!filter.shopId || shop.id === filter.shopId) &&
    (!filter.productId || product.id === filter.productId) &&
    (!filter.category || product.category === filter.category);
}

function scopeFor(platform: OpsPlatform) {
  const task = opsTasks[platform];
  return listings().find(({ shop, product }) => shop.id === task.shopId && product.id === task.productId)!;
}

function fullWeek(listing: Listing, offset: number) {
  const totals = new Totals();
  const end = HISTORY - offset;
  for (const day of listing.days.slice(end - WEEK, end)) {
    for (const fact of day.facts) totals.add(fact, day, day === listing.days[end - 1], 1);
  }
  return totals.metrics(WEEK);
}

const indicators = {
  amazon: { metric: "acos", title: "日本站 · 地毯广告成本攀升", name: "ACOS", unit: "%", recommendation: "检查广泛搜索词的消耗，调整竞价和否定词" },
  tiktok: { metric: "clickConversion", title: "泰国站 · 视频播放涨，成交跌", name: "点击成交率", unit: "%", recommendation: "比较达人视频，补充泰语吸水实测镜头" },
  temu: { metric: "daysCover", title: "德国站 · 促销后库存告急", name: "可售天数", unit: " 天", recommendation: "核对德国仓现货与在途数量，安排优先调拨" },
  shopify: { metric: "checkoutRate", title: "英国站 · 沙发结账流失", name: "结账完成率", unit: "%", recommendation: "排查大件配送费用展示环节和弃购挽回流程" }
} as const;
function alertFor(platform: OpsPlatform): OpsAlert {
  const { shopId, productId } = opsTasks[platform];
  const listing = scopeFor(platform);
  const { metric, title, name, unit, recommendation } = indicators[platform];
  const current = fullWeek(listing, 0)[metric];
  const previous = fullWeek(listing, WEEK)[metric];
  const evidence = listing.product.name + " · 近 7 天 " + name + " " + previous + unit + " → " + current + unit;
  return { platform, shopId, productId, title, evidence, metric, current, previous, recommendation };
}

export function queryOps(filter: OpsFilter): OpsDashboard {
  const singleShop = stores.find(shop => shop.id === filter.shopId);
  const currency = singleShop?.currency ?? "USD";
  const start = HISTORY - filter.days;
  const hasPrevious = start >= filter.days;
  const current = new Totals();
  const prior = new Totals();
  const trend = Array.from({ length: filter.days }, () => ({ current: new Totals(), prior: new Totals() }));
  const groups: Breakdown = new Map();
  const alerts: OpsAlert[] = [];
  for (const listing of listings()) {
    if (!matches(listing, filter)) continue;
    const { shop, product } = listing;
    const rate = singleShop ? 1 : shop.usdRate;
    const task = opsTasks[shop.platform];
    const selected = (fact: Fact) =>
      (!filter.channel || fact.source.name === filter.channel) && (!filter.audience || fact.audience === filter.audience);
    // Tasks always link to the complete seven-day SKU snapshot even from an audience breakdown.
    if (shop.id === task.shopId && product.id === task.productId && listing.days[0]!.facts.some(selected)) {
      alerts.push(alertFor(shop.platform));
    }
    for (let i = hasPrevious ? start - filter.days : start; i < HISTORY; i++) {
      const day = listing.days[i]!;
      const previous = i < start;
      const last = i === (previous ? start : HISTORY) - 1;
      const point = trend[i - start + (previous ? filter.days : 0)]!;
      for (const fact of day.facts) {
        if (!selected(fact)) continue;
        (previous ? prior : current).add(fact, day, last, rate);
        (previous ? point.prior : point.current).add(fact, day, true, rate);
        collect(groups, listing, day, fact, rate, last, previous);
      }
    }
  }
  function rows(key: Dimension): OpsRow[] {
    return Array.from(groups.get(key)?.values() ?? [], group => ({
      id: group.id, name: group.name, detail: detail(key, group, currency),
      ...(group.productId && { productId: group.productId }),
      metrics: group.total.metrics(filter.days),
      ...(group.previous && { previous: group.previous.metrics(filter.days) })
    })).sort((a, b) => b.metrics.revenue - a.metrics.revenue);
  }
  return {
    filter: { ...filter }, currency, startDate: date(start), endDate: date(HISTORY - 1),
    shops: stores.map(({ products, delivery, demand, ...shop }) => shop),
    products: catalog.map(({ id, category, spec, name }) => ({ id, category, spec, name })),
    channels: [...new Set(listings().filter(({ shop }) => !filter.platform || shop.platform === filter.platform)
      .flatMap(({ days }) => days[0]!.facts.map(fact => fact.source.name)))],
    audiences: [...audiences], alerts, totals: current.metrics(filter.days),
    previous: hasPrevious ? prior.metrics(filter.days) : null,
    trend: trend.map((point, i) => ({
      date: date(start + i), metrics: point.current.metrics(1), previous: hasPrevious ? point.prior.metrics(1) : null
    })),
    groups: {
      platform: rows("platform"), country: rows("country"), shop: rows("shop"), product: rows("product"),
      category: rows("category"), channel: rows("channel"), audience: rows("audience"), keyword: rows("keyword"),
      creator: rows("creator"), video: rows("video"), live: rows("live"), campaign: rows("campaign"),
      logistics: rows("logistics"), refund: rows("refund")
    }
  };
}

// Project only the confirmed change into an isolated week. Never overwrite the source history.
export function replayOps(platform: OpsPlatform, change: string): OpsOutcome {
  const listing = scopeFor(platform);
  const baseline = fullWeek(listing, WEEK);
  const observed = fullWeek(listing, 0);
  const { metric, name, unit } = indicators[platform];
  const starting = observed[metric];
  const amount = Number(change.match(/-?\d+(?:\.\d+)?/u)?.[0]);
  const trend: OpsOutcome["trend"] = [];
  let status: OpsOutcome["status"];
  let summary: string;
  let nextStep: string;
  let after: number;
  const daily = (day: number, value: number) => {
    trend.push({ date: date(HISTORY + day), value: round(value) });
  };
  if (platform === "temu") {
    // Activity ends. Demand settles between the promo week and the normal week.
    const sales = Math.round((baseline.dailyUnits + observed.dailyUnits) / 2);
    let balance = observed.stock;
    let missed = 0;
    for (let i = 0; i < WEEK; i++) {
      if (i === 0) balance += observed.inbound;
      if (i === 2) balance += amount;
      missed += Math.max(sales - balance, 0);
      balance = Math.max(0, balance - sales);
      daily(i, balance / sales);
    }
    after = round(balance / sales);
    status = after < 7 || missed ? "watch" : "improved";
    summary = "按日销 " + sales + " 件演练，在途 " + observed.inbound + " 件首日到仓，新补货 " + amount +
      " 件第三日到仓。期末库存 " + balance + " 件，" + (missed ? missed + " 件需求未满足。" : "本周未断货。");
    nextStep = status === "watch" ? "库存覆盖仍不足一周。提前确认下一批到仓日，再决定是否继续促销。" : "核对调拨单入库进度，按新日销调整安全库存。";
  } else {
    let target: number;
    if (platform === "amazon") {
      const negative = /否定|排除|屏蔽|negative/iu.test(change) && !/不否定|未否定|取消否定/u.test(change);
      // Estimate the impact of excluding low-intent clicks using last week's actual paid mix.
      const paid = listing.days.slice(-WEEK).flatMap(d => d.facts).filter(f => f.source.paid);
      const traffic = paid.reduce((n, f) => n + f.clicks * (negative && f.source.keyword === "ラグ 激安" ? .2 : 1), 0);
      const revenue = paid.reduce((n, f) => n + f.revenue * (negative && f.source.keyword === "ラグ 激安" ? .2 : 1), 0);
      target = percent(traffic * amount, revenue);
      summary = "按每次点击 " + amount + " 日元演练，" + (negative ? "低意向搜索词流量减少八成。" : "沿用前一周搜索词流量构成。");
      nextStep = "继续核对广告归因订单与毛利，避免只看 ACOS 而忽略成交变化。";
    } else if (platform === "tiktok") {
      const demo = /吸水|实测|ซับน้ำ|ทดสอบ/u.test(change);
      target = starting + (demo ? .17 : -.38);
      summary = demo ? "演练中，新素材获得了更多商品点击，成交占比仍接近原水平。" : "演练中，替换内容后，商品点击未带来同步成交。";
      nextStep = "保留原视频作对照，分达人核查泰语卖点、商品页规格和到手价。";
    } else {
      const delivery = /运费|配送|物流|shipping|delivery/iu.test(change);
      const recovery = /挽回|提醒|召回|弃购|recover/iu.test(change);
      target = starting + (baseline.checkoutRate - starting) * ((delivery ? .52 : 0) + (recovery ? .16 : 0));
      summary = "假定结账访问量维持在 " + observed.checkouts + " 次，按" +
        (delivery ? "前置配送信息" : "原有配送信息") + (recovery ? "及弃购提醒" : "") + "演练。";
      nextStep = "分开对照大件配送区域和新老客户，复查支付失败及退款原因。";
    }
    for (let i = 0; i < WEEK; i++) {
      const weight = [.41, .62, .54, .73, .84, .97, 1][i]!;
      daily(i, Math.max(0, starting + weight * (target - starting)));
    }
    after = round(trend.reduce((sum, point) => sum + point.value, 0) / WEEK);
    const improvement = (after - starting) * (platform === "amazon" ? -1 : 1);
    const tolerance = platform === "tiktok" ? .2 : 1;
    status = Math.abs(improvement) <= tolerance ? "stable" : improvement > 0 ? "improved" : "watch";
  }
  return { metric: name, before: starting + unit, after: after + unit, status, summary: "七天模拟复验 · " + summary, nextStep, trend };
}
