import { useState } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, CircleHelp, Clapperboard, TrendingUp } from "lucide-react";
import { Drawer } from "../MediaPreview";
import type { Translate } from "../types";
import { creators, summarize, type Creator } from "./campaign";
import { CostBreakdown } from "./CostBreakdown";
import { defaultRate, performanceFor, pricing, settle, strengthRule } from "./economics";
import type { Item } from "./library";
import { Assistant, count, money, type Context } from "./shared";
import { VideoCover, VideoPlayer } from "./VideoMatches";
import { configure } from "./workflow";
import ui from "./creators.module.css";
import css from "./report.module.css";

const examples = ["alex", "jamie", "maya", "noah", "zoe"].map(id => creators.find(c => c.id === id)!);
const pct = (n: number) => n.toFixed(2) + "%";
const earnings = (n: number) => (n < 0 ? "−" : "") + money(Math.abs(n), 2);
const tone = (n: number) => n > 0 ? css.positive : n < 0 ? css.negative : undefined;

function published(creator: Creator, item: Item, round: number, rate = defaultRate(creator, item)) {
  const fee = creator.counter ?? creator.fee;
  const result = settle(item, fee, rate, performanceFor(creator, round, item));
  return { creator, fee, rate, result };
}
type Post = ReturnType<typeof published>;

function PostDetail({ post, item, t, close }: { post: Post; item: Item; t: Translate; close: () => void }) {
  const { creator, result, fee, rate } = post;
  const { views, likes, comments, shares, clicks, orders, returns, conversion, returnRate, strength, profit } = result;
  return <Drawer title={creator.name + t(" · 单条视频复盘", " · Post results")} t={t} close={close} actions={null}>
    <VideoPlayer row={creator} item={item} index={0} t={t} />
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
        ? t("扣除退货和各项费用后仍有结余。下轮可复用此拍摄场景，小幅测试追加投放。", "This post covered refunds and costs. Test another video in this setting.")
        : t("当前收入还没有覆盖成本。", "This post has not covered its costs. ") +
          (profit + fee > 0 ? t("其他条件不变时，固定费降至 ", "With other factors unchanged, break-even fees are ") + money(profit + fee, 2) + t(" 才能保本。", ".")
            : t("即使免固定费也难以盈利，先复核成交与退货。", "Review orders and returns before renewing, even at zero fees."))}</p>
      <h3>{t("内容营销力", "Content score")} · {strength}/100</h3>
      <small>{strengthRule(t)}</small>
    </section>
    <section>
      <h3>{t("单条视频收支", "Revenue and costs per post")}</h3>
      <CostBreakdown result={result} fee={fee} rate={rate} item={item} t={t} />
    </section>
  </Drawer>;
}

function VideoResults({ rows, item, t }: { rows: Post[]; item: Item; t: Translate }) {
  const [detail, open] = useState<Post>();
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
          const { creator, rate, result: r } = post;
          return <tr key={creator.id}>
            <td><button className={css.post} aria-label={creator.name + t(" · 查看单条收支", " · View earnings")} onClick={() => open(post)}>
              <span className={css.cover}><VideoCover row={creator} item={item} index={0} /></span>
              <span><b>{creator.name}</b><small title={r.title} lang="en">{r.title}</small></span>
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
    {detail && <PostDetail post={detail} item={item} t={t} close={() => open(undefined)} />}
  </section>;
}

