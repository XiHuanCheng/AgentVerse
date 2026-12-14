import type { Category, Language, Product, Strategy, Translate } from "./types";

export type Tier = "A" | "B" | "C";

export interface Candidate extends Strategy {
  tier: Tier;
  score: number;
  sales: number;
  growth: number;
  margin: number;
  stock: number;
  sku: string;
  spec: string;
}

export function tierLabel(tier: Tier, t: Translate) {
  return { A: t("主推", "Promote"), B: t("测试", "Test"), C: t("观察", "Watch") }[tier];
}

// Each pair splits the catalog stock. Sales are units in the last seven days;
// growth is week-over-week demand and margin is gross margin, both in percent.
type Sample = [sizeCm: string, language: Language, channel: string, price: string,
  sales: number, growth: number, margin: number];
const samples: Record<string, [firstShare: number, small: Sample, large: Sample]> = {
  rug: [67, ["160 × 230", "th", "TikTok", "฿2,490", 122, 44, 48], ["200 × 300", "en", "Shopify", "$149", 57, 23, 39]],
  bath: [59, ["40 × 60", "vi", "Shopee", "₫159,000", 98, 51, 42], ["50 × 80", "en", "Amazon", "$23", 62, 6, 38]],
  oak: [57, ["Ø 35", "ja", "Amazon", "¥6,980", 28, 39, 45], ["Ø 45", "th", "Shopify", "฿1,590", 14, 9, 29]],
  entry: [65, ["45 × 75", "th", "Shopee", "฿299", 85, 27, 35], ["60 × 90", "ja", "小红书", "¥3,480", 46, -8, 28]],
  sofa: [67, ["180 × 90", "en", "Shopify", "$799", 24, 31, 51], ["220 × 95", "vi", "TikTok", "₫17,900,000", 11, -6, 36]],
  pillow: [60, ["45 × 45", "th", "TikTok", "฿289", 144, 46, 43], ["50 × 50", "ja", "Amazon", "¥2,680", 66, 18, 42]],
  night: [63, ["35 × 35", "vi", "Shopee", "₫1,390,000", 12, 22, 41], ["45 × 40", "en", "Temu", "$99", 9, -10, 25]],
  runner: [65, ["45 × 120", "th", "Temu", "฿499", 69, 35, 34], ["50 × 160", "en", "Amazon", "$36", 38, 8, 33]],
  chair: [45, ["68 × 72", "vi", "小红书", "₫3,690,000", 17, 21, 43], ["78 × 80", "ja", "Shopify", "¥26,900", 21, 13, 36]],
  jute: [62, ["Ø 120", "ja", "小红书", "¥5,680", 42, 28, 47], ["Ø 160", "vi", "Shopee", "₫1,159,000", 27, -4, 34]],
  vase: [65, ["Ø 12 × 18", "vi", "Temu", "₫169,000", 75, 45, 48], ["Ø 16 × 26", "th", "TikTok", "฿449", 43, 27, 38]],
  throw: [69, ["130 × 170", "ja", "Temu", "¥4,590", 106, 33, 40], ["150 × 200", "en", "小红书", "$49", 29, 5, 29]],
};

const weeklyTarget: Record<Category, number> = { furniture: 30, rug: 60, home: 100, mat: 100 };

const offers: Record<Language, Record<Tier, string>> = {
  ja: { A: "初回 10% OFF", B: "送料無料", C: "通常価格" },
  vi: { A: "Giảm 10% đơn đầu", B: "Miễn phí vận chuyển", C: "Giá niêm yết" },
  th: { A: "ลด 10% สำหรับคำสั่งซื้อแรก", B: "ส่งฟรี", C: "ราคาปกติ" },
  en: { A: "10% off first order", B: "Free shipping", C: "Regular price" },
};

