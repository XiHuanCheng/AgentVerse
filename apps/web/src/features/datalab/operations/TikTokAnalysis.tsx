"use client";

import { useState } from "react";
import { Database, MessageSquareText } from "lucide-react";
import { fields, metricChange, numberFor } from "./metrics";
import { tkAnalysis as report, tkTables, type TkRow } from "./tiktok-data";
import board from "./Dashboard.module.css";
import css from "./TikTokAnalysis.module.css";

const stages = {
  alert: "监控预警", reviewed: "已复盘", fixed: "已整改 · 待上架",
  relisted: "已重新上架 · 待复验", verified: "已复验",
};
type Props = { stage: keyof typeof stages; onOpenChat: () => void };
const series = ["views", "clicks", "clickConversion", "orders", "net"] as const;

function Summary({ stage, onOpenChat }: Props) {
  const verified = stage === "verified";
  const current = verified ? report.after : report.current;
  const previous = verified ? report.current : report.previous;
  return <section className={board.section}>
    <header className={css.summary}>
      <img width={44} height={44} src="/marketing/bath.webp" alt=""/>
      <div>
        <h2>泰国店 · 浴室吸水地垫
          <span data-done={verified && report.passed}>演练 · {stages[stage]}</span>
        </h2>
        <small>全渠道 · 2026 年 {verified ? "12/14–12/20 对比 12/07–12/13" : "12/07–12/13 对比 11/30–12/06"} · THB</small>
      </div>
      <button type="button" className={board.secondary} onClick={onOpenChat}>
        <MessageSquareText size={14}/>查看监控对话
      </button>
    </header>
    <dl className={css.kpis}>
      {series.map(key => {
        const metric = key === "net" ? "profit" : key;
        const delta = metricChange(metric, current[key], previous[key]);
        return <div key={key}>
          <dt>{key === "net" ? "贡献额" : fields[key]}</dt>
          <dd><strong>{numberFor(metric, current[key], "THB")}</strong></dd>
          <dd>上期 {numberFor(metric, previous[key], "THB")}</dd>
          <dd data-tone={delta?.tone}>{key === "net"
            ? (current.net > previous.net ? "+" : "") + numberFor("profit", current.net - previous.net, "THB")
            : delta?.text}</dd>
        </div>;
      })}
    </dl>
    {verified && <p className={css.verdict} data-done={report.passed}>{report.verification}</p>}
    {stage === "relisted" && <p className={css.verdict}>已重新上架「{report.replacement}」。当前显示整改前数据，请在监控对话中进行七天复验。</p>}
  </section>;
}

const tables = {
  joined: "关联明细", performance: "流量与成交", settlements: "结算",
  assets: "素材", creators: "达人合作", products: "商品", shops: "店铺",
};
type Table = keyof typeof tables;
const labels: Record<string, string> = {
  ...fields, id: "记录 ID", period: "周期", creator: "达人 / 账号", asset: "素材", channel: "渠道", audience: "人群",
  shop: "店铺", product: "商品",
  creatorId: "达人 ID", assetId: "素材 ID", shopId: "店铺 ID", productId: "商品 ID", name: "名称", currency: "币种",
  spec: "规格", price: "单价", partnership: "合作方式", commissionRate: "佣金率", completed: "完播量", net: "贡献额",
};
const joinedColumns = [
  "id", "period", "creator", "asset", "audience", "clickConversion", "orders", "net", "views", "completed",
  "completion", "clicks", "ctr", "carts", "checkouts", "checkoutRate", "revenue", "refunds", "refundRate",
  "profit", "adSpend", "commission", "channel", "assetId", "creatorId", "productId", "product", "shopId", "shop",
] as const satisfies readonly (keyof TkRow)[];

function format(key: string, value: unknown) {
  if (key === "period") return value === "current" ? "12/07–13" : "11/30–12/06";
  if (typeof value !== "number") return String(value ?? "—");
  if (key === "commissionRate") return value + "%";
  if (key === "price" || key === "net") return numberFor("profit", value, "THB");
  return key in fields ? numberFor(key as keyof typeof fields, value, "THB") : value.toLocaleString("zh-CN");
}

