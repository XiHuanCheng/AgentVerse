import { useId, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Sparkles } from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { OpsDashboard, OpsFilter, OpsRow, OpsView } from "@datafoundry/contracts";
import {
  dimensions, fields, groupNames, metricChange, metricSets, numberFor, rankRows, withFilter,
  type DetailPage, type Dimension, type Group, type Metric,
} from "./metrics";
import css from "./Dashboard.module.css";

type Actions = {
  busy: boolean;
  onFilter(filter: OpsFilter): void;
  onAsk(prompt?: string): void;
};
type PanelProps = { data: OpsDashboard } & Actions;
type ChartProps = Pick<PanelProps, "data"> & { metric: Metric };

function Trend({ data, metric }: ChartProps) {
  const id = useId().replace(/:/g, "");
  const points = data.trend.map(day => ({
    date: day.date.slice(5).replace("-", "/"),
    current: day.metrics[metric],
    previous: day.previous?.[metric],
  }));
  return <section className={css.section}>
    <header className={css.sectionTitle}>
      <h3>{fields[metric]}趋势</h3>
      <span className={css.legend}><i/>本期{data.previous && <><i/>上期</>}</span>
    </header>
    <div className={css.trend} aria-label={fields[metric] + "逐日变化"}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={points} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#fb762e" stopOpacity={0.23}/>
              <stop offset="100%" stopColor="#fb762e" stopOpacity={0.01}/>
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#ede9e5" strokeDasharray="3 3"/>
          <XAxis dataKey="date" axisLine={false} tickLine={false} tickMargin={9} minTickGap={15} interval="preserveStartEnd" tick={{ fontSize: 11, fill: "#827870" }} />
          <YAxis width={66} axisLine={false} tickLine={false} tickCount={5}
            tickFormatter={v => numberFor(metric, Number(v), data.currency, true)} tick={{ fontSize: 11, fill: "#827870" }}/>
          <Tooltip contentStyle={{ borderRadius: 10, borderColor: "#eae3dc", fontSize: 12 }}
            formatter={v => numberFor(metric, Number(v), data.currency)} />
          {data.previous && <Area dataKey="previous" name="上期" type="monotone" stroke="#a09a94" strokeWidth={1.6} strokeDasharray="5 5" fill="none" isAnimationActive={false}/>}
          <Area dataKey="current" name="本期" type="monotone" stroke="#e85619" strokeWidth={2.3}
            fill={"url(#" + id + ")"} dot={points.length <= 14 ? { r: 2, fill: "#fff" } : false} activeDot={{ r: 4 }} isAnimationActive={false}/>
        </AreaChart>
      </ResponsiveContainer>
    </div>
  </section>;
}

const colors = ["#e95d21", "#efac46", "#2f937e", "#6472aa", "#b879a1", "#8faaa5", "#998779"];
function Share({ data, group, busy, onFilter }: Omit<PanelProps, "onAsk"> & { group: Dimension }) {
  const rows = rankRows(data.groups[group], "revenue", false);
  const total = data.totals.revenue;
  return <section className={css.section}>
    <header className={css.sectionTitle}><h3>{groupNames[group]}销售贡献</h3><small>{data.currency}</small></header>
    {total > 0 ? <div className={css.mixture}>
      <div className={css.donut}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <PieChart>
            <Pie data={rows} dataKey="metrics.revenue" nameKey="name" startAngle={90} endAngle={-270} innerRadius="69%" outerRadius="96%"
              strokeWidth={2} isAnimationActive={false}>
              {rows.map((row, i) => <Cell key={row.id} fill={colors[i % colors.length]}/>)}
            </Pie>
            <Tooltip formatter={v => numberFor("revenue", Number(v), data.currency)} contentStyle={{ fontSize: 12, borderRadius: 8 }}/>
          </PieChart>
        </ResponsiveContainer>
        <strong>{rows.length}<small>{groupNames[group]}</small></strong>
      </div>
      <div className={css.parts}>
        {rows.map((row, i) => <button key={row.id} type="button" disabled={busy}
          title={row.name + " · " + numberFor("revenue", row.metrics.revenue, data.currency)}
          onClick={() => onFilter(withFilter(data.filter, dimensions[group], row.id))}>
          <i style={{ backgroundColor: colors[i % colors.length] }}/><span>{row.name}</span>
          <b>{(100 * row.metrics.revenue / total).toFixed(1)}%</b>
        </button>)}
      </div>
    </div> : <p className={css.empty}>暂无销售额</p>}
  </section>;
}

