import { useState } from "react";
import { Calculator, ChevronRight, FileVideo, Package, CheckCircle2 } from "lucide-react";
import { Drawer } from "../MediaPreview";
import { CostBreakdown } from "./CostBreakdown";
import { defaultRate, forecast } from "./economics";
import { count, Identity, money, type Context, type Profile } from "./shared";
import { VideoMatches } from "./VideoMatches";
import css from "./creators.module.css";
import ui from "./outreach.module.css";

export function estimate(ctx: Context, row: Profile) {
  const { state } = ctx;
  const fee = state.stage === "invite" ? row.fee : row.counter ?? row.fee;
  const rate = state.rates?.[row.id] ?? defaultRate(row, state.item);
  return { row, fee, rate, result: forecast(row, state.item, fee, rate) };
}

type Terms = ReturnType<typeof estimate>;

const signedProfit = (n: number) => (n < 0 ? "−" : "") + money(Math.abs(n), 2);

function talkingPoints(row: Profile, wagon: boolean) {
  const opening: Record<string, string> = wagon ? {
    alex: "How do I get a tent and two sleeping bags from the trunk to camp?",
    jamie: "Soccer balls, water bottles, folding chairs. How do we get it all to the sidelines?",
    maya: "A picnic for six means carrying a whole lot more than a blanket.",
    noah: "A dozen plants, one garden bed, and the tools are still in the garage.",
    grace: "Here’s how I bring cushions and plants all the way to my front door.",
    leo: "The camera bag’s packed. What about the tripod?",
    zoe: "Toys, snacks, a beach mat. Who else packs this much for a park day?",
    ryan: "Three outfits and a block between shoots. Here’s how I move everything.",
  } : {
    alex: "Here’s my favorite spot for coffee outside the tent.",
    jamie: "A chilly morning in the bleachers calls for an extra layer.",
    maya: "Here’s what I pull out of the picnic basket when the sun goes down.",
    grace: "My reading nook was missing one thing.",
    zoe: "Movie night starts with a spot on the couch.",
  };
  const hook = opening[row.id] ?? ("A quick behind-the-scenes tip from my latest video, “" + row.video + "”.");
  return "#ad · " + hook + (wagon
    ? " I load my gear into this wagon and fold it down when I’m done. Tap the product link to see how it works."
    : " Look at the chunky knit and the fringe on this throw. Tap the product link for a closer look.");
}

export function CreatorPack({ ctx, row }: { ctx: Context; row: Profile }) {
  const { t, offer, state, asset } = ctx;
  const [open, show] = useState(false);
  const shipped = ["transit", "due", "delivered"].includes(state.stage);
  return <>
    <button className={ui.link} onClick={() => show(true)} aria-haspopup="dialog">
      <FileVideo size={15} />{t("样品与资料包", "Sample & kit")} · {t("5 条视频", "5 videos")}<ChevronRight size={13} />
    </button>
    {open && <Drawer t={t} title={t("样品与资料包", "Sample & creator kit")} close={() => show(false)} actions={null}>
      <div className={css.between}>
        <Identity row={row} t={t} />
        <b className={shipped ? css.success : css.muted}>{shipped ? t("资料已发送", "Kit sent") : t("寄样时发送", "Send with sample")}</b>
      </div>
      <div className={ui.product}>
        <img src={asset.url} alt={asset.title} />
        <div>
          <h3>{offer.product.name} × 1</h3>
          <small>{t("建议零售价", "List price")} {money(offer.price, 2)} · {asset.title}</small>
          <p>{offer.product.sellingPoint}</p>
        </div>
      </div>
      <section>
        <h3>{t("拍摄方向", "Creative direction")}</h3>
        <small>{t("参考近期视频", "Based on")} · {row.video}</small>
        <p>{t(row.angle, row.angleEn)}</p>
      </section>
      <section>
        <h3>{t("英文口播话术", "English voiceover")}</h3>
        <p className={css.translation} lang="en">{talkingPoints(row, state.item === "wagon")}</p>
      </section>
      <details className={css.details}>
        <summary>{t("15 秒拍摄单", "15s shot list")} · {asset.title}</summary>
        <p lang="en">{state.drafts[row.id].brief}</p>
      </details>
      <VideoMatches row={row} item={state.item} t={t} pack />
    </Drawer>}
  </>;
}

