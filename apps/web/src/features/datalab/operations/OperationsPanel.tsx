"use client";

import type { OpsAlert, OpsCommand, OpsDashboard, OpsFilter, OpsPlatform, OpsRecord, OpsState } from "@datafoundry/contracts";
import { ArrowUp, FileText, MessagesSquare, PanelRight, RotateCcw } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { configApi } from "../../../lib/config-api/client";
import { ChatMessageFeedbackProvider, ChatMessageTime, ChatReplyFeedback, CopyContentButton, DataMessageHeader } from "../../../workbench/chat/ChatMessageMeta";
import { RichMarkdown } from "../../../workbench/chat/ArtifactMarkdownPreview";
import type { ChatSession } from "../../../workbench/workspace-state";
import type { Models } from "../../../workbench/contract";
import Dashboard from "./Dashboard";
import { type OpsLocation, platformName } from "./Navigation";
import { Report } from "./Report";
import { tkConsultPrompt } from "./tiktok-prompt";
import css from "./Panel.module.css";

type Props = Models & {
  initial: OpsLocation;
  panelWidth: number;
  resizeHandle: ReactNode;
  history?: ChatSession[];
  onLocation(next: OpsLocation): void;
  onRemember(record: OpsRecord): void;
  onBack(): void;
};
const pending = {
  start: "正在读取经营数据，生成复盘报告…", chat: "正在核对数据…",
  save: "正在保存…", confirm: "正在确认…", execute: "正在模拟执行并回读…", replay: "正在计算七天后的指标…",
};
const describe = (e: unknown) => e instanceof Error ? e.message : "连接失败，请重试";

function recordOf(s: OpsState): OpsRecord {
  const {sessionId, view, title, filter, updatedAt, revision, task, status} = s;
  return {sessionId, view, title, filter, updatedAt, revision, task, status};
}

function Conversation({state, text}: {state: OpsState | null; text?: string}) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = text ? el.scrollHeight : (el.lastElementChild?.lastElementChild as HTMLElement | null)?.offsetTop ?? 0;
  }, [state, text]);
  return <div className={css.scroll} ref={scroller}>
    <div className="av-transcript">
      {!state && !text && <article>
        <DataMessageHeader role="assistant"/>
        <p>我会按当前筛选条件查询瑞和科技的演练数据。发送问题后，可以在「复盘报告」查看指标、证据和行动建议。</p>
      </article>}
      {state && <ChatMessageFeedbackProvider key={state.sessionId} threadId={state.sessionId} enabled>
        {state.turns.map(turn => <div key={turn.id}>
          <article className="av-user">
            <DataMessageHeader role="user"/>
            <div className="av-bubble">{turn.user}</div>
            <footer><CopyContentButton content={turn.user}/></footer>
          </article>
          <article>
            <DataMessageHeader role="assistant" model={turn.model}/>
            {turn.tool && <details className={css.tool}>
              <summary>已查询经营数据 · 演练</summary>
              {turn.tool.result}<br/>{turn.tool.name}
            </details>}
            <RichMarkdown content={turn.assistant} density="chat"/>
            <footer><CopyContentButton content={turn.assistant}/><ChatReplyFeedback messageId={turn.id}/>
              <ChatMessageTime timeOnly dateTime={turn.repliedAt}/></footer>
          </article>
        </div>)}
      </ChatMessageFeedbackProvider>}
      {text && <article className="av-user"><DataMessageHeader role="user"/><div className="av-bubble">{text}</div></article>}
    </div>
  </div>;
}