const stages: Metric[] = ["visitors", "productViews", "carts", "checkouts", "orders"];
function Funnel({ data }: Pick<PanelProps, "data">) {
  const start = data.totals.visitors;
  return <section className={css.section}>
    <header className={css.sectionTitle}><h3>访客支付路径</h3><small>较上一步留存</small></header>
    <div className={css.funnel}>{stages.map((key, i) => {
      const n = data.totals[key];
      const previous = data.totals[stages[i - 1]];
      return <div key={key}>
        <span>{fields[key]}</span>
        <div><i style={{ width: (start ? Math.min(100, 100 * n / start) : 0) + "%" }}/></div>
        <b>{numberFor(key, n, data.currency)}</b>
        <small>{previous ? (100 * n / previous).toFixed(1) + "%" : "—"}</small>
      </div>;
    })}</div>
  </section>;
}

function Metrics({ data, metric, metrics, select }: ChartProps & { metrics: Metric[]; select(key: Metric): void }) {
  return <div className={css.metrics} aria-label="选择趋势指标">
    {metrics.map(key => {
      const delta = metricChange(key, data.totals[key], data.previous?.[key]);
      return <button key={key} type="button" aria-pressed={metric === key} onClick={() => select(key)}
        title={fields[key] + " " + numberFor(key, data.totals[key], data.currency) + (data.previous ? " · 上期 " + numberFor(key, data.previous[key], data.currency) : "")}>
        <span>{data.filter.platform === "tiktok" && key === "ctr" ? "商品点击率" : fields[key]}</span>
        <strong>{numberFor(key, data.totals[key], data.currency, true)}</strong>
        {delta ? <small data-tone={delta.tone}>{delta.text}</small> : <small>无上期数据</small>}
      </button>;
    })}
  </div>;
}

type TableProps = PanelProps & { rows: OpsRow[]; metrics: Metric[]; group: Group };

function BreakdownTable({ rows, metrics, group, data, busy, onFilter, onAsk }: TableProps) {
  const [sort, setSort] = useState({ key: metrics[0], ascending: metrics[0] === "daysCover" || metrics[0] === "onTime" });
  const [selected, select] = useState("");
  const ordered = rankRows(rows, sort.key, sort.ascending);
  const dimension = Object.hasOwn(dimensions, group) ? dimensions[group as Dimension] : undefined;
  const columns: Metric[] = ["revenue", "orders", "conversion", "margin", "profit", "refundRate", "aov", "repeatRate", "stock", "inbound", "daysCover", "onTime"];
  if (!ordered.length) return <p className={css.empty}>当前条件下没有{groupNames[group]}明细，请调整筛选范围。</p>;
  return <div className={css.scroller}>
    <table>
      <thead><tr>
        <th scope="col">{groupNames[group]}</th>
        {metrics.map(key => {
          const Icon = key !== sort.key ? ArrowUpDown : sort.ascending ? ArrowUp : ArrowDown;
          return <th key={key} scope="col" aria-sort={key !== sort.key ? "none" : sort.ascending ? "ascending" : "descending"}>
            <button type="button" onClick={() => setSort({ key, ascending: key === sort.key && !sort.ascending })}>{fields[key]} <Icon size={11}/></button>
          </th>;
        })}
        <th scope="col">明细</th>
      </tr></thead>
      {ordered.map(row => {
        const active = selected === row.id;
        const toggle = () => select(active ? "" : row.id);
        return <tbody key={row.id}>
          <tr data-current={active} onClick={toggle}>
            <th scope="row"><button type="button" className={css.object} aria-expanded={active}>
              {row.productId && <img loading="lazy" src={"/marketing/" + row.productId + ".webp"} alt="" width={36} height={36}/>}
              <span>{row.name}{row.detail && <small title={row.detail}>{row.detail}</small>}</span>
            </button></th>
            {metrics.map(key => <td key={key}>{numberFor(key, row.metrics[key], data.currency)}</td>)}
            <td><ChevronRight size={15} aria-hidden="true"/></td>
          </tr>
          {active && <tr><td colSpan={metrics.length + 2}>
            <div className={css.rowDetail}>
              {row.detail && <p>{row.detail}</p>}
              {row.previous && <p>毛利对比　{numberFor("profit", row.previous.profit, data.currency)} → {numberFor("profit", row.metrics.profit, data.currency)}　{metricChange("profit", row.metrics.profit, row.previous.profit)?.text}</p>}
              <dl>{columns.filter(k => !metrics.includes(k)).slice(0, 6).map(key =>
                <div key={key}><dt>{fields[key]}</dt><dd>{numberFor(key, row.metrics[key], data.currency)}</dd></div>
              )}</dl>
              <footer>
                {dimension && <button type="button" disabled={busy} onClick={() => onFilter(withFilter(data.filter, dimension, row.id))}>仅看该{groupNames[group]}</button>}
                <button type="button" disabled={busy} onClick={() => onAsk("请分析当前筛选下的" + groupNames[group] + "「" + row.name + "」" + (row.detail ? "（" + row.detail + "）" : "") + "表现，列出依据和下一步建议。")}>
                  <Sparkles size={13}/> AI 分析
                </button>
              </footer>
            </div>
          </td></tr>}
        </tbody>;
      })}
    </table>
  </div>;
}

