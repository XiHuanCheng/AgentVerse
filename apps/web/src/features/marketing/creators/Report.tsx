import { useState } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, CircleHelp, Clapperboard, TrendingUp } from "lucide-react";
import { Drawer, usePanelValue } from "./CreatorPanel";
import { assignment, renewBundle, type Pair } from "./bundles";
import { BundleCosts } from "./BundleCosts";
import { bundleActual, bundleRate } from "./bundleEconomics";
import { PairCover, PairPlayer } from "./PairVideos";
import { creators, summarize, type Creator } from "./campaign";
import { CostBreakdown } from "./CostBreakdown";
import { defaultRate, performanceFor, settle, strengthRule } from "./economics";
import type { Item } from "./library";
import { Assistant, count, money, type Context } from "./shared";
import { VideoCover, VideoPlayer } from "./VideoMatches";
import { configure } from "./workflow";
import { reviewAdvice } from "./reviewAdvice";
import ui from "./creators.module.css";
import css from "./report.module.css";

const examples = ["alex", "jamie", "maya", "noah", "zoe"].map(id => creators.find(c => c.id === id)!);
const pct = (n: number) => n.toFixed(2) + "%";
const earnings = (n: number) => (n < 0 ? "−" : "") + money(Math.abs(n), 2);
const tone = (n: number) => n > 0 ? css.positive : n < 0 ? css.negative : undefined;

function published(creator: Creator, item: Item, round: number, signedRate?: number, pair?: Pair) {
  const fee = creator.counter ?? creator.fee;
  if (pair) {
    const rate = signedRate ?? bundleRate(creator, pair);
    return { creator, fee, rate, pair, result: bundleActual(creator, pair, fee, rate, round) };
  }
  const rate = signedRate ?? defaultRate(creator, item);
  const result = settle(item, fee, rate, performanceFor(creator, round, item));
  return { creator, fee, rate, result, pair: undefined };
}

const names = (ctx: Context, pair: Pair) => pair.map(key => ctx.catalog[key].product.name).join(" + ");
export type Post = ReturnType<typeof published>;

function PostDetail({ post, item, ctx, close }: { post: Post; item: Item; ctx: Context; close: () => void }) {
  const { t } = ctx;
  const { creator, result, fee, rate, pair } = post;
  const { views, likes, comments, shares, clicks, orders, returns, conversion, returnRate, strength, profit } = result;
  return <Drawer title={creator.name + t(" · 单条视频复盘", " · Post results")} t={t} close={close} actions={null}>
    {pair ? <PairPlayer row={creator} pair={pair} t={t} /> : <VideoPlayer row={creator} item={item} index={0} t={t} />}
    <section className={css.detail}>
      <div className={ui.between}>
        <h3>{t("发布后 7 天", "First 7 days")}</h3>
        <b className={tone(profit)}>{t("预估净收益 ", "Est. profit ")}{earnings(profit)}</b>
      </div>
      <dl className={css.metrics}>
        {[[t("播放", "Views"), views], [t("点赞", "Likes"), likes], [t("评论", "Comments"), comments],
          [t("分享", "Shares"), shares], [t("商品点击", "Clicks"), clicks], [t("下单", "Orders"), orders],
          [t("退货", "Returns"), returns], [t("有效订单", "Kept orders"), orders - returns]].map(([label, n]) =>
          <div key={label}><dt>{label}</dt><dd>{count(Number(n))}</dd></div>)}
      </dl>
      <p>{t("商品点击率", "Click-through")} {views ? pct(clicks / views * 100) : "—"} · {t("引导转化率", "Conversion")} {clicks ? pct(conversion) : "—"} · {t("退货率", "Return rate")} {orders ? pct(returnRate) : "—"}</p>
      <p>{profit === 0 ? t("本条视频刚好保本。", "This post broke even.") : profit > 0
        ? t("本条视频已覆盖各项测算成本。追加预算前，请核对退货记录和下方收支明细。", "This post covered the modeled costs. Check returns and the breakdown below before increasing spend.")
        : t("当前收入还没有覆盖成本。", "This post has not covered its costs. ") +
          (profit + fee > 0 ? t("其他条件不变时，固定费降至 ", "With other factors unchanged, break-even fees are ") + money(profit + fee, 2) + t(" 才能保本。", ".")
            : t("即使免固定费也难以盈利，先复核成交与退货。", "Review orders and returns before renewing, even at zero fees."))}</p>
      <h3>{t("内容营销力", "Content score")} · {strength}/100</h3>
      <small>{strengthRule(t)}</small>
    </section>
    <section>
      <h3>{t("单条视频收支", "Revenue and costs per post")}</h3>
      {pair ? <BundleCosts row={creator} pair={pair} result={result} fee={fee} rate={rate} ctx={ctx} />
        : <CostBreakdown result={result} fee={fee} rate={rate} item={item} t={t} />}
    </section>
  </Drawer>;
}

