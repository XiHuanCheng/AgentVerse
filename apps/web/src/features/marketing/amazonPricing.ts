import type { AmazonSample, AmazonSite } from "./amazonTypes";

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
