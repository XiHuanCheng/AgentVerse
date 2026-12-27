import { bathVariants, type Terms } from "./amazonCatalog";
import { collectEvidence, evidenceFor, summarizeEvidence } from "./amazonEvidence";
import { amazonMoney } from "./amazonListing";
import type { AmazonAnalysis, AmazonPick, AmazonSample, AmazonSettings, AmazonSite, AmazonSku } from "./amazonTypes";
import { candidates, type Candidate } from "./selection";
import type { Product, Translate } from "./types";

// Local test inventory. Use the SKU as the join key: candidate order varies
// with the old channel score. Competitor prices are never our selling prices.
const local: Record<string, Record<AmazonSite, Terms>> = {
  "RH-ENTRY-4575": { US: [19, 12], JP: [2480, 1530, true] },
  "RH-ENTRY-6090": { US: [25, 20], JP: [3480, 2330] },
  "RH-BATH-4060": { US: [17, 11, true], JP: [2180, 1480] },
  "RH-BATH-5080": { US: [23, 15], JP: [2980, 2010] },
  "RH-RUNNER-45120": { US: [27, 19], JP: [3480, 2360, true] },
  "RH-RUNNER-50160": { US: [36], JP: [4680] },
  "RH-RUG-160230": { US: [119, 81], JP: [8900, 5310, true] },
  "RH-RUG-200300": { US: [149, 108], JP: [13900, 9680] },
  "RH-JUTE-120": { US: [69, 47], JP: [7980, 5540] },
  "RH-JUTE-160": { US: [89, 59], JP: [10800, 6980] },
  "RH-OAK-35": { US: [49, 31], JP: [6980, 4380] },
  "RH-OAK-45": { US: [69, 51], JP: [8980, 6550] },
  "RH-SOFA-18090": { US: [649, 423], JP: [79000, 56400] },
  "RH-SOFA-22095": { US: [799, 578], JP: [96800, 68700] },
  "RH-PILLOW-4545": { US: [19, 13, true], JP: [2680, 1820] },
  "RH-PILLOW-5050": { US: [24, 17], JP: [3480, 2350] },
  "RH-NIGHT-3535": { US: [79], JP: [9980, 6650] },
  "RH-NIGHT-4540": { US: [99], JP: [12800, 8890] },
  "RH-CHAIR-6872": { US: [189, 124], JP: [23800, 15700] },
  "RH-CHAIR-7880": { US: [229, 156], JP: [28800, 19800] },
  "RH-VASE-1218": { US: [19, 14], JP: [2480, 1690, true] },
  "RH-VASE-1626": { US: [29, 21], JP: [3680, 2410] },
  "RH-THROW-130170": { US: [39, 25], JP: [5980, 3830] },
  "RH-THROW-150200": { US: [49, 34], JP: [6980, 4530] },
};

function units(site: AmazonSite) { return site === "US" ? 100 : 1; }

export function amazonPayPrice(price: number, discount: number, site: AmazonSite) {
  const scale = units(site);
  return Math.round(Math.round(price * scale) * (100 - discount) / 100) / scale;
}

function evaluate(item: Pick<Candidate, "sku" | "spec" | "stock"> & { terms: Terms }, settings: AmazonSettings, t: Translate): AmazonSku {
  const { sku, spec, stock } = item;
  const { site, minMargin = 0, minProfit = 0 } = settings;
  const [price, cost, listed = false] = item.terms;
  const scale = units(site);
  const base = { sku, spec, stock, listed, price, cost, discount: 0, eligible: false };
  if (cost === undefined) {
    // Require both enabled floors. Never round a cost ceiling upwards.
    const limit = Math.min(price - minProfit, price * (100 - minMargin) / 100);
    const amount = amazonMoney(site, Math.floor(limit * scale + 1e-8) / scale);
    return { ...base, reason: limit < 0 ? t("原价无法达标", "Price below floor")
      : t("待补成本，上限 " + amount, "Cost needed, maximum " + amount) };
  }
  for (const discount of [10, 5, 0]) {
    const proceeds = Math.round(amazonPayPrice(price, discount, site) * scale);
    const gain = proceeds - Math.round(cost * scale);
    const passed = gain * 100 >= proceeds * minMargin && gain / scale >= minProfit;
    if (!passed && discount > 0) continue;
    const reason = stock <= 0 ? t("暂无库存", "Out of stock")
      : !passed ? t("原价仍低于利润门槛", "Below profit floor even at full price")
      : discount === 0 ? t("取消折扣后达标", "Meets the floor at full price")
      : discount === 5 ? t("九折利润不足，调至九五折", "Discount reduced from 10% to 5%")
      : t("九折后利润达标", "Meets the floor with 10% off");
    return { ...base, discount, reason, eligible: passed && stock > 0, profit: gain / scale, margin: gain * 100 / proceeds };
  }
  throw new Error("No regular price checked");
}