export default function OperationsPanel({initial, panelWidth, resizeHandle, history, onRemember, onLocation, onBack, models, modelId, onModel, loading, configure}: Props) {
  const [view, setView] = useState(initial.view);
  const [filter, setFilter] = useState<OpsFilter>(() => initial.view === "overview" ? {days:7} : {
    days:7, platform:initial.view, shopId:initial.shopId, productId:initial.productId
  });
  const [task, setTask] = useState<OpsPlatform>();
  const [data, setData] = useState<OpsDashboard>();
  const [records, setRecords] = useState<OpsRecord[]>([]);
  const [state, setState] = useState<OpsState|null>(null);
  const [restore, setRestore] = useState(initial.sessionId);
  const [open, setOpen] = useState(!!initial.sessionId || initial.monitor === "ask");
  const [report, setReport] = useState(false);
  const [reportRequested, setReportRequested] = useState(false);
  const [prompt, setPrompt] = useState(() => initial.monitor === "ask" ? tkConsultPrompt() : "");
  const [queryError, setQueryError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [reading, setReading] = useState(true);
  const [pendingCommand, setPending] = useState<OpsCommand>();
  const [failed, setFailed] = useState<{command: OpsCommand; message: string}>();
  const session = useRef("");
  const sending = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const selected = models.find(m => m.id === modelId) ?? models[0];
  const busy = reading || !!pendingCommand;

  useEffect(() => {
    const abort = new AbortController();
    const {signal} = abort;
    setReading(true);
    setQueryError("");
    void (async () => {
      // A restored report always uses its own immutable sample, even after a filter change.
      const saved = restore ? (await configApi.getOperation(restore, signal)).state : null;
      if (restore && !saved) throw new Error("这份报告已不存在。");
      const result = await configApi.getOperations(saved?.filter ?? filter, signal);
      if (signal.aborted) return;
      setRecords(result.records);
      if (saved) {
        session.current = saved.sessionId;
        setState(saved);
        onRemember(recordOf(saved));
        setView(saved.view);
        setTask(saved.task);
        setReport(true);
        setOpen(true);
        onLocation({view:saved.view,sessionId:saved.sessionId});
      }
      setData(saved?.snapshot ?? result.dashboard);
    })().catch(e => { if (!signal.aborted) setQueryError(describe(e)); })
      .finally(() => { if (!signal.aborted) setReading(false); });
    return () => abort.abort();
  }, [restore, filter, attempt, onLocation, onRemember]);

  function clear() {
    setState(null);
    setReport(false);
    setReportRequested(false);
    setFailed(undefined);
    setPrompt("");
    session.current = "";
  }
  function change(next: OpsFilter, alert?: OpsAlert) {
    clear();
    const page = alert?.platform ?? view;
    setView(page);
    setFilter(next);
    setTask(alert?.platform);
    setRestore(undefined);
    onLocation({view:page});
    if (alert) {
      setPrompt(alert.platform === "tiktok" ? tkConsultPrompt() :
        "请分析" + alert.title + "，核对两期的指标、样本量与金额口径，拆解主要渠道和商品的贡献。区分事实和假设，给出执行顺序、风险与七天复验标准。");
      setOpen(true);
    }
  }
  function browse(next: OpsFilter) {
    // The open report and its follow-ups stay bound to the original snapshot.
    if (task && !state) return change(next);
    setRestore(undefined);
    setFilter(next);
  }
  function resume(id: string) {
    if (id === state?.sessionId) { setReport(true); setOpen(true); return; }
    clear();
    setRestore(id);
    setAttempt(a => a + 1);
  }
  function ask(question?: string) {
    if (question) setPrompt(question);
    setReport(false);
    setOpen(true);
    requestAnimationFrame(() => input.current?.focus());
  }
  async function run(cmd: OpsCommand) {
    if (sending.current || reading) return;
    sending.current = true;
    setPending(cmd);
    setFailed(undefined);
    session.current ||= crypto.randomUUID();
    try {
      const command = cmd.action === "start" || cmd.action === "execute" || cmd.action === "chat"
        ? {...cmd, modelProfileId:selected?.id} : cmd;
      const {state: saved} = await configApi.updateOperation(session.current, command);
      const record = recordOf(saved);
      setState(saved);
      setRecords(list => [record,...list.filter(r => r.sessionId !== saved.sessionId)]);
      onRemember(record);
      onLocation({view:saved.view,sessionId:saved.sessionId});
      if (cmd.action === "start" || cmd.action === "chat") setPrompt("");
      setReport(cmd.action === "start" ? Boolean(cmd.task) || reportRequested : cmd.action !== "chat");
    } catch (e) {
      setFailed({command:cmd,message:describe(e)});
    } finally {
      sending.current = false;
      setPending(undefined);
    }
  }
  function send() {
    const text = prompt.trim();
    if (!data || !text || busy) return;
    void run(state ? {action:"chat",messageId:crypto.randomUUID(),text}
      : {action:"start",view,filter:data.filter,task,prompt:text});
  }
  if (queryError || !data) return <div className={css.center}>
    {queryError ? <><p role="alert">{queryError}</p><button onClick={() => setAttempt(a => a+1)}>重试</button>
      <button onClick={onBack}>返回数据对话</button></> : <span role="status">正在读取店铺数据…</span>}
  </div>;
  const titles = history && new Map(history.filter(h=>h.taskTemplate === "platform-ops-demo").map(h=>[h.threadId,h.title]));
  const listed = records.filter(r=>(!titles || titles.has(r.sessionId)) && (view==="overview" || r.view===view || r.filter.platform===view))
    .map(r=>({...r,title:titles?.get(r.sessionId) ?? r.title}));
  const f = data.filter;
  const alert = task && data.alerts.find(a => a.platform === task);
  const snapshot = state?.snapshot ?? data;
  const scopeFilter = snapshot.filter;
  const scope = [snapshot.shops.find(s=>s.id === scopeFilter.shopId)?.name ?? (scopeFilter.platform ? platformName[scopeFilter.platform] : "全部店铺"),
    scopeFilter.country, scopeFilter.category, snapshot.products.find(p=>p.id === scopeFilter.productId)?.name, scopeFilter.channel, scopeFilter.audience, "近 " + scopeFilter.days + " 天"].filter(Boolean).join(" · ");
  const sent = pendingCommand?.action === "chat" ? pendingCommand.text : pendingCommand?.action === "start" ? pendingCommand.prompt : undefined;
  return <main className={css.panel} data-ops-view={view}>
    <Dashboard view={view} data={data} busy={busy} records={listed}
      onAsk={(question, target)=>{
        if (question && (state || task)) change(f);
        setReportRequested(target === "report");
        ask(question);
      }} onBack={onBack} onFilter={browse} onRecord={resume} assistantOpen={open}
      onTask={a=>change({days:7,platform:a.platform,shopId:a.shopId,productId:a.productId},a)}
      onToggleAssistant={()=>setOpen(!open)}/>
    {(open || state) && (
      <aside className={css.aside} style={{width:panelWidth}} hidden={!open} aria-label="运营助手"
        onKeyDown={e=>{if(e.key==="Escape" && !e.nativeEvent.isComposing) setOpen(false);}}>
        {resizeHandle}
        <div className={css.tabs}>
          <button aria-pressed={!report} onClick={()=>ask()}><MessagesSquare size={15}/>AI 助手</button>
          <button aria-pressed={report} disabled={!state} onClick={()=>setReport(true)}><FileText size={15}/>复盘报告</button>
          {state && <button aria-label="新一轮分析" title="新一轮分析，保留已有报告" disabled={busy} onClick={()=>change(f,alert || undefined)}><RotateCcw size={15}/></button>}
          <button aria-label="收起运营助手" title="收起运营助手" onClick={()=>setOpen(false)}><PanelRight size={16}/></button>
        </div>
        <div className={css.scope}><span>演练</span>{scope}</div>
        {state && <div className={css.report} hidden={!report}>
          <Report key={state.reportId + state.revision + state.status} state={{...state,title:titles?.get(state.sessionId) ?? state.title}} busy={busy} run={run} onAsk={()=>ask()}/>
        </div>}
        {!report && open && <Conversation state={state} text={sent}/>}
        {pendingCommand && <div role="status" className={css.note}>{pending[pendingCommand.action]}</div>}
        {failed && <div role="alert" className={css.note}>{failed.message}
          <button onClick={()=>void run(failed.command)}>重试</button>
          {state && <button onClick={()=>{setRestore(state.sessionId); setFailed(undefined); setAttempt(n=>n+1);}}>刷新报告</button>}
          <button onClick={configure}>模型设置</button>
        </div>}
        {!report && <div className={css.compose}>
          {!selected && !loading && <button onClick={configure}>请先配置工作区模型</button>}
          <div className="av-compose">
            <textarea ref={input} aria-label="询问运营助手" rows={3} maxLength={3000}
              value={sent ? "" : prompt} disabled={busy} placeholder={state ? "继续追问这份报告…" : "询问当前店铺的经营情况…"}
              onChange={e=>{setPrompt(e.target.value);setFailed(undefined);}}
              onKeyDown={e=>{if(e.key==="Enter" && !e.shiftKey && !e.nativeEvent.isComposing){ e.preventDefault(); send(); }}}/>
            <div className="av-compose-actions">
              <select aria-label="选择运营模型" disabled={busy || loading} value={selected?.id ?? ""} onChange={e=>onModel(e.target.value)}>
                {models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <button type="button" className="av-send" onClick={send} aria-label="发送运营问题" disabled={!prompt.trim() || busy || !selected || loading}><ArrowUp size={19}/></button>
            </div>
          </div>
        </div>}
      </aside>
    )}
  </main>;
}
