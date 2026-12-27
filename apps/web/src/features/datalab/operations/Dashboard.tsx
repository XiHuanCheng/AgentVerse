"use client";

import { useState } from "react";
import { ArrowUpRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, FileText, ListChecks, PanelRight, RotateCcw, SlidersHorizontal, Sparkles } from "lucide-react";
import type { OpsAlert, OpsDashboard, OpsFilter, OpsPlatform, OpsRecord, OpsView } from "@datafoundry/contracts";
import { PlatformIcon } from "./PlatformIcon";
import { Analytics } from "./Analytics";
import TikTokAnalysis from "./TikTokAnalysis";
import { useTikTokMonitor, monitorSteps } from "./TikTokMonitor";
import { fields, numberFor, pages, platforms, titles, withFilter } from "./metrics";
import css from "./Dashboard.module.css";

type DashboardProps = {
  view: OpsView;
  data: OpsDashboard;
  records: OpsRecord[];
  busy: boolean;
  onFilter: (filter: OpsFilter) => void;
  onTask: (alert: OpsAlert) => void;
  onAsk: (prompt?: string, target?: "report") => void;
  onRecord: (sessionId: string) => void;
  onBack: () => void;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
};

const nextActions = {
  draft: "确认方案", confirmed: "模拟执行", executed: "七天复验", reviewed: "查看结果",
};
const statuses = {
  draft: "报告草稿", confirmed: "已确认", executed: "已模拟执行", reviewed: "已复验",
};
const workflows: Record<OpsPlatform, [string, string, string]> = {
  amazon: ["检查广告投入", "排查搜索词", "调整竞价与否定词"],
  tiktok: ["对比视频表现", "拆解达人转化", "更换投放素材"],
  temu: ["检查库存水位", "核对在途与履约", "创建补货单"],
  shopify: ["排查结账漏斗", "核对运费与时效", "调整配送展示"],
};
const reportPrompt = "生成当前筛选范围的经营报告。注明两期日期、币种与样本量，拆解销售额、毛利和转化变化。按店铺、商品和渠道找出贡献或拖累最大的对象，列出分母和对照数据。区分已确认的事实与原因假设，缺少可比数据时说明限制。按影响排序给出整改动作和七天复验标准。";
const unique = (items: string[]) => Array.from(new Set(items));

