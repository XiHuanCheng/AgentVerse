"use client";

import { useEffect, useRef } from "react";
import { Check, ChartNoAxesCombined, ChevronLeft, RotateCcw, Sparkles } from "lucide-react";
import { ChatMessageTime, DataMessageHeader } from "../../../workbench/chat/ChatMessageMeta";
import { numberFor } from "./metrics";
import { PlatformIcon } from "./PlatformIcon";
import { tkAnalysis as report, tkTables } from "./tiktok-data";
import { tkReviewPrompt } from "./tiktok-prompt";
import { monitorSteps, useTikTokMonitor } from "./TikTokMonitor";
import css from "./TikTokMonitor.module.css";

const questions = ["", tkReviewPrompt, "确认方案，暂停旧素材并完成演练整改。", "确认将修订后的商品重新上架（演练）。", "回放上架后的七天数据，检查转化、退款和贡献额。"];
const titles = ["播放增长，成交却减半", "复盘完成 · 优先检查短视频的结账环节", "整改完成 · 等待重新上架",
  "浴室吸水地垫已重新上架", report.passed ? "七天复验通过 · 商品已重新上架" : "七天复验未通过 · 需要继续整改"];

function Result({ step }: { step: number }) {
  const { previous, current, focus, after } = report;
  const product = tkTables.products[0]!;
  switch (step) {
    case 0:
      return <>
        <p>{report.alert}</p>
        <dl className={css.metrics}>
          <div><dt>点击成交率</dt><dd>{current.clickConversion}%</dd><dt>上期 {previous.clickConversion}%</dt></div>
          <div><dt>支付订单</dt><dd>{current.orders} 单</dd><dt>少 {previous.orders - current.orders} 单</dt></div>
          <div><dt>扣费贡献额</dt><dd>{numberFor("profit", current.net, "THB")}</dd><dt>已扣投放与佣金</dt></div>
        </dl>
        <details><summary>监控条件与样本</summary>
          <p>{report.rule}对比 2026 年 12/07–12/13 与 11/30–12/06，按店铺、商品汇总。6 张表关联出 {report.rows.length} 条明细，覆盖 5 个素材、3 类人群。</p>
        </details>
      </>;
    case 1:
      return <>
        <p>{report.diagnosis}</p>
        <p>两周实际相差 {previous.orders - current.orders} 单。估算缺口采用本周点击量，不能直接当作实际损失。</p>
        <p>{report.recommendation}</p>
        <h4>建议整改</h4>
        <ol>{report.actions.map(text => <li key={text}>{text}</li>)}</ol>
      </>;
    case 2:
    case 3:
      return <>
        <p>{step === 2 ? "已暂停旧素材，演练商品暂时下架。已核对新素材、商品卡与结账页的售价和规格，等待确认发布。" :
          "已将修订版发布到泰国演练店，回读状态为在售。旧素材保持停投，七天后再评估是否扩大投放。"}</p>
        <dl className={css.receipt}>
          <dt>商品</dt><dd>{product.name} · {product.spec} · ฿{product.price}</dd>
          <dt>达人</dt><dd>{focus.creator} · {focus.assetId}</dd>
          <dt>素材</dt><dd>{step === 2 && <del>{focus.asset}</del>} {report.replacement}</dd>
          <dt>演练状态</dt><dd>{step === 2 ? "已下架 · 修订版待发布" : "已重新上架 · 修订版在售"}</dd>
        </dl>
      </>;
    case 4:
      return <>
        <p>{report.verification}</p>
        <p>对比整改前，点击成交率由 {current.clickConversion}% 升至 {after.clickConversion}%，订单增加 {after.orders - current.orders} 单。此处为独立模拟样本，无法据此认定新素材是唯一原因。</p>
      </>;
  }
}

export default function TikTokConversation({ onBack }: { onBack: () => void }) {
  const monitor = useTikTokMonitor();
  const scroller = useRef<HTMLDivElement>(null);
  const index = monitor?.index;
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [index]);
  if (!monitor) return <section><p>本周未触发预警。</p><button onClick={onBack}>返回数据对话</button></section>;
  return <main className={css.page} aria-label="店铺监控对话">
    <header className={css.header}>
      <button type="button" aria-label="返回数据对话" onClick={onBack}><ChevronLeft size={17}/></button>
      <PlatformIcon platform="tiktok" size={19}/>
      <h1>TikTok Shop · 店铺监控</h1>
      <span>演练</span>
      <button type="button" onClick={() => monitor.open("ask")}><Sparkles size={15}/>向 AI 追问</button>
    </header>
    <ol className={css.steps}>{monitorSteps.map((label, step) =>
      <li key={label} aria-current={step === index ? "step" : undefined} data-done={step < monitor.index}>
        <b>{step < monitor.index ? <Check size={12}/> : step + 1}</b>{label}
      </li>)}</ol>
    <div ref={scroller} className={css.scroll} role="log" aria-label="TikTok Shop 监控消息">
      <div className={css.messages}>
        {monitor.times.map((time, step) => <div key={step}>
          {step > 0 && <p className={css.user}>{questions[step]}</p>}
          <article>
            <DataMessageHeader role="assistant" model="店铺监控"><ChatMessageTime dateTime={time} timeOnly/></DataMessageHeader>
            <section className={css.message} data-status={step}>
              <div className={css.subject}>
                {step === 0 && <img alt="" src="/marketing/bath.webp" width={46} height={46}/>}
                <div><small>泰国店 · 浴室吸水地垫 · {monitorSteps[step]}</small><h3>{titles[step]}</h3></div>
              </div>
              <Result step={step}/>
              <footer>
                {step === monitor.index && step < 4 && <button type="button" className={css.primary} onClick={monitor.advance}>
                  {monitor.action}
                </button>}
                <button type="button" onClick={() => monitor.open("analysis")}><ChartNoAxesCombined size={15}/>查看数据看板</button>
                {step === 4 && <button type="button" onClick={monitor.replay}><RotateCcw size={14}/>重新演练</button>}
              </footer>
            </section>
          </article>
        </div>)}
      </div>
    </div>
    <small className={css.hint}>使用内置演练数据，操作仅在本机生效。真实店铺和达人不会收到变更。</small>
  </main>;
}
