import { useEffect, useRef, useState } from "react";
import { Sparkles, LoaderCircle } from "lucide-react";
import type { Asset, Translate } from "../types";
import { assist, type AssistInput } from "./assistant";
import { creators, type Creator, type rankCreators } from "./campaign";
import type { Campaign, Catalog, Message } from "./workflow";
import { assignment, skuKeys } from "./bundles";
import type { Item } from "./library";
import css from "./creators.module.css";

export type Profile = ReturnType<typeof rankCreators>[number];
export type Context = {
  t: Translate; locale: AssistInput["locale"]; state: Campaign;
  catalog: Catalog; editPairs?: () => void;
  offer: Catalog[Item]; asset: Asset; selected: Profile[];
  save: (state: Campaign) => void;
};

export const count = (n: number) => n.toLocaleString("en-US");
export const money = (n: number, decimals = 0) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", {
  minimumFractionDigits: decimals, maximumFractionDigits: decimals,
});

export function Identity({ row, t }: { row: Creator; t: Translate }) {
  const i = creators.findIndex(c => c.id === row.id);
  return <span className={css.identity}>
    <span className={css.avatar} aria-hidden style={{
      backgroundImage: i < 8 ? "url(/marketing/creators/avatars.webp)" : "url(/marketing/creators/roster.webp)",
      backgroundSize: i < 8 ? "400% 200%" : "600% 400%",
      backgroundPosition: i < 8 ? ((i % 4) * 100 / 3) + "% " + (i < 4 ? 0 : 100) + "%"
        : ((i - 8) % 6) * 20 + "% " + (Math.floor((i - 8) / 6) * 100 / 3) + "%",
    }} />
    <span><strong>{row.name}</strong><small>{t(row.topic, row.topicEn)}</small></span>
  </span>;
}

export function Budget({ total, limit, t }: { total: number; limit: number; t: Translate }) {
  return <div className={css.budget}>
    <div className={css.between}>
      <span>{t("合作费", "Fees")} <b>{money(total)}</b></span>
      <span className={total > limit ? css.warning : undefined}>
        {total > limit ? t("超出 ", "Over ") : t("剩余 ", "Left ")}{money(Math.abs(limit - total))}
      </span>
    </div>
    <div className={css.track}><i style={{ width: Math.min(100, total / Math.max(limit, 1) * 100) + "%" }} /></div>
  </div>;
}

// An editor owns exactly one request. Switching creator, stage or account unmounts it.
export function Assistant({ ctx, task, rows, onResult, creatorId }: {
  creatorId?: string;
  ctx: Context; task: AssistInput["task"]; rows: AssistInput["creators"];
  onResult: (value: Message) => void;
}) {
  const { t, locale, state, offer, asset } = ctx;
  const pending = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<"ready" | "waiting" | "failed">("ready");
  useEffect(() => () => pending.current?.abort(), []);
  if (typeof window !== "undefined" && window.location.protocol === "file:") return null;
  async function generate() {
    const controller = new AbortController();
    pending.current = controller;
    setStatus("waiting");
    try {
      const keys = creatorId ? assignment(state, creatorId) : task === "review" && state.pairs ? skuKeys : undefined;
      const products = keys?.map(key => ctx.catalog[key]);
      const result = await assist({
        locale, task, creators: rows, goal: state.goal,
        product: products?.map(p => p.product.name).join(" + ") ?? offer.product.name,
        price: products ? Number(products.reduce((sum, p) => sum + p.price, 0).toFixed(2)) : offer.price,
        reference: products?.map(p => p.assets[0]?.title ?? p.product.name).join(" / ") ?? asset.title,
        sellingPoint: products?.map(p => p.product.name + " · " + p.product.sellingPoint).join(" / ") ?? offer.product.sellingPoint,
      }, controller.signal);
      if (controller.signal.aborted) return;
      onResult({ text: result.text, translation: result.translation ?? "", source: "model" });
      setStatus("ready");
    } catch {
      if (!controller.signal.aborted) setStatus("failed");
    }
  }
  return <>
    <button type="button" disabled={status === "waiting"} onClick={generate} className={css.ai}>
      {status === "waiting" ? <LoaderCircle size={15} className={css.spin} /> : <Sparkles size={15} />}
      {status === "waiting" ? t("生成中…", "Generating…") :
        task === "review" ? t("AI 解读结果", "AI analysis") : task === "invite" ? t("AI 生成邀约", "AI invitation") : t("AI 生成催交", "AI reminder")}
    </button>
    {status === "failed" && <small className={css.warning} role="status">
      {t("模型暂不可用，已保留当前内容，可继续演示。", "Model unavailable. Continue with the current content.")}
    </small>}
  </>;
}
