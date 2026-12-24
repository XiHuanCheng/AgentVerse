import { ArrowRight, ChartNoAxesCombined, TrendingUp } from "lucide-react";
import { creators, performance, summarize } from "./campaign";
import { Assistant, count, Identity, money, type Context } from "./shared";
import { configure } from "./workflow";
import css from "./creators.module.css";

export function Report({ ctx }: { ctx: Context }) {
  const { offer, t, state, selected, save } = ctx;
  const { item, goal, budget, round, missing } = state;
  const ordersGoal = goal === "orders";
  const rows = selected.filter(c => c.id !== missing).map(c => {
    const fee = c.counter ?? c.fee;
    return { ...c, fee, ...performance(c.id, fee, round, item) };
  });
  const result = summarize(rows, offer.price, goal);
  const { views, clicks, orders, revenue, roas, cpa, spend, prior, winner } = result;
  const leader = rows.find(c => c.id === winner);
  const cost = (row: typeof rows[number]) => ordersGoal
    ? row.orders ? money(row.fee / row.orders, 2) : t("暂无成交", "No orders")
    : money(row.fee * 1000 / row.views, 2);
  const metric = ordersGoal ? t("每单成本", "CPA") : t("千次播放成本", "CPM");
  const evidence = metric + " · " + rows.map(c => c.name.split(" ")[0] + " " + cost(c)).join(" / ");
  const next = configure({ ...state, round: round + 1, last: { goal, prior, evidence } }, budget, goal, item, state.assetId);
  const renew = leader && next.ids.includes(leader.id);
  const nextSpend = creators.filter(c => next.ids.includes(c.id)).reduce((sum, c) => sum + c.fee, 0);
  const max = Math.max(1, ...rows.map(c => ordersGoal ? c.orders : c.views));
  const stats = [
    [t("合作费", "Spend"), money(spend)], [t("归因订单", "Orders"), count(orders)],
    [t("成交额", "Revenue"), money(revenue, 2)], [metric, ordersGoal ? cpa === null ? "—" : money(cpa, 2) : money(spend * 1000 / views, 2)],
    [t("成交额倍数", "ROAS"), roas?.toFixed(2) + "×"],
  ];
  return <div className={css.stack}>
    <div className={css.stats}>{stats.map(([name, value]) =>
      <div key={name}><small>{name}</small><strong>{value}</strong></div>)}</div>
    <div className={css.grid}>
      <section className={css.panel}>
        <div className={css.heading}>
          <div className={css.row}><ChartNoAxesCombined size={18} /><h2>{t("发布后 7 天", "First 7 days")}</h2></div>
          <small>{count(views)} {t("播放", "views")} · {count(clicks)} {t("点击", "clicks")}</small>
        </div>
        <div className={css.scroll}>
          <table className={css.table}>
            <thead><tr>{[t("已发布", "Published"), t("合作费", "Fees"), t("播放", "Views"), t("点击", "Clicks"), t("订单", "Orders"), metric].map(v => <th key={v}>{v}</th>)}</tr></thead>
            <tbody>{rows.map(c => <tr key={c.id}>
              <td><Identity row={c} t={t} /></td><td>{money(c.fee)}</td><td>{count(c.views)}</td>
              <td>{count(c.clicks)}</td><td>{c.orders}</td>
              <td className={c.id === winner ? css.success : undefined}><b>{cost(c)}</b></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className={css.pad}>
          <h3>{ordersGoal ? t("归因订单对比", "Attributed orders") : t("播放量对比", "Video views")}</h3>
          {rows.map(c => <div key={c.id} className={css.bar}>
            <span>{c.name.split(" ")[0]}</span>
            <div className={css.track}><i style={{ width: (ordersGoal ? c.orders : c.views) / max * 100 + "%" }} /></div>
            <b>{count(ordersGoal ? c.orders : c.views)}</b>
          </div>)}
          {missing && <p className={css.warning}>{selected.find(c => c.id === missing)?.name}{t(" 未交片，不计入本次花费与业绩。", " did not submit. Excluded from spend and results.")}</p>}
          <small>{t("模拟专属链接归因，每单一件，无退款。只计已发布视频的合作费，不含样品和物流，成交额倍数不代表利润。", "Simulated link attribution. One item per order, no refunds. Fees for published posts only. ROAS excludes samples and shipping and does not measure profit.")}</small>
        </div>
      </section>
      <aside className={css.side}>
        <div className={css.heading}><div className={css.row}><TrendingUp size={18} /><h2>{t("复盘 Agent", "Review agent")}</h2></div>
          <Assistant ctx={ctx} task="review" rows={rows.map(c => ({
            name: c.name, video: c.video, topic: c.topicEn, fee: c.fee, views: c.views, clicks: c.clicks, orders: c.orders,
          }))} onResult={v => save({ ...state, review: v.text })} />
        </div>
        <div className={css.pad}>
          {leader ? <><h2>{renew ? t("优先续投 ", "Prioritize ") : t("本轮最高效 ", "Most efficient ")}{leader.name}</h2>
            <p>{leader.name.split(" ")[0]} {metric} {cost(leader)}{rows.length > 1 ? t("，本轮资金效率最高。", ", the most efficient use of budget.") : t("。", ".")}
              {rows.filter(c => c.id !== winner && !next.ids.includes(c.id)).map(c =>
                <span key={c.id}>{t(" 暂停 ", " Pause ")}{c.name.split(" ")[0]}{t("，", ", ")}{metric} {cost(c)}{t("。", ".")}</span>)}</p></>
            : <h3>{t("暂无成交，先更换组合测试。", "No sales. Test a new mix.")}</h3>}
          {state.review && <p className={css.translation}><b>{t("模型解读", "AI analysis")}</b>　{state.review}</p>}
          <h3>{t("下一轮建议", "Next round")} · {money(nextSpend)}</h3>
          {next.ids.map(id => {
            const c = creators.find(person => person.id === id)!;
            return <div key={id} className={css.fee}>
              <span>{c.name} · {prior[id] === undefined ? t("试投", "Test") : t("续投", "Renew")}</span><b>{money(c.fee)}</b>
            </div>;
          })}
          <button className={css.primary} onClick={() => save(next)}>{t("采纳下一轮方案", "Adopt next round")}<ArrowRight size={16} /></button>
          <small>{t("剩余预算 ", "Remaining ")}{money(budget - nextSpend)}{t("。费用按初始报价预估，需重新确认。", ". Confirm new offers before spending.")}</small>
        </div>
      </aside>
    </div>
  </div>;
}
