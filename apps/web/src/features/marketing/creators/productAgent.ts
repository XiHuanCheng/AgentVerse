import { z } from "zod";
import { requestEnvelope } from "../../../lib/config-api/client";
import type { Translate } from "../types";
import { creators, type Creator, type Goal } from "./campaign";
import { concept, fitFor, skuKeys, type Pair, type Sku } from "./bundles";
import type { Context } from "./shared";
import type { Catalog } from "./workflow";

export type ProductPlan = { pairs: Pair[]; reasons: string[]; scores: number[] };
const scenes: Record<Sku, string> = {
  wagon: "outing", throw: "outing", chair: "reading", pillow: "reading", oak: "arrangement", vase: "arrangement",
};

// A discovery profile may already carry a different pair's fit. Always score
// against the original profile so swapping products does not change the inputs.
function productScore(row: Creator, pair: Pair, catalog: Catalog, goal: Goal) {
  const original = creators.find(c => c.id === row.id) ?? row;
  const [lead, other] = pair;
  const sameScene = scenes[lead] === scenes[other];
  const leadFirst = catalog[lead].price >= catalog[other].price;
  const fit = fitFor(original, pair);
  const base = goal === "orders" ? .75 * fit + .1 * Math.min(100, row.conversion * 20)
    : .65 * fit + .2 * Math.min(100, row.followers * row.us / 500000);
  return Math.round(base + (sameScene ? 11 : 0) + (leadFirst ? 4 : 0));
}

// The three people are fixed here, unlike recommendBundle which selects people.
// Evaluate every valid six-slot assignment instead of greedily filling the first pair.
export function recommendProducts(rows: Creator[], catalog: Catalog, goal: Goal, t: Translate): ProductPlan {
  if (rows.length !== 3 || new Set(rows.map(c => c.id)).size !== 3) return { pairs: [], reasons: [], scores: [] };
  const options = rows.map(row => skuKeys.flatMap(a => skuKeys.filter(b => b !== a).map(b => {
    const pair: Pair = [a, b];
    return { pair, score: productScore(row, pair, catalog, goal) };
  })));
  let highest = -1;
  let best: Pair[] = [];
  function assign(pairs: Pair[], score: number) {
    if (pairs.length === rows.length) {
      if (score > highest) { best = pairs; highest = score; }
      return;
    }
    const taken = new Set(pairs.flat());
    for (const option of options[pairs.length]) {
      if (option.pair.some(key => taken.has(key))) continue;
      assign([...pairs, option.pair], score + option.score);
    }
  }
  assign([], 0);
  return {
    pairs: best,
    scores: best.map((pair, i) => productScore(rows[i], pair, catalog, goal)),
    reasons: best.map((pair, i) => {
      const row = rows[i];
      const [zh, en] = concept(row, pair);
      return t(row.topic + " · " + zh, row.topicEn + " · " + en);
    }),
  };
}

const response = z.object({
  recommendations: z.array(z.object({
    creatorId: z.string(), products: z.tuple([z.enum(skuKeys), z.enum(skuKeys)]),
    reason: z.string().trim().min(2).max(180),
  })).length(3),
});

export async function modelProducts(ctx: Context, signal: AbortSignal): Promise<ProductPlan> {
  const { catalog, selected, state, locale } = ctx;
  const raw = await requestEnvelope<unknown>("/api/v1/marketing/creator-assist", {
    method: "POST", signal: AbortSignal.any([signal, AbortSignal.timeout(14_000)]),
    body: JSON.stringify({
      task: "products", locale, goal: state.goal,
      creators: selected.map(({ id, topicEn, video, conversion, engagement }) => ({
        id, topic: topicEn, video, conversion, engagement,
      })),
      products: skuKeys.map(id => {
        const { product, price } = catalog[id];
        return { id, name: product.name, feature: product.sellingPoint, price };
      }),
    }),
  });
  const { recommendations } = response.parse(raw);
  const ordered = selected.map(row => recommendations.find(r => r.creatorId === row.id));
  const pairs = ordered.flatMap(r => r ? [r.products] : []);
  if (pairs.length !== 3 || new Set(pairs.flat()).size !== 6) throw new Error("Invalid product allocation");
  return { pairs, reasons: ordered.map(r => r!.reason),
    scores: pairs.map((pair, i) => productScore(selected[i], pair, catalog, state.goal)) };
}
