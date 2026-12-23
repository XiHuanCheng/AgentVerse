import { z } from "zod";
import { normalizeAmazonPrices } from "./amazonPricing";
import type { AmazonSample, AmazonSite } from "./amazonTypes";

const lines = z.array(z.string().trim().max(3000)).max(50).default([]);
const item = z.object({
  site: z.enum(["US", "JP"]),
  asin: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{10}$/),
  title: z.string().trim().min(1).max(1200),
  url: z.string().max(2048),
  capturedAt: z.string().max(40).refine(s => Number.isFinite(Date.parse(s))),
  price: z.number().finite().positive().optional(),
  sourcePrice: z.number().finite().positive().optional(),
  currency: z.enum(["USD", "JPY"]).optional(),
  rating: z.number().min(0).max(5).optional(),
  reviewCount: z.number().int().nonnegative().optional(),
  bullets: lines, positive: lines, negative: lines,
}).refine(row => (row.sourcePrice === undefined) === (row.currency === undefined));

export const importLimit = 2 * 1024 * 1024;
export function productUrl(site: AmazonSite, asin: string) {
  return "https://www.amazon." + (site === "US" ? "com" : "co.jp") + "/dp/" + asin;
}

// Only link to a canonical product page. Never render tracking URLs or HTML supplied by a file.
function validSource(sample: AmazonSample) {
  try {
    const url = new URL(sample.url);
    const domain = sample.site === "US" ? "amazon.com" : "amazon.co.jp";
    return url.protocol === "https:" && [domain, "www." + domain].includes(url.hostname)
      && !url.password && !url.username && !url.port
      && url.pathname.toUpperCase().split("/").includes(sample.asin);
  } catch { return false; }
}

function combine(a: string[], b: string[]) {
  return [...new Set([...a, ...b].filter(Boolean))].slice(0, 50);
}

export function parseAmazonImport(input: unknown) {
  const payload = z.object({ version: z.literal(1), items: z.array(z.unknown()).min(1).max(100) }).parse(input);
  const map = new Map<string, AmazonSample>();
  const quotes = new Map<string, AmazonSample>();
  let rejected = 0;
  for (const value of payload.items) {
    const parsed = item.safeParse(value);
    if (!parsed.success || !validSource(parsed.data)) {
      rejected++;
      continue;
    }
    const row = parsed.data;
    const key = row.site + row.asin;
    const existing = map.get(key);
    const first = existing && Date.parse(existing.capturedAt) > Date.parse(row.capturedAt) ? existing : row;
    const second = first === row ? existing : row;
    // Price recency is independent of the latest (potentially unpriced) review page.
    const previous = quotes.get(key);
    if ((row.sourcePrice != null || row.price != null)
      && (!previous || Date.parse(row.capturedAt) >= Date.parse(previous.capturedAt))) quotes.set(key, row);
    const quote = quotes.get(key);
    map.set(key, {
      ...first, url: productUrl(row.site, row.asin),
      price: quote?.price, sourcePrice: quote?.sourcePrice, currency: quote?.currency,
      rating: first.rating ?? second?.rating,
      reviewCount: first.reviewCount ?? second?.reviewCount,
      bullets: combine(first.bullets, second?.bullets ?? []),
      positive: combine(first.positive, second?.positive ?? []),
      negative: combine(first.negative, second?.negative ?? []),
    });
  }
  if (!map.size) throw new Error("NO_AMAZON_SAMPLES");
  return { samples: normalizeAmazonPrices([...map.values()]), rejected, merged: payload.items.length - map.size - rejected };
}

// Samples deliberately have no navigable URLs or real product identifiers.
export function exampleSamples(site: AmazonSite): AmazonSample[] {
  const rows = site === "US" ? [
    ["Coir front doormat 18 × 30 in", "Coconut fiber, removes dirt", "Scrapes mud off shoes", "Too thick under my door"],
    ["Low profile entryway door mat 45 × 75 cm", "Dirt trapping surface", "Cleans my shoes easily", "It catches on the door"],
    ["Washable bath mat", "Absorbent with non-slip backing", "Soft and dries quickly", "Slips on tile"],
    ["Non slip bathroom rug", "Water absorbent", "Soaks up water", "Takes too long to dry"],
    ["Kitchen runner mat", "Cushioned, long floor mat", "Comfortable while standing", "Too short"],
    ["Round wood side table", "Small spaces, rounded edge", "Perfect for my small apartment", ""],
  ] : [
    ["玄関マット ココヤシ 45×75cm", "泥落とし 天然繊維", "靴の砂がよく落ちる", "ドアに引っかかる"],
    ["薄型 玄関マット 45×75cm", "泥落とし", "汚れを落とす", "厚すぎてドアに引っかかる"],
    ["吸水バスマット", "吸水 滑り止め", "吸水性が良い", "滑りやすい"],
    ["浴室マット", "吸水 速乾", "柔らかい", "乾きにくい"],
    ["キッチンマット", "ロング クッション", "長さが良い", "短い"],
    ["木製サイドテーブル", "丸型 コンパクト", "省スペース", ""],
  ];
  return rows.map(([title, bullet, good, bad], i) => ({
    site, title, asin: "DEMO-" + (i + 1), url: "", capturedAt: "",
    price: (site === "US" ? [18.99, 21, 16, 18.99, 28, 49] : [2490, 1980, 2180, 2380, 3280, 6990])[i],
    bullets: [bullet], positive: [good], negative: bad ? [bad] : []
  }));
}
