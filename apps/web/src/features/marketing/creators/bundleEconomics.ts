import type { Creator } from "./campaign";
import type { Pair } from "./bundles";
import { defaultRate, forecast, performanceFor, settle } from "./economics";

type Settlement = ReturnType<typeof settle>;
type Signals = ReturnType<typeof performanceFor>;
export type BundleSettlement = Settlement & { parts: [Settlement, Settlement]; fees: [number, number] };

// Use one existing traffic model per post, then attribute purchases to its two links.
const scenario = (pair: Pair) => pair.includes("wagon") ? "wagon" : "throw";

export function bundleRate(row: Creator, pair: Pair) {
  return (defaultRate(row, scenario(pair)) + defaultRate(row, "throw")) / 2;
}

function split(pair: Pair, fee: number, rate: number, post: Settlement): BundleSettlement {
  const cents = Math.round(fee * 100);
  const half = Math.floor(cents / 2);
  const fees: [number, number] = [half / 100, (cents - half) / 100];
  const leadOrders = Math.round(post.orders * .6);
  const leadReturns = post.orders ? Math.round(post.returns * leadOrders / post.orders) : 0;
  const line = (i: 0 | 1) => {
    const share = (n: number, lead = Math.round(n * .6)) => i === 0 ? lead : n - lead;
    const signals: Signals = {
      title: post.title, views: share(post.views), clicks: share(post.clicks), likes: share(post.likes),
      shares: share(post.shares), comments: share(post.comments), orders: share(post.orders, leadOrders),
      returns: share(post.returns, leadReturns),
    };
    return settle(pair[i], fees[i], rate, signals);
  };
  const parts: [Settlement, Settlement] = [line(0), line(1)];
  // Keep the video-level rates and content score. Sum money in cents after per-SKU settlement.
  const fields = ["revenue", "refunds", "netSales", "commission", "goods", "shipping", "sample", "platform", "totalCost", "profit"] as const;
  const result = { ...post, parts, fees };
  for (const key of fields) result[key] = (Math.round(parts[0][key] * 100) + Math.round(parts[1][key] * 100)) / 100;
  return result;
}

export function bundleForecast(row: Creator, pair: Pair, fee: number, rate: number) {
  return split(pair, fee, rate, forecast(row, scenario(pair), fee, rate));
}

export function bundleActual(row: Creator, pair: Pair, fee: number, rate: number, round: number) {
  const item = scenario(pair);
  return split(pair, fee, rate, settle(item, fee, rate, performanceFor(row, round, item)));
}