function rationale(tier: Tier, sales: number, growth: number, margin: number, stock: number, t: Translate) {
  if (stock < sales) return t(`仅余 ${stock} 件，先补货再推广。`, `Only ${stock} left. Restock before promotion.`);
  if (growth < 0) return t(`周销量下降 ${-growth}%，先复核价格。`, `Sales fell ${-growth}% this week. Review pricing.`);
  if (tier === "A") {
    return growth >= 40
      ? t(`周销量增长 ${growth}%，主推短视频引流。`, `Weekly sales up ${growth}%. Lead with short videos.`)
      : t(`周销 ${sales} 件，毛利率 ${margin}%，可重点投放。`, `${sales} sales at ${margin}% margin. Prioritize promotion.`);
  }
  if (tier === "B") {
    return growth >= 25
      ? t(`销量增长 ${growth}%，先测试场景图。`, `Sales up ${growth}%. Test a lifestyle image.`)
      : t(`毛利率 ${margin}%，小批量测试转化。`, `${margin}% margin. Test conversion with a small batch.`);
  }
  return t(`近 7 天仅售 ${sales} 件，继续观察需求。`, `Just ${sales} units sold in 7 days. Monitor demand.`);
}

function recommendation(row: Sample, product: Product, stock: number, t: Translate): Candidate {
  const [size, language, channel, price, sales, growth, margin] = row;
  const market = { ja: t("日本", "Japan"), vi: t("越南", "Vietnam"), th: t("泰国", "Thailand"), en: t("美国", "US") }[language];
  const spec = size + " cm";
  const coverage = stock * 7 / sales;
  const cap = (value: number) => Math.max(0, Math.min(1, value));
  // Demo scoring caps at the category target, +50% growth, 50% margin and 14 days of cover.
  const score = Math.round(35 * cap(sales / weeklyTarget[product.category]) +
    30 * cap((growth + 20) / 70) + 20 * cap(margin / 50) + 15 * cap(coverage / 14));
  const tier = score >= 80 ? "A" : score >= 60 ? "B" : "C";
  return {
    id: `pick-${product.id}-${language}`, productId: product.id, spec,
    sku: `RH-${product.id.toUpperCase()}-${size.replace(/\D/g, "")}`,
    market, channel, language, price, offer: offers[language][tier],
    point: `${spec} · ${product.sellingPoint}`, stage: "pending", assetIds: [],
    reason: rationale(tier, sales, growth, margin, stock, t),
    score, tier, sales, growth, margin, stock,
  };
}

// A confirmed tier controls the offer and launch plan, independently of the original score.
export function planFor(item: Candidate, tier: Tier, t: Translate): Strategy {
  const { language, sales, growth, stock, margin } = item;
  const action = {
    A: t("首单优惠引流，优先制作场景图和短视频。", "Launch with a first-order offer, lifestyle images and short video."),
    B: t("小批量包邮测试，先比较两版主图的转化。", "Test a small batch with free shipping and compare two hero images."),
    C: t("保持原价，先观察一周，暂缓付费推广。", "Keep the regular price, monitor for a week and defer paid promotion."),
  }[tier];
  const evidence = stock < sales
    ? t(`库存 ${stock} 件，不足一周销量，请先补货。`, `Only ${stock} in stock. Restock before launch. `)
    : t(`周销 ${sales} 件，环比 ${growth > 0 ? "+" : ""}${growth}%，毛利率 ${margin}%。`, `${sales} weekly sales, ${growth}% WoW and ${margin}% margin. `);
  return { ...item, tier, offer: offers[language][tier], reason: evidence + action };
}

export function candidates(products: Product[], t: Translate): Candidate[] {
  return products.flatMap(product => {
    const pair = samples[product.id];
    if (!pair) return [];
    const [share, small, large] = pair;
    const stock = Math.round(product.stock * share / 100);
    return [recommendation(small, product, stock, t), recommendation(large, product, product.stock - stock, t)];
  }).sort((a, b) => b.score - a.score || b.growth - a.growth);
}