function Filters({ view, data, onFilter, busy }: Pick<DashboardProps, "view" | "data" | "onFilter" | "busy">) {
  const [expanded, setExpanded] = useState(false);
  const f = data.filter;
  const shops = data.shops.filter(s => !f.platform || s.platform === f.platform);
  const products = data.products.filter(p => !f.category || p.category === f.category);
  const selects = (key: keyof OpsFilter, label: string, choices: (string | { id: string; name: string })[]) => {
    const value = String(f[key] ?? "");
    const current = choices.find(c => (typeof c === "string" ? c : c.id) === value);
    const name = typeof current === "object" ? current.name : current ?? "全部" + label;
    return <label className={css.picker} data-chosen={!!value && key !== "days"} key={key} title={name}>
      {key === "days" && <CalendarDays size={14}/>}
      <span>{name}</span>
      <ChevronDown size={12}/>
      <select aria-label={label} value={value} onChange={e => onFilter(withFilter(f, key, e.target.value))}>
        {key !== "days" && <option value="">全部{label}</option>}
        {choices.map(c => typeof c === "string"
          ? <option key={c} value={c}>{c}</option>
          : <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>;
  };
  const extra = [f.productId, f.category, f.channel, f.audience].filter(Boolean).length;
  const modified = extra || f.days !== 7 || f.country || f.shopId || (view === "overview" && f.platform);
  return <fieldset className={css.filters} disabled={busy} aria-label="经营数据筛选">
    {selects("days", "时间", [7, 14, 30, 90].map(n => ({ id: String(n), name: "近 " + n + " 天" })))}
    {view === "overview" && selects("platform", "平台", Object.entries(platforms).map(([id, name]) => ({ id, name })))}
    {selects("country", "国家", unique(shops.map(s => s.country)))}
    {selects("shopId", "店铺", shops.filter(s => !f.country || s.country === f.country))}
    <button type="button" className={css.switch} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <SlidersHorizontal size={13}/> 筛选{extra ? " · " + extra : ""}
    </button>
    {!!modified && <button type="button" className={css.clear} onClick={() =>
      onFilter(view === "overview" ? { days: 7 } : { days: 7, platform: view })}><RotateCcw size={12}/> 重置</button>}
    {expanded && <div className={css.filters}>
      {selects("category", "品类", unique(data.products.map(p => p.category)))}
      {selects("productId", "商品", products)}
      {selects("channel", "渠道", data.channels)}
      {selects("audience", "人群", data.audiences)}
    </div>}
    {!expanded && extra > 0 && <button type="button" className={css.applied} onClick={() => setExpanded(true)}>
      {[f.category, data.products.find(p => p.id === f.productId)?.name, f.channel, f.audience].filter(Boolean).join("  /  ")}
    </button>}
    <span className={css.range}>{data.startDate} 至 {data.endDate} · {data.currency}</span>
  </fieldset>;
}

function DailyTasks({ props, full = false }: { props: DashboardProps; full?: boolean }) {
  const { data, busy, onTask, records, onRecord } = props;
  const monitor = useTikTokMonitor();
  return <section className={css.taskPanel}>
    <header className={css.sectionTitle}>
      <h2><ListChecks size={17}/>今日关注{data.alerts.length > 0 && <span>{data.alerts.length}</span>}</h2>
      <small>近 7 天 · 店铺商品预警</small>
    </header>
    <div className={css.tasks} data-count={data.alerts.length}>
      {data.alerts.map(alert => {
        const record = records.find(r => r.task === alert.platform);
        const shop = data.shops.find(s => s.id === alert.shopId);
        const product = data.products.find(p => p.id === alert.productId);
        const { metric, platform } = alert;
        const watch = platform === "tiktok" && alert.shopId === "tiktok-th" && alert.productId === "bath" ? monitor : null;
        const open = () => watch ? watch.open("chat") : record ? onRecord(record.sessionId) : onTask(alert);
        const activeStep = watch ? watch.index + 1 : record ? { draft: 2, confirmed: 3, executed: 4, reviewed: 5 }[record.status] : 0;
        const steps = watch ? monitorSteps : [...workflows[platform].slice(0, 2), "确认方案", workflows[platform][2], "七天复验"];
        return <article key={platform} className={css.task}>
          <button type="button" className={css.case} data-task={platform} disabled={busy}
            onClick={open} title={alert.evidence}>
            <img width={52} height={52} src={"/marketing/" + alert.productId + ".webp"} alt={product?.name ?? ""}/>
            <span>
              <small><PlatformIcon platform={platform} size={14}/>{platforms[platform]} · {product?.name}</small>
              <strong>{watch && watch.index >= 3 ? "泰国站 · 浴室吸水地垫已重新上架" : alert.title}</strong>
            </span>
            <span className={css.next}>{watch ? watch.action : record ? nextActions[record.status] : "去分析"}<ChevronRight size={14}/></span>
          </button>
          {data.alerts.length === 1 && <div className={css.taskInfo}>
            <p>{watch && watch.index >= 3 ? "整改前 · " : ""}{alert.evidence}</p>
            {full && <p>{alert.recommendation}</p>}
            <ol>{steps.map((label, i) =>
              <li key={label} data-step={i < activeStep ? "done" : i === activeStep ? "current" : undefined}>
                <b>{i + 1}</b>{label}
              </li>)}</ol>
          </div>}
          {(data.alerts.length > 1 || record || watch) && <footer>
            {data.alerts.length > 1 && <small>{fields[metric]}　{numberFor(metric, alert.previous, shop?.currency ?? "USD")} → <b>{numberFor(metric, alert.current, shop?.currency ?? "USD")}</b></small>}
            {watch && <button type="button" disabled={busy} onClick={() => watch.open("analysis")}>查看多表分析</button>}
            {watch && <button type="button" disabled={busy} onClick={() => record ? onRecord(record.sessionId) : onTask(alert)}>
              {record ? "打开 AI 报告" : "向 AI 追问"}</button>}
            {record && !watch && <button type="button" disabled={busy} onClick={() => onTask(alert)}><RotateCcw size={11}/>重新演练</button>}
          </footer>}
        </article>;
      })}
      {!data.alerts.length && <div className={css.calm}>
        当前筛选范围没有匹配的商品预警。可以生成经营报告，继续查看店铺表现。
      </div>}
    </div>
  </section>;
}

function Brief({ view, data, busy, onAsk }: Pick<DashboardProps, "view" | "data" | "busy" | "onAsk">) {
  const sampleQuestion = {
    overview: "不同国家的毛利表现如何？哪些店铺需要优先排查？",
    amazon: "哪些搜索词花费高、成交少？",
    tiktok: "达人合作值得续约吗？按点击成交率、每单佣金、扣佣后毛利和复购订单占比对比，说明样本量和复验条件。",
    temu: "考虑在途库存后，哪些商品优先补货？",
    shopify: "大件家具的配送费用与结账流失是否相关？",
  }[view];
  return <section className={css.brief}>
    <h2><Sparkles size={16}/> AI 经营简报</h2>
    <p>{data.groups.shop.length} 家店铺 · {data.groups.product.length} 款商品</p>
    <button type="button" disabled={busy} className={css.question}
      onClick={() => onAsk(sampleQuestion)}>
      {sampleQuestion}<ArrowUpRight size={14}/>
    </button>
    <div className={css.briefActions}>
      <button type="button" className={css.primary} disabled={busy || !data.groups.shop.length}
        onClick={() => onAsk(reportPrompt, "report")}>生成经营报告</button>
      <button type="button" className={css.secondary} disabled={busy} onClick={() => onAsk()}>向 AI 提问</button>
    </div>
  </section>;
}

function History({ props, onlyTasks }: { props: DashboardProps; onlyTasks: boolean }) {
  const { data, records, busy, onRecord, onAsk } = props;
  const list = onlyTasks ? records.filter(r => r.task) : records;
  const monitor = useTikTokMonitor();
  const incident = monitor && monitor.index >= 1 && (props.view === "tiktok" || props.view === "overview") ? monitor : null;
  return <section className={css.section}>
    <header className={css.sectionTitle}>
      <h3>{onlyTasks ? "任务记录" : "复盘报告"}<span>{list.length + (incident ? 1 : 0)}</span></h3>
      {!onlyTasks && <button type="button" className={css.aiLink} disabled={busy || !data.groups.shop.length}
        onClick={() => onAsk(reportPrompt, "report")}><Sparkles size={14}/>生成经营报告</button>}
    </header>
    {incident && <button type="button" className={css.record} disabled={busy} onClick={() => incident.open("chat")}>
      <FileText size={17}/>
      <span><strong>TikTok Shop · 泰国店浴室吸水地垫转化复盘</strong>
        <small>店铺监控 · 6 张关联表 · 本机演练</small>
      </span>
      <small>{monitorSteps[incident.index]}完成</small>
      <time>{new Date(incident.times[incident.index]!).toLocaleDateString("zh-CN")}</time>
      <ChevronRight size={15}/>
    </button>}
    {!list.length && !incident && <p className={css.empty}>{onlyTasks ? "完成 AI 分析后，即可在这里继续处理任务。" : "本次演练还没有保存的报告，发送分析问题后将在这里显示。"}</p>}
    {list.map(row => {
      const shop = data.shops.find(s => s.id === row.filter.shopId);
      const time = new Date(row.updatedAt);
      return <button type="button" className={css.record} key={row.sessionId} disabled={busy} onClick={() => onRecord(row.sessionId)}>
        <FileText size={17}/>
        <span><strong>{row.title}</strong>
          <small>{shop?.name ?? titles[row.view]} · 近 {row.filter.days} 天 · 第 {row.revision} 版</small>
        </span>
        <small data-status={row.status}>{statuses[row.status]}</small>
        <time dateTime={row.updatedAt}>{time.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
        <ChevronRight size={15}/>
      </button>;
    })}
  </section>;
}

function Board(props: DashboardProps) {
  const { data, view, onBack, busy, onToggleAssistant, assistantOpen } = props;
  const monitor = useTikTokMonitor();
  const linked = view === "tiktok" ? monitor : null;
  const overview = view === "overview";
  const details = overview ? [] : pages[view];
  const first = overview ? "经营总览" : "经营概览";
  const tabs = [first, ...(linked ? ["多表分析"] : []), ...details.map(d => d.tab), "运营任务", "复盘报告"];
  const [tab, setTab] = useState(() => linked?.showAnalysis ? "多表分析" : first);
  const detail = details.find(d => d.tab === tab);
  const taskTab = tab === "运营任务";
  const reportTab = tab === "复盘报告";
  const briefing = !detail && !reportTab;
  const count = props.records.filter(record => record.status === "executed").length;
  return <section className={css.workspace} aria-label={titles[view]} aria-busy={busy}>
    <div className={css.bar}>
      <button type="button" className={css.icon} aria-label="返回数据任务" title="返回数据任务" onClick={onBack}><ChevronLeft size={17}/></button>
      <PlatformIcon platform={view} size={19}/>
      <h1>{overview ? "跨境平台运营" : titles[view]}</h1>
      <span className={css.demo}>瑞和科技 · 演练数据</span>
      <button type="button" className={css.assistant} aria-expanded={assistantOpen} onClick={onToggleAssistant}>
        <PanelRight size={15}/>AI 助手
      </button>
    </div>
    <nav className={css.tabs} aria-label={titles[view] + "页面"}>
      {tabs.map(name => <button key={name} type="button" aria-current={tab === name ? "page" : undefined} onClick={() => setTab(name)}>
        {name}
        {name === "运营任务" && count > 0 && <small aria-hidden>{count}</small>}
      </button>)}
    </nav>
    <div className={css.viewport} key={tab}>
      <div className={css.body}>
        {linked && tab === "多表分析" ? (
          <TikTokAnalysis stage={linked.stage} onOpenChat={() => linked.open("chat")}/>
        ) : <>
        {!reportTab && <Filters {...props}/>}
        {briefing && <div className={css.attention}><DailyTasks props={props} full={taskTab}/><Brief {...props}/></div>}
        {(taskTab || reportTab) ? <History props={props} onlyTasks={taskTab}/> :
          <Analytics view={view} data={data} busy={busy} detail={detail} onAsk={props.onAsk} onFilter={props.onFilter}/>}
        </>}
      </div>
    </div>
  </section>;
}

export default function Dashboard(props: DashboardProps) {
  return <Board {...props} key={props.view}/>;
}