// Accept units on either or both axes, including 24"W x 36"L and 60cm × 90.
// Unitless pairs and the "in" in "indoor" are not measurements in inches.
const axis = /(\d{1,4}(?:\.\d+)?)\s*(mm|cm|センチ(?:メートル)?|厘米|公分|毫米|英寸|インチ|in(?:ch(?:es)?)?(?![a-wyz])\.?|["“”]|['′]{2}|ft|feet|英尺|['′])?/.source;
const separator = /\s*(?:[wl]|\([wl]\))?\s*[x×✕*]\s*(?:[wl]|幅|奥行き?|縦|横)?\s*/.source;
const sizePattern = new RegExp(axis + separator + axis, "i");
function centimeters(value: string, unit: string) {
  const scale = /^(?:mm|毫米)$/i.test(unit) ? 0.1 : /^(?:ft|feet|英尺|['′])$/i.test(unit) ? 30.48
    : /^(?:cm|厘米|公分|センチ)/i.test(unit) ? 1 : 2.54;
  return Number(value) * scale;
}

function medianPrice(prices: number[], site: AmazonSite) {
  if (!prices.length) return undefined;
  const scale = units(site);
  const sorted = prices.map(n => Math.round(n * scale)).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return (sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)) / scale;
}

function comparableStyles(samples: AmazonSample[], families?: string[][]) {
  const byAsin = new Map(samples.map(row => [row.asin.toUpperCase(), row]));
  const groups = families ?? Array.from(byAsin.keys(), asin => [asin]);
  return groups.map(group => {
    const variants = group.map(asin => byAsin.get(asin)!).filter(Boolean);
    const quotes = variants.flatMap(s => s.price != null && s.price > 0 ? [s.price] : []);
    return { variants, price: variants.length ? medianPrice(quotes, variants[0].site) : undefined };
  });
}

// Use one comparable price per style so a long line of color variants does
// not move the category median or win an otherwise tied size recommendation.
export function amazonPriceSummary(samples: AmazonSample[], families?: string[][]) {
  const styles = comparableStyles(samples, families);
  const prices = styles.flatMap(row => row.price == null ? [] : [row.price]);
  return { median: prices.length ? medianPrice(prices, samples[0].site) : undefined, priced: prices.length, total: styles.length };
}

function variantScore(item: AmazonSku, styles: ReturnType<typeof comparableStyles>) {
  const pair = item.spec.match(/\d+/g)?.map(Number).sort((a, b) => a - b);
  let sizeMatches = 0, priceSimilarity = 0;
  for (const { price, variants } of styles) {
    if (price && price > 0) priceSimilarity += Math.min(item.price, price) / Math.max(item.price, price);
    if (pair?.length !== 2) continue;
    if (variants.some(({ title }) => {
      const match = title.normalize("NFKC").match(sizePattern);
      if (!match || (!match[2] && !match[4])) return false;
      const dims = [centimeters(match[1], match[2] || match[4]), centimeters(match[3], match[4] || match[2])];
      return dims.sort((a, b) => a - b).every((d, i) => Math.abs(pair[i] - d) <= pair[i] * 0.08);
    })) sizeMatches++;
  }
  // Each style can support multiple sizes, but only votes once per size.
  return { sizeMatches, priceSimilarity };
}

export function analyzeAmazon(samples: AmazonSample[], products: Product[], settings: AmazonSettings, t: Translate): AmazonAnalysis {
  const siteRows = samples.filter(sample => sample.site === settings.site);
  const evidence = collectEvidence(siteRows);
  const themes = summarizeEvidence(evidence, t);
  const picks: AmazonPick[] = [];
  const families = evidence.map(row => row.members.map(member => member.asin));
  const catalog = candidates(products, t);
  for (const product of products) {
    const match = evidenceFor(product.id, evidence, t);
    if (!match) continue;
    const { score, matches, advantages } = match;
    const asins = match.families.flat();
    const relevant = comparableStyles(siteRows, match.families);
    const variants = bathVariants(product, settings.site) ?? catalog
      .filter(item => item.productId === product.id && local[item.sku])
      .map(item => ({ ...item, terms: local[item.sku][settings.site] }));
    const skus = variants
      .map(item => evaluate(item, settings, t))
      .map(sku => ({ sku, ...variantScore(sku, relevant) }))
      .sort((a, b) => Number(b.sku.eligible) - Number(a.sku.eligible)
        || b.sizeMatches - a.sizeMatches || b.priceSimilarity - a.priceSimilarity
        || b.sku.stock - a.sku.stock || a.sku.sku.localeCompare(b.sku.sku))
      .map(({ sku, sizeMatches }) => {
        if (sizeMatches) sku.reason += t(" · " + sizeMatches + " 款尺寸相近", " · Similar size in " + sizeMatches + " item(s)");
        return sku;
      });
    if (!skus.length) continue;
    const listed = skus.some(s => s.listed);
    const missing = skus.find(s => s.cost === undefined && s.stock > 0);
    const group = !skus[0].eligible ? missing ? "cost" : "excluded" :
      match.backup ? "backup" : listed ? "live" : "new";
    const reviewed = relevant.filter(style => style.variants.some(row => row.positive.length || row.negative.length)).length;
    const fit = match.support
      ? t(`${relevant.length} 款同类竞品中，${match.support} 款提到「${matches[0]}」，与本款卖点一致。`,
        `${match.support} of ${relevant.length} similar styles mention ${matches[0]}, a verified catalog feature.`)
      : t(`${relevant.length} 款竞品用途相符，具体卖点仍待核实。`, `${relevant.length} comparable styles. Features unverified.`);
    const reason = fit + (match.gap ? t(`上架前核实「${match.gap}」。`, ` Check ${match.gap} before listing.`) : "");
    let action: string;
    let detail = reason;
    switch (group) {
      case "cost":
        action = t("待补成本", "Check cost");
        detail = missing!.reason;
        break;
      case "excluded":
        action = t("暂不推荐", "On hold");
        detail = skus[0].reason;
        break;
      case "backup":
        action = t("核对用途", "Check intended use");
        detail = t("用途尚未确定，先核对样本和自家商品", "Confirm the use case against your catalog first");
        break;
      case "live":
        action = match.gap ? t("核实商品描述", "Review product details")
          : score >= 75 && reviewed ? t("强化主图卖点", "Highlight benefits")
          : t("补充规格说明", "Clarify dimensions");
        break;
      case "new":
        action = score >= 70 && reviewed >= 2 && !match.gap ? t("优先上架", "Prioritize launch")
          : t("小批试卖", "Small trial");
    }
    picks.push({ product, score, breakdown: match.breakdown, group, action, reason: detail, matches, advantages, skus, asins,
      families: asins.length > relevant.length ? match.families : undefined });
  }
  const breadth = (pick: AmazonPick) => pick.families?.length ?? pick.asins.length;
  picks.sort((a, b) => b.score - a.score || breadth(b) - breadth(a) || a.product.id.localeCompare(b.product.id));
  return { themes, picks, families: families.some(row => row.length > 1) ? families : undefined };
}