function Renewal({ ctx, rows, result }: { ctx: Context; rows: Post[]; result: ReturnType<typeof summarize> }) {
  const { t, state, save } = ctx;
  const { item, goal, budget, round } = state;
  const { prior, winner } = result;
  const leader = rows.find(r => r.creator.id === winner);
  const metric = goal === "orders" ? t("每单固定费", "Fixed CPA") : t("千次播放固定费", "Fixed CPM");
  const cost = ({ fee, result: r }: Post) => goal === "orders"
    ? r.orders ? money(fee / r.orders, 2) : t("暂无成交", "No orders")
    : r.views ? money(fee * 1000 / r.views, 2) : "—";
  const evidence = metric + " · " + rows.map(r => r.creator.name.split(" ")[0] + " " + cost(r)).join(" / ");
  const next = configure({ ...state, round: round + 1, last: { goal, prior, evidence } }, budget, goal, item, state.assetId);
  const renew = leader && leader.result.profit > 0 && next.ids.includes(leader.creator.id);
  const picks = next.ids.map(id => creators.find(c => c.id === id)!);
  const nextSpend = picks.reduce((sum, c) => sum + c.fee, 0);
  return <div className={css.renewal}>
    <section className={ui.panel}>
      <div className={ui.heading}>
        <div className={ui.row}><TrendingUp size={18} /><h2>{t("复盘 Agent", "Review agent")}</h2></div>
        <Assistant ctx={ctx} task="review" rows={rows.map(({ creator, fee, result: r }) => ({
          name: creator.name, video: r.title, topic: creator.topicEn, fee, views: r.views, clicks: r.clicks, orders: r.orders,
          likes: r.likes, returns: r.returns, conversion: r.conversion, returnRate: r.orders ? r.returnRate : undefined,
          commission: r.commission, totalCost: r.totalCost, profit: r.profit, strength: r.strength,
        }))} onResult={v => save({ ...state, review: v.text })} />
      </div>
      <div className={css.insight}>
        {leader ? <><h2>{renew ? t("优先续投 ", "Prioritize ") : t("本轮固定费效率最高 ", "Best fixed-fee efficiency ")}{leader.creator.name}</h2>
          <p>{evidence}</p>
          {leader.result.profit <= 0 && <small>{t("计入全部成本后尚未盈利，续投前建议下调报价。", "The post has not turned a profit. Negotiate a lower fee before renewing.")}</small>}
        </> : <h3>{t("暂无成交，先更换组合测试。", "No sales. Test a new mix.")}</h3>}
        {state.review && <p className={ui.translation}><b>{t("模型解读", "AI analysis")}</b>　{state.review}</p>}
      </div>
    </section>
    <aside className={css.next}>
      <div className={ui.between}>
        <h3>{t("下一轮固定费", "Next round fees")} · {money(nextSpend)}</h3>
        <small>{t("剩余 ", "Left ")}{money(budget - nextSpend)}</small>
      </div>
      {picks.map(c => <div key={c.id} className={ui.between}>
        <span>{c.name} · {prior[c.id] === undefined ? t("试投", "Test") : t("续投", "Renew")}</span><b>{money(c.fee)}</b>
      </div>)}
      <button className={ui.primary} onClick={() => save(next)}>{t("采纳下一轮方案", "Adopt next round")}<ArrowRight size={16} /></button>
      <small>{t("按目标与固定费效率推荐，报价需重新确认。", "Based on fixed-fee efficiency. Reconfirm quotes before spending.")}</small>
    </aside>
  </div>;
}

export function Report({ ctx, example = false, onBack }: { ctx: Context; example?: boolean; onBack?: () => void }) {
  const { t, state, selected } = ctx;
  const [history, showHistory] = useState(false);
  const sample = history || example;
  const item = sample ? "wagon" : state.item;
  // Build the example independently of the current campaign, including its payout rates.
  const rows = sample ? examples.map(c => published(c, "wagon", 1))
    : selected.filter(c => c.id !== state.missing).map(c => published(c, item, state.round, state.rates?.[c.id]));
  const summary = summarize(rows.map(({ creator, fee, result }) => ({
    id: creator.id, fee, views: result.views, clicks: result.clicks, orders: result.orders,
  })), pricing[item].price, sample ? "orders" : state.goal);
  const { views, clicks, orders, revenue, roas, cpa, spend } = summary;
  const total = (key: "returns" | "refunds" | "commission" | "totalCost" | "profit") =>
    rows.reduce((sum, p) => sum + Math.round(p.result[key] * 100), 0) / 100;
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
          <button aria-pressed={!sample} onClick={() => showHistory(false)}>{t("本轮发布", "This round")}</button>
          <button aria-pressed={sample} onClick={() => showHistory(true)}>{t("历史示例 · 5 条视频", "Example · 5 posts")}</button>
        </div>}
      <h2>{sample && t("历史示例 · 户外折叠推车 · ", "Wagon example · ")}{t("发布后 7 天", "First 7 days")}</h2>
      <small>{count(views)} {t("播放", "views")} · {count(clicks)} {t("点击", "clicks")}</small>
    </div>
    <div className={css.totals}>{stats.map(([label, value, detail, style]) => <div key={label}>
      <small>{label}</small><strong className={style}>{value}</strong><small>{detail}</small>
    </div>)}</div>
    {!sample && state.missing && <p className={ui.warning}>{selected.find(c => c.id === state.missing)?.name}
      {t(" 未交片，不计入本次花费与业绩。", " did not submit. Excluded from spend and results.")}</p>}
    <VideoResults key={sample ? "example" : "campaign"} rows={rows} item={item} t={t} />
    <div className={css.attribution}>
      <span>{t("专属链接模拟归因 · 订单与成交额按退货前统计", "Simulated link attribution · Gross orders and sales before returns")}</span>
      <span>{t("固定费 / 订单", "Fees / order")} <b>{cpa === null ? "—" : money(cpa, 2)}</b></span>
      <span>{t("成交额 / 固定费", "Gross sales / fees")} <b>{roas === null ? "—" : roas.toFixed(2) + "×"}</b></span>
    </div>
    {sample ? <div className={ui.notice}><TrendingUp size={17} />
      <span><b>{best.creator.name}</b>{t(" 的单条净收益最高，预估 ", " earned the most per post at an estimated ")}{earnings(best.result.profit)}
        {t("。此示例只读，不影响当前活动。", ". This read-only example does not affect your campaign.")}</span>
    </div> : <Renewal ctx={ctx} rows={rows} result={summary} />}
  </div>;
}
