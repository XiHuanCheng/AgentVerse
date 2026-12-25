import { catalog as studioProducts } from "../data";
import type { Translate } from "../types";
import { rankCreators, type Creator } from "./campaign";
import type { Campaign, Catalog } from "./workflow";

export const skuKeys = ["wagon", "throw", "chair", "pillow", "oak", "vase"] as const;
export type Sku = typeof skuKeys[number];
export type Pair = [Sku, Sku];

function defaults(): Pair[] {
  return [["wagon", "throw"], ["chair", "pillow"], ["oak", "vase"]];
}

export function skuName(sku: Sku, t: Translate) {
  return sku === "wagon" ? t("户外折叠推车", "Folding utility wagon") : studioProducts(t).find(p => p.id === sku)!.name;
}

export function assignment(state: Campaign, id: string) {
  return state.pairs?.[state.ids.indexOf(id)];
}

// Move a vacated pair to the first open slot. Existing creators retain their products.
export function alignPairs(current: Campaign, next: Campaign): Campaign {
  if (!current.pairs || current.pairs !== next.pairs || next.ids.length >= current.ids.length) return next;
  const free = current.pairs.filter((_, i) => !next.ids.includes(current.ids[i]));
  return { ...next, pairs: [...next.ids.map(id => assignment(current, id) ?? free.shift()!), ...free] };
}

// Ordered mock affinities for the six SKU audiences. The first name in each
// list has the strongest scene match. Other measures come from creator profiles.
const audiences: Record<Sku, string[]> = {
  wagon: ["jamie", "alex", "maya", "marcus", "ella", "chloe", "ruby", "diego"],
  throw: ["jamie", "maya", "chloe", "alex", "layla", "zoe", "hana", "ava"],
  chair: ["grace", "lily", "layla", "zoe", "theo", "hana", "ethan"],
  pillow: ["grace", "hana", "lily", "layla", "zoe", "chloe", "theo"],
  oak: ["ana", "lily", "grace", "ethan", "nora", "ava", "nina"],
  vase: ["ana", "nina", "noah", "ava", "iris", "grace", "lily"],
};

export function fitFor(row: Creator, pair: Pair) {
  const score = (sku: Sku) => {
    const position = audiences[sku].indexOf(row.id);
    if (position >= 0) return position === 0 ? 100 : 91 - position * 3;
    return sku === "wagon" ? row.fit : 52;
  };
  return Math.round(0.6 * score(pair[0]) + 0.4 * score(pair[1]));
}

export function concept(row: Creator, pair: Pair): [string, string] {
  const key = pair.join("-");
  if (key === "wagon-throw") {
    if (row.id === "jamie") return ["用推车把球具和针织毯拉到场边，再给看台上的家人披上毯子。", "Roll the gear to the sidelines, then unpack the throw for a chilly game."];
    return ["把针织毯装入推车，到达目的地后取出展开。", "Pack the throw in the wagon and unfold it at the last stop."];
  }
  if (key === "chair-pillow") return ["从空角落切到休闲椅，再加一只抱枕，拍出阅读角前后对比。", "Turn a bare corner into a reading nook with the armchair and cushion."];
  if (key === "oak-vase") return ["把鲜花插入陶土花器，摆上原木边几，拍出花束到家的效果。", "Arrange fresh stems in the clay vase and style it on the oak side table."];
  const [a, b] = pair.map(sku => skuName(sku, zh => zh));
  const [x, y] = pair.map(sku => skuName(sku, (_, en) => en));
  return ["延续" + row.topic + "的日常视角，先展示" + a + "的用法，再切到" + b + "的细节。",
    "Use your " + row.topicEn.toLowerCase() + " style to show the " + x.toLowerCase() + ", then cut to the " + y.toLowerCase() + "."];
}

