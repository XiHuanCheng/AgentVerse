import { z } from "zod";

export type AmazonSite = "US" | "JP";

// Version 1 of the collector's interchange format. Keep marketplace identity separate
// from the operator's language and from the local catalog's SKU.
export type AmazonSample = z.infer<typeof item>;

const text = z.string().refine(value => !value.includes("\0"));
const lines = z.array(text.trim().max(3000)).max(50).default([]);
const item = z.object({
  site: z.enum(["US", "JP"]),
  asin: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{10}$/),
  title: text.trim().min(1).max(1200),
  url: z.string().max(2048),
  capturedAt: text.max(40).refine(s => Number.isFinite(Date.parse(s))),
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

export function amazonCurrency(site: AmazonSite) {
  return site === "JP" ? "JPY" : "USD";
}

export function hasForeignPrice(sample: AmazonSample) {
  return sample.sourcePrice != null && sample.currency != null && sample.currency !== amazonCurrency(sample.site);
}

// price is always in marketplace currency. Recompute it from the original
// quote on each rate change so that stale conversions never affect ranking.
export function normalizeAmazonPrices(samples: AmazonSample[], usdJpy?: number): AmazonSample[] {
  return samples.map(sample => {
    const { price, currency, sourcePrice, ...unpriced } = sample;
    if (sourcePrice == null && currency == null) return sample; // Original v1: native prices only.
    if (sourcePrice == null || !Number.isFinite(sourcePrice) || sourcePrice <= 0
      || (currency !== "USD" && currency !== "JPY")) return unpriced;
    if (currency === amazonCurrency(sample.site)) return { ...sample, price: sourcePrice };

    const quote = { ...unpriced, sourcePrice, currency };
    if (!usdJpy || usdJpy <= 0 || !Number.isFinite(usdJpy)) return quote;
    // One USD buys usdJpy yen. Round only once, to whole yen or US cents.
    const amount = currency === "USD" ? sourcePrice * usdJpy : sourcePrice * 100 / usdJpy;
    const units = Math.round(amount + Number.EPSILON * amount);
    return Number.isSafeInteger(units) && units > 0
      ? { ...quote, price: currency === "USD" ? units : units / 100 }
      : quote;
  });
}
