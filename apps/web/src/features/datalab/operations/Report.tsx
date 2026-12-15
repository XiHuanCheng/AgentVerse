"use client";

import { Check, Pencil, Play, RotateCcw } from "lucide-react";
import type { OpsCommand, OpsDraft, OpsState } from "@datafoundry/contracts";
import { useState } from "react";
import { fields, numberFor } from "./metrics";
import css from "./Panel.module.css";

const labels = {draft:"待确认", confirmed:"已确认", executed:"已模拟执行", reviewed:"已复验"};
const result = {improved:"有所改善", stable:"变化不明显", watch:"仍需优化"};
const changes = {amazon:"单次竞价与否定词", tiktok:"投放素材与泰语脚本", temu:"补货单", shopify:"运费展示与弃购提醒"};

function Trend({values, label}: {values:number[]; label:string}) {
  if (!values.length) return null;
  const high = Math.max(...values), low = Math.min(...values);
  const points = values.map((v,i)=>[2 + 296*i/Math.max(1,values.length-1),high===low ? 29 : 52-46*(v-low)/(high-low)]);
  return <svg role="img" aria-label={label} viewBox="0 0 300 60" className={css.trend}>
    <path d="M2 6H298 M2 29H298 M2 52H298" stroke="#eee7e1" strokeDasharray="3 3"/>
    <polyline fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="2" points={points.map(pair=>pair.join(",")).join(" ")}/>
    {points.length<=14 && points.map(([x,y],i)=><circle key={i} fill="currentColor" r={2} cx={x} cy={y}><title>{values[i]}</title></circle>)}
  </svg>;
}

export function Report({state, busy, run, onAsk}: {
  state:OpsState; busy:boolean; run:(command:OpsCommand)=>void; onAsk:()=>void;
}) {
  const {snapshot:data, task, execution, outcome, status, revision, reportId} = state;
  const [draft,setDraft] = useState<OpsDraft|null>(null);
  const alert = task && data.alerts.find(a=>a.platform===task);
  const product = data.products.find(p=>p.id===state.filter.productId);
  const metric = alert?.metric ?? "revenue";
  const format = (value:number)=>numberFor(metric,value,data.currency);
  const version = {reportId, revision};
  function field(key:keyof OpsDraft, title:string) {
    if (!draft) return <p>{state.draft[key]}</p>;
    return <textarea aria-label={title} value={draft[key]} rows={key==="change" ? 3 : 6} maxLength={key==="change" ? 600 : 3000}
      disabled={busy} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>;
  }
  return <>
    <div className={css.scroll} data-report={status}>
      <header className={css.heading}>
        <small>第 {revision} 版 · {task ? labels[status] : "经营分析"}</small>
        <h2>{state.title}</h2>
      </header>
      {outcome && <section className={css.outcome}>
        <h3>七天后复验 · {result[outcome.status]}</h3>
        <b>{outcome.metric}　{outcome.before} → {outcome.after}</b>
        <Trend label={"复验期间"+outcome.metric} values={outcome.trend.map(d=>d.value)}/>
        <small>{outcome.trend[0]?.date} 至 {outcome.trend.at(-1)?.date} · 模拟结果，仅供演练</small>
        <p>{outcome.summary}</p>
        <h3>下一步</h3><p>{outcome.nextStep}</p>
      </section>}
      {execution && <section className={css.block}>
        <h3>模拟执行回执 · 已回读</h3>
        <small>执行前</small><p>{execution.before}</p>
        <small>执行后</small><p data-readback>{execution.after}</p>
        <details className={css.tool}><summary>查看模拟工具调用</summary>
          {execution.toolName}<br/>{execution.model} · {new Date(execution.at).toLocaleString("zh-CN",{hour12:false})}
          <br/>{execution.toolId}
        </details>
      </section>}
      <section className={css.conclusion}><h3>复盘结论</h3>{field("diagnosis","复盘结论")}</section>
      <section className={css.action}>
        <h3>建议行动</h3>{field("action","建议行动")}
        {task && <><h3>执行方案 · {changes[task]}</h3>{field("change","执行方案")}
          {draft && (task==="amazon" || task==="temu") && <small>首个数字为{task==="amazon" ? "出价（日元）" : "补货件数"}，请填写正整数。</small>}
          <small>复验指标 · {fields[metric]}</small></>}
      </section>
      <section className={css.block}>
        <h3>{fields[metric]}趋势</h3>
        <b>{data.previous && format(data.previous[metric]) + " → "}{format(data.totals[metric])}</b>
        <small>{data.previous ? "上期 → 本期" : "本期汇总"} · {data.currency}</small>
        <Trend label={fields[metric]+"逐日趋势"} values={data.trend.map(d=>d.metrics[metric])}/>
        <small>{data.startDate} 至 {data.endDate}</small>
        <h3>{alert ? "异常证据" : "经营数据"}</h3>
        {alert && <p>{alert.evidence}</p>}
        <p>访客 {data.totals.visitors.toLocaleString()} 人 · 支付 {data.totals.orders.toLocaleString()} 单 · 转化率 {data.totals.conversion}%</p>
        <h3>涉及商品</h3>
        <p>{product?.name ?? data.groups.product.map(p=>p.name).join("、")}</p>
        <small>来源 · 瑞和科技模拟经营明细，汇总采用固定演练汇率。</small>
      </section>
    </div>
    <div className={css.actions}>
      {draft ? <>
        <button disabled={busy} onClick={()=>setDraft(null)}>取消</button>
        <button disabled={busy || !draft.diagnosis.trim() || !draft.action.trim() || (!!task && !draft.change.trim())} className={css.primary}
          onClick={()=>run({action:"save",...version,draft})}>保存报告</button>
      </> : <>
        {!execution && <button disabled={busy} onClick={()=>setDraft(state.draft)}><Pencil size={13}/>编辑报告</button>}
        {task && status==="draft" && <button disabled={busy} className={css.primary}
          onClick={()=>run({action:"confirm",...version})}><Check size={14}/>确认当前版本</button>}
        {status==="confirmed" && <button disabled={busy} className={css.primary}
          onClick={()=>run({action:"execute",...version})}><Play size={13}/>模拟执行</button>}
        {status==="executed" && <button disabled={busy} className={css.primary}
          onClick={()=>run({action:"replay",...version})}><RotateCcw size={13}/>模拟七天后复验</button>}
        {(!task || outcome) && <button className={css.primary} onClick={onAsk}>继续追问</button>}
      </>}
    </div>
  </>;
}