function VideoResults({ rows, item, ctx, open }: { rows: Post[]; item: Item; ctx: Context; open: (post: Post) => void }) {
  const { t } = ctx;
  const [rules, showRules] = useState(false);
  const labels = [
    t("达人 / 视频", "Creator / post"), t("播放", "Views"), t("点赞", "Likes"), t("商品点击", "Clicks"),
    t("引导转化率", "Conversion"), t("订单", "Orders"), t("退货率", "Return rate"),
    t("内容营销力", "Content score"), t("佣金", "Commission"), t("预估净收益", "Est. profit"),
  ];
  return <section className={ui.panel}>
    <div className={ui.heading}>
      <div className={ui.row}><Clapperboard size={17} /><h2>{t("已发布视频", "Published posts")} · {rows.length}</h2>
        <small>{t("点击查看单条收支", "Select a post for its costs")}</small></div>
      <button className={ui.link} aria-expanded={rules} onClick={() => showRules(!rules)}>
        <CircleHelp size={14} />{t("指标说明", "Metric definitions")}
      </button>
    </div>
    {rules && <div className={css.rules}>
      <p>{t("播放和点赞体现内容触达与观看反馈。商品点击统计视频专属链接的点击次数。引导转化率 = 归因订单 ÷ 商品点击。退货率 = 退货单 ÷ 归因订单。", "Views and likes show reach and audience response. Clicks come from the post’s product link. Conversion is orders per click. Return rate is returns per order.")}</p>
      <p><b>{t("内容营销力", "Content score")}</b>　{strengthRule(t)}</p>
      <p>{t("佣金按扣除退货后的净销售额结算。预估净收益 = 净销售额 − 总成本，成本含固定合作费、佣金、货品、样品、物流和平台费。", "Commission is based on sales after refunds. Estimated profit deducts fees, commission, goods, samples, logistics and platform charges from net sales.")}</p>
    </div>}
    <div className={ui.scroll}>
      <table className={css.posts}>
        <thead><tr>
          {labels.map(v => <th scope="col" key={v}>{v}</th>)}
        </tr></thead>
        <tbody>{rows.map(post => {
          const { creator, rate, result: r, pair } = post;
          return <tr key={creator.id}>
            <td><button className={css.post} aria-label={creator.name + t(" · 查看单条收支", " · View earnings")} onClick={() => open(post)}>
              <span className={css.cover}>{pair ? <PairCover row={creator} pair={pair} />
                : <VideoCover row={creator} item={item} index={0} />}</span>
              <span><b>{creator.name}</b>{pair ? <small className={css.pairTitle}>{names(ctx, pair)}</small>
                : <small title={r.title} lang="en">{r.title}</small>}</span>
            </button></td>
            <td data-label={labels[1]}>{count(r.views)}</td>
            <td data-label={labels[2]}>{count(r.likes)}</td>
            <td data-label={labels[3]}>{count(r.clicks)}</td>
            <td data-label={labels[4]}>{r.clicks ? pct(r.conversion) : "—"}</td>
            <td data-label={labels[5]}>{count(r.orders)}</td>
            <td data-label={labels[6]}>{r.orders ? pct(r.returnRate) : "—"}</td>
            <td data-label={labels[7]}><span className={css.score}>{r.strength}<i><span style={{ width: r.strength + "%" }}/></i></span></td>
            <td data-label={labels[8]}>{money(r.commission, 2)}<small>{rate}%</small></td>
            <td data-label={labels[9]}><b className={tone(r.profit)}>{earnings(r.profit)}</b><ChevronRight size={14} /></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}

function Renewal({ ctx, rows, result, sample, open }: {
  ctx: Context; rows: Post[]; result: ReturnType<typeof summarize>; sample: boolean; open: (post: Post) => void;
}) {
  const { t, state, save } = ctx;
  const { item, goal, budget, round } = state;
  const { prior, winner } = result;
  const leader = rows.find(r => r.creator.id === winner);
  const metric = goal === "orders" ? t("每单固定费", "Fixed CPA") : t("千次播放固定费", "Fixed CPM");
  const cost = ({ fee, result: r }: Post) => goal === "orders"
    ? r.orders ? money(fee / r.orders, 2) : t("暂无成交", "No orders")
    : r.views ? money(fee * 1000 / r.views, 2) : "—";
  const evidence = metric + " · " + rows.map(r => r.creator.name.split(" ")[0] + " " + cost(r)).join(" / ");
  const last = { goal, prior, evidence };
  const next = sample ? undefined : state.pairs ? renewBundle(state, last)
    : configure({ ...state, round: round + 1, last }, budget, goal, item, state.assetId);
  const renew = leader && leader.result.profit > 0 && next?.ids.includes(leader.creator.id);
  const picks = next?.ids.map(id => creators.find(c => c.id === id)!) ?? [];
  const actions = reviewAdvice(ctx, rows, sample ? "wagon" : item, next);
  const nextSpend = picks.reduce((sum, c) => sum + c.fee, 0);
  return <div className={ui.stack}>
    <section className={ui.panel}>
      <div className={ui.heading}>
        <div className={ui.row}><TrendingUp size={18} /><h2>{t("复盘 Agent", "Review agent")}</h2></div>
        {!sample && <Assistant ctx={ctx} task="review" rows={actions.map(({ post: { creator, fee, result: r, pair }, evidence, change, target }) => ({
          reviewNote: [evidence, change, target].join(" "),
          name: creator.name, video: pair ? names(ctx, pair) : r.title, topic: creator.topicEn, fee, views: r.views, clicks: r.clicks, orders: r.orders,
          likes: r.likes, returns: r.returns, conversion: r.conversion, returnRate: r.orders ? r.returnRate : undefined,
          commission: r.commission, totalCost: r.totalCost, profit: r.profit, strength: r.strength,
        }))} onResult={v => save({ ...state, review: v.text })} />}
      </div>
      <div className={css.actions}>
        <div className={css.columnNames}>
          <span>{t("调整顺序", "Priority")}</span><span>{t("发现的问题", "What happened")}</span>
          <span>{t("具体调整", "What to change")}</span><span>{t("7 天后验证", "7-day target")}</span>
        </div>
        {actions.map(({ post, priority, label, products, evidence, change, target }) =>
          <article className={css.action} key={post.creator.id}>
            <button onClick={() => open(post)} aria-label={post.creator.name + t(" · 核对收支", " · Check costs")}>
              <span data-priority={priority}>{label}</span><b>{post.creator.name}<ChevronRight size={13} /></b>
              <small>{products}</small>
            </button>
            <p>{evidence}</p>
            <p><small>{t("具体调整", "Action")}</small>{change}</p>
            <p><small>{t("7 天后验证", "7-day target")}</small>{target}</p>
          </article>)}
        {!sample && state.review && <p className={ui.translation}><b>{t("模型解读", "AI analysis")}</b>　{state.review}</p>}
      </div>
    </section>
    {next && <aside className={css.next}>
      <div className={css.plan}>
        <div>
          {leader ? <h2>{renew ? t("优先续投 ", "Prioritize ") : t("本轮固定费效率最高 ", "Best fixed-fee efficiency ")}{leader.creator.name}</h2>
            : <h3>{t("暂无成交，先更换组合测试。", "No sales. Test a new mix.")}</h3>}
          <small>{evidence}</small>
        </div>
        <button className={ui.primary} onClick={() => save(next)}>{t("采纳下一轮方案", "Adopt next round")}<ArrowRight size={16} /></button>
      </div>
      <div className={ui.between}>
        <h3>{t("下一轮固定费", "Next round fees")} · {money(nextSpend)}</h3>
        <small>{t("剩余 ", "Left ")}{money(budget - nextSpend)}</small>
      </div>
      <div className={css.picks}>{picks.map(c => {
        const pair = assignment(next, c.id);
        return <div key={c.id} className={ui.between}>
          <span>{c.name} · {prior[c.id] === undefined ? t("试投", "Test") : t("续投", "Renew")}
            {pair && <small>{names(ctx, pair)}</small>}
          </span><b>{money(c.fee)}</b>
        </div>;
      })}</div>
      <small>{t("采纳后更新名单，报价和拍摄单需在建联时重新确认。", "Adopting updates the shortlist. Confirm fees and revise shot lists during outreach.")}</small>
    </aside>}
  </div>;
}

export function Report({ ctx, example = false, onBack }: { ctx: Context; example?: boolean; onBack?: () => void }) {
  const { t, state, selected } = ctx;
  const [history, showHistory] = useState(false);
  const [detail, open] = usePanelValue<Post | undefined>(undefined);
  const switchReport = (toHistory: boolean) => {
    open(undefined);
    showHistory(toHistory);
  };
  const sample = history || example;
  const item = sample ? "wagon" : state.item;
  // Build the example independently of the current campaign, including its payout rates.
  const rows = sample ? examples.map(c => published(c, "wagon", 1))
    : selected.filter(c => c.id !== state.missing).map(c =>
      published(c, item, state.round, state.rates?.[c.id], assignment(state, c.id)));
  const total = (key: "revenue" | "returns" | "refunds" | "commission" | "totalCost" | "profit") =>
    rows.reduce((sum, p) => sum + Math.round(p.result[key] * 100), 0) / 100;
  // Use the blended unit price so ROAS reflects the actual SKU mix.
  const units = rows.reduce((sum, p) => sum + p.result.orders, 0);
  const summary = summarize(rows.map(({ creator, fee, result }) => ({
    id: creator.id, fee, views: result.views, clicks: result.clicks, orders: result.orders,
  })), units ? total("revenue") / units : 0, sample ? "orders" : state.goal);
  const { views, clicks, orders, revenue, roas, cpa, spend } = summary;
  const profit = total("profit");
  const best = rows.reduce((a, b) => a.result.profit > b.result.profit ? a : b);
  const stats = [
    [t("成交额", "Gross sales"), money(revenue, 2), count(orders) + t(" 单", " orders")],
    [t("退货退款", "Refunds"), money(total("refunds"), 2), count(total("returns")) + t(" 单退货", " returns")],
    [t("达人佣金", "Commission"), money(total("commission"), 2), t("按净销售额结算", "On net sales")],
    [t("总成本", "Total costs"), money(total("totalCost"), 2), t("含固定费 ", "Incl. fees ") + money(spend)],
    [t("预估净收益", "Est. profit"), earnings(profit), t("净销售额减总成本", "Net sales less costs"), tone(profit)],
  ];
  return <div className={ui.stack}>
    <div className={css.switcher}>
      {example ? <button className={ui.link} onClick={onBack}><ArrowLeft size={15} />{t("返回达人库", "Back to creators")}</button> :
        <div className={ui.segment}>
          <button aria-pressed={!sample} onClick={() => switchReport(false)}>{t("本轮发布", "This round")}</button>
          <button aria-pressed={sample} onClick={() => switchReport(true)}>{t("历史示例 · 5 条视频", "Example · 5 posts")}</button>
        </div>}
      <h2>{sample && t("历史示例 · 户外折叠推车 · ", "Wagon example · ")}{t("发布后 7 天", "First 7 days")}</h2>
      <small>{count(views)} {t("播放", "views")} · {count(clicks)} {t("点击", "clicks")}</small>
    </div>
    <div className={css.totals}>{stats.map(([label, value, detail, style]) => <div key={label}>
      <small>{label}</small><strong className={style}>{value}</strong><small>{detail}</small>
    </div>)}</div>
    {!sample && state.missing && <p className={ui.warning}>{selected.find(c => c.id === state.missing)?.name}
      {t(" 未交片，不计入本次花费与业绩。", " did not submit. Excluded from spend and results.")}</p>}
    <Renewal ctx={ctx} rows={rows} result={summary} sample={sample} open={open} />
    <VideoResults key={sample ? "example" : "campaign"} rows={rows} item={item} ctx={ctx} open={open} />
    {detail && <PostDetail post={detail} item={item} ctx={ctx} close={() => open(undefined)} />}
    <div className={css.attribution}>
      <span>{t("专属链接模拟归因 · 订单与成交额按退货前统计", "Simulated link attribution · Gross orders and sales before returns")}</span>
      <span>{t("固定费 / 订单", "Fees / order")} <b>{cpa === null ? "—" : money(cpa, 2)}</b></span>
      <span>{t("成交额 / 固定费", "Gross sales / fees")} <b>{roas === null ? "—" : roas.toFixed(2) + "×"}</b></span>
    </div>
    {sample ? <div className={ui.notice}><TrendingUp size={17} />
      <span><b>{best.creator.name}</b>{t(" 的单条净收益最高，预估 ", " earned the most per post at an estimated ")}{earnings(best.result.profit)}
        {t("。此示例只读，不影响当前活动。", ". This read-only example does not affect your campaign.")}</span>
    </div> : null}
  </div>;
}