function Sources({ assetId, select }: { assetId: string; select: (id: string) => void }) {
  const [table, setTable] = useState<Table>("joined");
  const joined = report.rows.filter(row => !assetId || row.assetId === assetId);
  const rows: Record<Table, readonly Record<string, string | number>[]> = {
    joined,
    performance: tkTables.performance.filter(row => !assetId || row.assetId === assetId),
    settlements: tkTables.settlements.filter(row => joined.some(item => item.id === row.id)),
    assets: tkTables.assets.filter(row => !assetId || row.assetId === assetId),
    creators: tkTables.creators.filter(row => joined.some(item => item.creatorId === row.creatorId)),
    products: tkTables.products,
    shops: tkTables.shops,
  };
  const items = rows[table];
  const keys = table === "joined" ? joinedColumns : Object.keys(items[0] ?? {});
  return <section className={board.section}>
    <header className={board.sectionTitle}>
      <h3><Database size={15}/>预警数据明细<span>{items.length} 条</span></h3>
      <div className={css.filters}>
        <select aria-label="选择数据表" value={table} onChange={e => setTable(e.target.value as Table)}>
          {Object.entries(tables).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select aria-label="选择素材" value={assetId} onChange={e => select(e.target.value)}>
          <option value="">全部素材</option>
          {report.breakdown.map(item => <option key={item.assetId} value={item.assetId}>{item.assetId} · {item.asset}</option>)}
        </select>
      </div>
    </header>
    <div key={table + assetId} className={board.scroller + " " + css.table} tabIndex={0} role="region" aria-label={tables[table]}>
      <table>
        <thead><tr>{keys.map(key => <th scope="col" key={key} title={key}>{labels[key] ?? key}</th>)}</tr></thead>
        <tbody>{items.map((item, index) => <tr key={index}>
          {keys.map((key, i) => {
            const text = format(key, item[key]);
            return i ? <td key={key}>{text}</td> : <th key={key} scope="row">{text}</th>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <small className={css.caption}>按记录 ID 关联成交与结算，再通过素材 ID 匹配达人、商品和店铺。贡献额为扣除退款后的毛利减去广告费与达人佣金，未扣固定成本。金额单位为泰铢。</small>
  </section>;
}

export default function TikTokAnalysis(props: Props) {
  const [assetId, select] = useState("");
  const maxLoss = Math.max(1, ...report.breakdown.map(row => row.lostOrders));
  return <>
    <Summary {...props}/>
    <section className={board.section}>
      <header className={board.sectionTitle}>
        <h3>达人与素材对比</h3>
        <small>预警周 12/07–12/13 · 对比前 7 天</small>
      </header>
      <div className={css.split}>
        <div>
          <div className={css.columns}><span>账号 / 素材</span><span>点击成交率</span><span>预计少成交</span></div>
          {report.breakdown.map(row => <button type="button" key={row.assetId}
            className={css.columns} aria-pressed={assetId === row.assetId}
            onClick={() => select(assetId === row.assetId ? "" : row.assetId)}>
            <span><strong>{row.creator}</strong><small>{row.asset}</small></span>
            <span>{row.previous.clickConversion}% → {row.current.clickConversion}%</span>
            <span><i style={{ width: (row.lostOrders / maxLoss * 100) + "%" }}/>{row.lostOrders} 单</span>
          </button>)}
          <small className={css.caption}>预计缺口只累计低于上期转化水平的素材。选择素材可筛选下方明细。</small>
        </div>
        <aside className={css.insight}>
          <h3>异常定位</h3>
          <p>{report.diagnosis}</p>
          <h3>整改建议</h3>
          <p>{report.recommendation}</p>
        </aside>
      </div>
    </section>
    <Sources assetId={assetId} select={select}/>
  </>;
}
