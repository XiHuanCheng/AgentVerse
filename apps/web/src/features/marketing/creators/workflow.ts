import { z } from "zod";
import { skuKeys } from "./bundles";
import type { Translate } from "../types";
import { creators, recommend, type Creator, type Goal } from "./campaign";
import { shootingBrief, type Item, type library } from "./library";

const creatorId = z.string().refine(id => creators.some(c => c.id === id));
const message = z.object({
  text: z.string(), translation: z.string(), source: z.enum(["local", "model", "edited"]),
});
const campaign = z.object({
  item: z.enum(["wagon", "throw"]), assetId: z.string(),
  budget: z.number().int().min(0).max(999999), goal: z.enum(["orders", "reach"]),
  round: z.number().int().positive(),
  stage: z.enum(["pick", "invite", "reply", "ship", "transit", "due", "delivered", "review"]),
  ids: z.array(creatorId).max(3).refine(ids => new Set(ids).size === ids.length),
  drafts: z.record(creatorId, message.extend({ brief: z.string() })),
  productDecision: z.string().max(120).optional(),
  pairs: z.array(z.tuple([z.enum(skuKeys), z.enum(skuKeys)])).length(3)
    .refine(pairs => new Set(pairs.flat()).size === 6).optional(),
  rates: z.record(creatorId, z.number().min(0).max(30)).optional(),
  reminder: message.optional(),
  review: z.string().optional(), missing: creatorId.optional(),
  last: z.object({
    goal: z.enum(["orders", "reach"]),
    prior: z.record(creatorId, z.number().min(-25).max(25)),
    evidence: z.string(),
  }).optional(),
});
export type Campaign = z.infer<typeof campaign>;
export type Message = z.infer<typeof message>;
export type Catalog = ReturnType<typeof library>;

export function initial(): Campaign {
  return {
    item: "wagon", assetId: "wagon-camp", budget: 2000, goal: "orders", round: 1,
    stage: "pick", ids: recommend(2000, "orders"), drafts: {},
  };
}

export function configure(current: Campaign, budget: number, goal: Goal, item: Item, assetId: string): Campaign {
  const base = item === current.item ? current : initial();
  const prior = base.last?.goal === goal ? base.last.prior : undefined;
  const ids = recommend(budget, goal, undefined, prior, item);
  return { ...base, budget, goal, item, assetId, ids, stage: "pick", drafts: {}, rates: undefined, reminder: undefined, review: undefined, missing: undefined };
}

export function restore(key: string, fallback: () => Campaign = initial): Campaign {
  try {
    const data = campaign.parse(JSON.parse(localStorage.getItem(key) ?? "null"));
    if (data.stage !== "pick") {
      if (data.pairs && data.ids.length !== 3) return fallback();
      if (!data.ids.length || !data.ids.every(id => data.drafts[id])) return fallback();
      if (data.missing && (data.stage !== "review" || data.ids.length < 2 || !data.ids.includes(data.missing))) return fallback();
      if (data.stage !== "invite" && data.stage !== "reply") {
        const cost = creators.filter(c => data.ids.includes(c.id)).reduce((n, c) => n + (c.counter ?? c.fee), 0);
        if (cost > data.budget) return fallback();
      }
    }
    return data;
  } catch {
    return fallback();
  }
}

export function invitation(row: Creator, offer: Catalog[Item], t: Translate) {
  const name = row.name.split(" ")[0];
  const wagon = offer.product.id === "wagon";
  const product = wagon ? "folding utility wagon" : "fringed knit throw";
  return {
    text: "Hi " + name + "! I loved your TikTok “" + row.video + "”. Would you be open to a 15-second sponsored TikTok featuring our " +
      product + "? Here's an idea. " + row.angleEn +
      " We can send a sample and offer $" + row.fee + " for one post. Does that work for you?",
    translation: name + "，你好！看了你的《" + row.video + "》，想邀请你为我们的" +
      (wagon ? "户外折叠推车" : "流苏针织毯") + "拍一条 15 秒 TikTok 商单。" + row.angle +
      "我们提供样品，单条合作费 " + row.fee + " 美元。有兴趣吗？",
    brief: shootingBrief(offer.product, row, t), source: "local" as const,
  };
}

export function followUp(row: Creator): Message {
  const name = row.name.split(" ")[0];
  return {
    text: "Hi " + name + "! Thanks for confirming delivery. Could you share a first cut of the 15-second TikTok or an updated timeline today? Happy to help with the shoot!",
    translation: name + "，你好！感谢确认收货。今天方便发来 15 秒视频初剪或更新交片日期吗？拍摄有任何问题都可以找我。",
    source: "local",
  };
}