function forPair(row: ReturnType<typeof rankCreators>[number], pair: Pair, state: Campaign) {
  const fit = fitFor(row, pair);
  const reach = Math.min(100, row.followers * row.us / 500000);
  const outcome = state.goal === "orders" ? Math.min(100, row.conversion * 20) : reach;
  const weight = state.goal === "orders" ? 0.5 : 0.3;
  const score = Math.round(weight * fit + 0.15 * row.us + (0.75 - weight) * outcome + 0.1 * Math.min(100, row.engagement * 12.5));
  const [angle, angleEn] = concept(row, pair);
  return { ...row, fit, score, angle, angleEn,
    why: "双品场景匹配 " + fit + " 分，" + row.us + "% 受众位于美国。" + angle,
    whyEn: "Pair fit " + fit + "/100 · " + row.us + "% US audience. " + angleEn };
}

export function suggestedPair(state: Campaign, row: Creator): Pair {
  const pairs = state.pairs ?? defaults();
  return assignment(state, row.id) ?? pairs[state.ids.length] ??
    pairs.reduce((a, b) => fitFor(row, a) >= fitFor(row, b) ? a : b);
}

export function rankBundle(state: Campaign) {
  return rankCreators(state.budget, state.goal).map(row => forPair(row, suggestedPair(state, row), state))
    .sort((a, b) => Number(b.affordable) - Number(a.affordable) || b.score - a.score);
}

export function recommendBundle(state: Campaign): Campaign {
  const pairs = state.pairs ?? defaults();
  const rows = rankCreators(state.budget, state.goal);
  const prior = state.last?.goal === state.goal ? state.last.prior : {};
  const [first, second, third] = pairs.map(pair => rows.map(row => ({
    id: row.id, fee: row.fee, score: forPair(row, pair, state).score + (prior[row.id] ?? 0),
  })));
  let best = { score: -Infinity, cost: Infinity, ids: [] as string[] };
  for (const a of first) for (const b of second) {
    if (a.id === b.id || a.fee + b.fee > state.budget) continue;
    for (const c of third) {
      const cost = a.fee + b.fee + c.fee;
      if (c.id === a.id || c.id === b.id || cost > state.budget) continue;
      const score = a.score + b.score + c.score;
      if (score > best.score || (score === best.score && cost < best.cost)) best = { score, cost, ids: [a.id, b.id, c.id] };
    }
  }
  return { ...state, pairs, ids: best.ids, stage: "pick", drafts: {}, rates: undefined,
    reminder: undefined, review: undefined, missing: undefined };
}

export function initialBundle(): Campaign {
  return recommendBundle({ item: "wagon", assetId: "wagon-camp", goal: "orders", budget: 3000,
    round: 1, stage: "pick", ids: [], drafts: {} });
}

export function renewBundle(state: Campaign, last: NonNullable<Campaign["last"]>) {
  return recommendBundle({ ...state, last, round: state.round + 1 });
}

export function bundleDraft(row: Creator, pair: Pair, catalog: Catalog, t: Translate) {
  const name = row.name.split(" ")[0];
  const [a, b] = pair.map(sku => skuName(sku, (_, en) => en));
  const [x, y] = pair.map(sku => skuName(sku, zh => zh));
  const [zh, en] = concept(row, pair);
  const brief = [
    "0–3s  #ad · Open with your usual " + row.topicEn.toLowerCase() + " setup.",
    "3–6s  Show the " + a + " in use.",
    "6–9s  Introduce the " + b + " in close-up.",
    "9–12s  " + en,
    "12–15s  Show both products. Invite viewers to check both links.",
  ].join("\n");
  const products = pair.map(sku => catalog[sku].product.name).join(" + ");
  return {
    text: "Hi " + name + "! Your TikTok “" + row.video + "” gave us an idea for a 15-second sponsored post featuring our " +
      a + " and " + b + ". " + en + " We can send both samples and offer $" + row.fee + " for one post. Interested?",
    translation: name + "，你好！从你的《" + row.video + "》得到灵感，想邀请你拍一条 15 秒 TikTok，介绍" + x + "和" + y + "。" +
      zh + "我们寄出两件样品，单条合作费 " + row.fee + " 美元。有兴趣吗？",
    brief: t("拍摄商品", "Products") + " · " + products + "\n" + brief, source: "local" as const,
  };
}