export function Contract({ ctx, terms, follow, validRate }: {
  ctx: Context; terms: Terms; follow: boolean; validRate: (ok: boolean) => void;
}) {
  const { t, save, state } = ctx;
  const { row, fee, rate, result } = terms;
  const [showCost, open] = useState(false);
  const [rateText, edit] = useState(String(rate));
  const reply = state.stage === "reply";
  const pending = state.stage === "ship";
  const transit = state.stage === "transit";
  const valid = (value: string) => value !== "" && Number(value) >= 0 && Number(value) <= 30 && Number.isInteger(Number(value) * 10);
  const status = reply ? row.counter ? t("达人加价", "Counteroffer") : t("接受邀约", "Accepted")
    : pending ? t("已签约 · 待寄样", "Signed · Ready to ship")
    : transit ? t("运输中", "In transit")
    : follow ? t("已签收 · 待交片", "Received · Awaiting cut") : t("已交片", "Submitted");

  return <div className={css.pick}>
    <div className={css.between}>
      <Identity row={row} t={t} />
      <b className={(reply && row.counter) || follow ? css.warning : css.success}>{status}</b>
    </div>
    {reply ? <p lang="en">{row.counter
      ? "Thanks for reaching out! I can do one sponsored TikTok for " + money(fee) + ". Would that fit your budget?"
      : "Love this idea! Happy to do one TikTok for " + money(fee) + ". Please send the sample and brief."}</p> :
      <div className={ui.tracking}>
        <span><Package size={15} />{ctx.offer.product.name} × 1</span>
        {!pending && <span>DEMO-{state.round}-{row.id.toUpperCase()}</span>}
        <span className={pending ? css.muted : css.success}>{!pending && <CheckCircle2 size={14} />}
          {pending ? t("资料包待发送", "Kit pending") : t("资料包已发送", "Kit sent")}
        </span>
      </div>}
    <div className={ui.terms}>
      <div><small>{t("固定合作费", "Flat fee")}</small>{reply && row.counter && <s>{money(row.fee)}</s>}<b>{money(fee)}</b></div>
      <div><small>{t("佣金率", "Rate")}</small>
        {reply ? <label className={ui.input}>
          <input type="number" min="0" max="30" step="0.1" inputMode="decimal" value={rateText}
            aria-label={row.name + t(" 佣金率", " commission rate")} aria-invalid={!valid(rateText)}
            onChange={e => {
              const value = e.target.value;
              edit(value);
              validRate(valid(value));
              if (valid(value)) save({ ...state, rates: { ...state.rates, [row.id]: Number(value) } });
            }} />%
        </label> : <b>{rate}%</b>}
      </div>
      <div><small>{t("预计佣金", "Est. commission")}</small><b>{money(result.commission, 2)}</b></div>
      <div><small>{t("预计净收益", "Est. profit")}</small>
        <b className={result.profit < 0 ? css.warning : css.success}>{signedProfit(result.profit)}</b>
      </div>
    </div>
    {reply && !valid(rateText) && <small role="alert" className={css.warning}>{t("请输入 0–30% 的佣金率，最多一位小数。", "Enter a rate from 0 to 30% with up to one decimal.")}</small>}
    <div className={ui.links}>
      <button className={ui.link} aria-haspopup="dialog" onClick={() => open(true)}><Calculator size={15} />{t("成本明细", "Cost breakdown")}</button>
      <CreatorPack ctx={ctx} row={row} />
      <details className={ui.history}>
        <summary>{t("建联记录", "Messages")}</summary>
        <p lang="en">{state.drafts[row.id].text}</p>
        {row.id === state.ids.at(-1) && state.reminder && !follow && <p lang="en">{state.reminder.text}</p>}
      </details>
    </div>
    {showCost && <Drawer title={t("成本明细 · 七天预估", "7-day forecast")} t={t} close={() => open(false)} actions={null}>
      <div className={css.between}><Identity row={row} t={t} /><small>{ctx.offer.product.name}</small></div>
      <section>
        <h3>{t("预计订单", "Orders")} {result.orders} · {t("预计退货", "Returns")} {result.returns}</h3>
        <small>{t("取 5 条匹配历史视频的播放量中位数，按美区受众、场景匹配和 2% 点击率预估点击。", "Estimates use median views across five matched past posts, US audience share, content fit and a 2% click rate.")}</small>
        <p>{count(result.views)} × {row.us}% × {row.fit}% × 2% ≈ {count(result.clicks)} {t("点击", "clicks")}</p>
        <p>{count(result.clicks)} × {row.conversion}% ≈ {result.orders} {t("单", "orders")} · {t("假设退货率", "Assumed returns")} {state.item === "wagon" ? 8 : 6}%</p>
        <small>{t("推荐佣金率", "Suggested commission")} {defaultRate(row, state.item)}%
          {t("。推车起点为 8%，针织毯为 10%。历史成交率满 3% 加 2 个百分点，满 4% 改加 4 个百分点。",
            ". Start at 8% for wagons or 10% for throws. Add 2 points at 3% historical conversion or 4 points at 4%.")}</small>
      </section>
      <CostBreakdown result={result} fee={fee} rate={rate} t={t} item={state.item} />
    </Drawer>}
  </div>;
}

export function ForecastTotals({ ctx, estimates }: { ctx: Context; estimates: Terms[] }) {
  const { t } = ctx;
  const sum = (field: "netSales" | "commission" | "totalCost" | "profit") =>
    estimates.reduce((total, term) => total + Math.round(term.result[field] * 100), 0) / 100;
  const profit = sum("profit");
  return <div className={ui.summary} aria-live="polite">
    <h3>{t("七天收益预估", "7-day forecast")}</h3>
    <div>{t("扣退款后销售额", "Sales after refunds")}<b>{money(sum("netSales"), 2)}</b></div>
    <div>{t("预计总成本", "Estimated costs")}<b>{money(sum("totalCost"), 2)}</b></div>
    <div>{t("其中达人佣金", "Commission included")}<b>{money(sum("commission"), 2)}</b></div>
    <div>{t("预计净收益", "Estimated profit")}<b className={profit < 0 ? css.warning : css.success}>{signedProfit(profit)}</b></div>
  </div>;
}
