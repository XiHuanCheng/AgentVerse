import type { AmazonPick, AmazonSample, AmazonSite, AmazonSku, ListingMode } from "./amazonTypes";

export function amazonMoney(site: AmazonSite, amount: number): string {
  if (!Number.isFinite(amount)) return "—";
  const jp = site === "JP";
  const digits = jp ? 0 : 2;
  const value = Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
  return (amount < 0 ? "−" : "") + (jp ? "¥" : "$") + value;
}

function excerpt(text: string, limit: number) {
  return text.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+/giu, " ").replace(/\s+/gu, " ").trim().slice(0, limit);
}

export function reviewSource(samples: AmazonSample[], pick: AmazonPick, site: AmazonSite,
  field: "positive" | "negative", quote: string) {
  return samples.find(row => row.site === site && pick.asins.includes(row.asin) &&
    row[field].some(review => excerpt(review, 240).includes(quote)))?.asin;
}

function comparableMarket(pick: AmazonPick, samples: AmazonSample[], site: AmazonSite) {
  const related = new Set(pick.asins);
  const byId = new Map(samples.filter(row => row.site === site && related.has(row.asin)).map(row => [row.asin, row]));
  const groups = pick.families ?? Array.from(byId.keys(), id => [id]);
  const market = groups.flatMap(group => {
    const rows = group.flatMap(id => byId.get(id) ?? []);
    const snippets = (field: "bullets" | "positive" | "negative") =>
      [...new Set(rows.flatMap(row => row[field].map(text => excerpt(text, 240))).filter(Boolean))].slice(0, 4);
    const title = excerpt(rows[0]?.title ?? "", 180);
    return title ? [{ rows, title, bullets: snippets("bullets"), positive: snippets("positive"), negative: snippets("negative") }] : [];
  });
  const quality = (row: typeof market[number]) =>
    Number(!!row.negative.length) + Number(!!row.positive.length) + Number(!!row.bullets.length);
  market.sort((a, b) => quality(b) - quality(a));
  return market.slice(0, 12);
}

// Freeze only the evidence the draft will use. A later search must not change
// an accepted strategy, and quotes must still resolve to the original ASIN.
export function listingSamples(pick: AmazonPick, samples: AmazonSample[], site: AmazonSite): AmazonSample[] {
  return comparableMarket(pick, samples, site).flatMap(style => {
    const bullets = new Set(style.bullets), positive = new Set(style.positive), negative = new Set(style.negative);
    const take = (lines: string[], remaining: Set<string>) =>
      lines.map(line => excerpt(line, 240)).filter(line => remaining.delete(line));
    return style.rows.map(row => ({
      ...row, title: excerpt(row.title, 180), bullets: take(row.bullets, bullets),
      positive: take(row.positive, positive), negative: take(row.negative, negative),
    }));
  });
}

// Source links, stock, costs, scores and unrelated ASINs stay in the browser.
export function listingInput(pick: AmazonPick, sku: AmazonSku, samples: AmazonSample[], site: AmazonSite,
  mode: ListingMode, operator: "zh" | "en") {
  const { name, category, scene, sellingPoint } = pick.product;
  const product = { name, category, scene, sellingPoint, sku: sku.sku, spec: sku.spec };
  const market = comparableMarket(pick, samples, site).map(({ title, bullets, positive, negative }) =>
    ({ title, bullets, positive, negative }));
  return { site, mode, operator, product, market };
}