const comparisons: Dimension[] = ["shop", "country", "category", "product", "channel", "audience"];
const comparisonMetrics: Metric[] = ["revenue", "orders", "visitors", "conversion", "margin", "refundRate"];
const audienceMetrics: Metric[] = ["revenue", "orders", "aov", "repeatRate", "ltv", "conversion"];

function Comparison(props: PanelProps) {
  const [group, setGroup] = useState<Dimension>("shop");
  const { data } = props;
  return <section className={css.section}>
    <header className={css.sectionTitle}>
      <h3>经营明细</h3>
      <div className={css.groupBy}>{comparisons.map(k => <button key={k} type="button"
        aria-pressed={k === group} onClick={() => setGroup(k)}>{groupNames[k]}</button>)}</div>
    </header>
    <BreakdownTable key={group} {...props} group={group} rows={data.groups[group]}
      metrics={group === "audience" ? audienceMetrics : comparisonMetrics}/>
  </section>;
}

export function Analytics({ view, detail, ...props }: PanelProps & { view: OpsView; detail?: DetailPage }) {
  const { data, busy, onAsk, onFilter } = props;
  const metrics = detail?.metrics ?? metricSets[view];
  const [metric, select] = useState<Metric>(metrics[0]);
  const distribution = data.filter.platform ? data.filter.channel ? "category" : "channel" : "platform";
  if (!data.groups.shop.length) return <div className={css.empty}>
    <strong>当前筛选没有匹配的经营记录</strong>
    <p>可切换店铺、商品或渠道查看其他数据。</p>
    <button type="button" disabled={busy} onClick={() => onFilter(view === "overview" ? { days: 7 } : { days: 7, platform: view })}>清空筛选</button>
  </div>;
  return <>
    {detail && ["keyword", "video", "live", "creator"].includes(detail.group) &&
      <small>下方指标和趋势汇总当前所选渠道，{groupNames[detail.group]}数据见明细表。</small>}
    <Metrics data={data} metric={metric} metrics={metrics} select={select}/>
    <div className={css.charts}>
      <Trend data={data} metric={metric}/>
      {detail?.funnel ? <Funnel data={data}/> : <Share data={data} busy={busy} group={distribution} onFilter={onFilter}/>}
    </div>
    {detail && <section className={css.section}>
      <header className={css.sectionTitle}>
        <h3>{detail.tab}</h3>
        <button type="button" disabled={busy} className={css.aiLink} onClick={() => onAsk(detail.question)}>
          <Sparkles size={14}/> AI 分析{groupNames[detail.group]}
        </button>
      </header>
      <BreakdownTable {...props} rows={data.groups[detail.group]} group={detail.group} metrics={detail.metrics}/>
    </section>}
    {!detail && <Comparison {...props}/>}
  </>;
}
