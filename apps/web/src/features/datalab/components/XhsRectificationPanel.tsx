"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { configApi } from "../../../lib/config-api";
import type { XhsRectificationRecord } from "../../../lib/config-api/shop-review";
import { useDataTaskIdentity } from "../../../workbench/identity";
import layout from "./XhsWorkbenchPanel.module.css";
import styles from "./XhsRectificationPanel.module.css";

type Props = {
  focusedTaskId?: string;
  onFocusTask?: (taskId: string | undefined, simulation?: boolean) => void;
  onBackToReview: (sessionId: string, template?: "shop-review-demo") => Promise<void>;
};

type Evidence = NonNullable<XhsRectificationRecord["evidence"]>;
type Metric = { label: string; baseline: number | null; current: number | null; unit: string };

const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const timestamp = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Shanghai",
});

const salesLabels = {
  paidUnits: { label: "支付件数", unit: "件" },
  paidOrders: { label: "支付订单", unit: "单" },
};

function subject(record: XhsRectificationRecord) {
  return record.productName || record.target;
}

function recordTime(at: string) {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? at : timestamp.format(date);
}

function statusLabel(status: XhsRectificationRecord["status"]) {
  if (status === "executed") return "已模拟执行";
  return status === "recorded" ? "待复验" : "待执行";
}

function EvidenceMetrics({ evidence }: { evidence: Evidence }) {
  const metrics: Metric[] = evidence.shopSales.map(({ key, baseline, current }) => ({
    label: `店铺${salesLabels[key].label}`,
    unit: salesLabels[key].unit,
    baseline,
    current,
  }));
  if (evidence.productSales) {
    const { key, baseline, current } = evidence.productSales;
    metrics.unshift({ label: `商品${salesLabels[key].label}`, unit: salesLabels[key].unit, baseline, current });
  }
  if (evidence.shopConversion) {
    metrics.push({ label: "店铺支付转化率", unit: "%", ...evidence.shopConversion });
  }
  const format = (value: number | null, unit: string) => value === null ? "—" : `${number.format(value)}${unit}`;

  return metrics.length > 0 ? (
    <dl className={styles.metrics}>
      {metrics.map(({ label, baseline, current, unit }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <span className={styles.baseline}>{format(baseline, unit)}</span>
            <span aria-label="变为">→</span>
            <strong>{format(current, unit)}</strong>
          </dd>
        </div>
      ))}
    </dl>
  ) : null;
}

function RectificationDetails({ record, onUpdate, onBackToReview }: {
  record: XhsRectificationRecord;
  onUpdate: (record: XhsRectificationRecord) => void;
  onBackToReview: Props["onBackToReview"];
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"save" | "back" | null>(null);
  const [error, setError] = useState("");
  const request = useRef<AbortController>(null);
  const { draft, evidence } = record;

  useEffect(() => () => request.current?.abort(), []);

  async function recordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submittedNote = note.trim();
    if (record.simulation || !submittedNote || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setBusy("save");
    try {
      const { record: updated } = await configApi.recordXhsRectification(record.taskId, submittedNote, controller.signal);
      if (!controller.signal.aborted) onUpdate(updated);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "整改记录保存失败，请重试。");
    } finally {
      if (!controller.signal.aborted) setBusy(null);
      request.current = null;
    }
  }

  async function backToReview() {
    setError("");
    setBusy("back");
    try {
      await onBackToReview(record.sessionId, record.simulation ? "shop-review-demo" : undefined);
    } catch {
      setError("暂时无法打开原复盘会话，请重试。");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <header className={styles.overview}>
        <div>
          <div className={styles.context}>
            <span>{record.storeName}</span>
            {record.simulation && <span className={styles.sku}>模拟</span>}
            {record.sku && <span className={styles.sku}>SKU {record.sku}</span>}
            {record.targetScope === "shop" && <span>店铺范围</span>}
            {record.targetScope === "unverified" && <span>商品编号待核对</span>}
          </div>
          <h2 className={styles.title}>{subject(record)}</h2>
          <p className={styles.subtle}>
            {record.simulation ? (
              record.approvedAt
                ? `方案${record.createdBy ? `由 ${record.createdBy} ` : ""}于 ${recordTime(record.approvedAt)} 确认`
                : `复盘创建于 ${recordTime(record.createdAt)}`
            ) : `整改由 ${record.createdBy} 于 ${recordTime(record.createdAt)} 发起`}
          </p>
        </div>
        <div className={styles.controls}>
          <span className={styles.status} data-recorded={record.status !== "pending"}>{statusLabel(record.status)}</span>
          <button className={layout.secondary} type="button" disabled={!!busy} onClick={() => void backToReview()}>
            {record.simulation ? "返回模拟复盘" : "返回店铺复盘"}
          </button>
        </div>
      </header>

      {error && <p role="alert" className={styles.error}>{error}</p>}

      <section className={styles.card}>
        <h3>复盘依据</h3>
        {evidence ? (
          <>
            <p className={styles.subtle}>
              {evidence.baseline.startDate} 至 {evidence.baseline.endDate}
              <span className={styles.periodConnector}>对比</span>
              {evidence.comparison.startDate} 至 {evidence.comparison.endDate}
            </p>
            <EvidenceMetrics evidence={evidence} />
            <p className={styles.finding}>{evidence.summary}</p>
            <p>{evidence.diagnosis}</p>
          </>
        ) : <p className={styles.subtle}>可返回原会话核对复盘依据。</p>}
      </section>

      <section className={styles.card}>
        <h3>确认方案</h3>
        <dl className={styles.plan}>
          <div><dt>改动对象</dt><dd>{draft.target}</dd></div>
          <div className={styles.change}><dt>具体改动</dt><dd>{draft.action}</dd></div>
          {record.simulation ? (
            <div><dt>替换素材</dt><dd>{record.draft.replacementCreative}</dd></div>
          ) : (
            <>
              <div><dt>负责人</dt><dd>{record.draft.owner}</dd></div>
              <div><dt>截止日期</dt><dd>{record.draft.dueDate}</dd></div>
            </>
          )}
        </dl>
        <div className={styles.verification}>
          <p className={styles.finding}>复验指标</p>
          <p>{draft.metric}</p>
          {!record.simulation && <p className={styles.subtle}>在整改执行记录中查看实际改动，再用同口径数据核对改动后的表现。</p>}
        </div>
      </section>

      <section className={styles.card} aria-labelledby="xhs-rectification-execution">
        <h3 id="xhs-rectification-execution">整改执行记录</h3>
        {record.simulation ? (
          record.execution ? (
            <div role="status" className={styles.execution}>
              <dl className={styles.plan}>
                <div><dt>执行前素材</dt><dd>{record.execution.beforeCreative}</dd></div>
                <div><dt>执行后素材</dt><dd>{record.execution.afterCreative}</dd></div>
              </dl>
              <p className={styles.subtle}>工作区模型 {record.execution.profileName} 于 {recordTime(record.execution.executedAt)} 执行。</p>
            </div>
          ) : <p className={styles.subtle}>请返回模拟复盘对话，让 Agent 执行已确认的整改方案。</p>
        ) : record.execution ? (
          <div role="status" className={styles.execution}>
            <span className={styles.status} data-recorded="true">已登记整改 · 待复验</span>
            <p className={styles.note}>{record.execution.note}</p>
            <p className={styles.subtle}>{record.execution.recordedBy} 于 {recordTime(record.execution.recordedAt)} 登记</p>
          </div>
        ) : (
          <form className={styles.form} onSubmit={(event) => void recordChange(event)}>
            <label htmlFor="xhs-rectification-note">记录实际改动</label>
            <textarea id="xhs-rectification-note" value={note} rows={3} maxLength={2000} required
              onChange={(event) => setNote(event.target.value)} disabled={!!busy}
              placeholder="记录已调整的页面、调整内容和完成情况。" />
            <div className={styles.controls}>
              <button type="submit" className={layout.primary} disabled={!note.trim() || !!busy}>
                {busy === "save" ? "正在保存…" : "保存整改记录"}
              </button>
              <p className={styles.subtle}>记录保存在 DataLab。商品改动由负责人执行。</p>
            </div>
          </form>
        )}
        <p className={styles.taskId}>任务编号 <span>{record.taskId}</span></p>
      </section>
    </>
  );
}

export default function XhsRectificationPanel({ focusedTaskId, onFocusTask, onBackToReview }: Props) {
  const { scopeKey } = useDataTaskIdentity();
  const [selected, setSelected] = useState(focusedTaskId);
  const [records, setRecords] = useState<XhsRectificationRecord[]>();
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => setSelected(focusedTaskId), [focusedTaskId]);

  useEffect(() => {
    const controller = new AbortController();
    setRecords(undefined);
    setError("");
    void configApi.listXhsRectifications(controller.signal).then(({ records }) => {
      if (!controller.signal.aborted) setRecords(records);
    }).catch(() => {
      if (!controller.signal.aborted) setError("读取商品整改记录失败，请重试。");
    });
    return () => controller.abort();
  }, [loadAttempt, scopeKey]);

  function focus(taskId: string | undefined) {
    setSelected(taskId);
    onFocusTask?.(taskId, records?.find((record) => record.taskId === taskId)?.simulation);
  }

  const active = selected ? records?.find(({ taskId }) => taskId === selected) : undefined;
  const history = active ? records?.filter(({ productKey }) => productKey === active.productKey) ?? [] : [];
  const latestProductTasks = new Map<string, XhsRectificationRecord>();
  const sortedRecords = [...(records ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const record of sortedRecords) {
    if (!latestProductTasks.has(record.productKey)) latestProductTasks.set(record.productKey, record);
  }

  return (
    <section className={styles.panel} aria-label="商品整改" data-testid="xhs-rectification-panel">
      {!records ? (
        <div className={styles.card}>
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button className={layout.secondary} type="button" onClick={() => setLoadAttempt((value) => value + 1)}>重试</button>
            </>
          ) : <p role="status">正在读取整改记录…</p>}
        </div>
      ) : selected ? (
        <>
          <nav className={styles.toolbar} aria-label="商品整改记录">
            <button className={layout.secondary} type="button" onClick={() => focus(undefined)}>← 整改列表</button>
            {active && history.length > 1 && (
              <label className={styles.controls}>
                <span>该商品的整改历史</span>
                <select className={styles.select} value={active.taskId} onChange={(event) => focus(event.target.value)}>
                  {history.map(({ taskId, createdAt, status }) => (
                    <option key={taskId} value={taskId}>{recordTime(createdAt)} · {statusLabel(status)} · {taskId.slice(0, 8)}</option>
                  ))}
                </select>
              </label>
            )}
          </nav>
          {active ? (
            <RectificationDetails
              key={active.taskId}
              record={active}
              onBackToReview={onBackToReview}
              onUpdate={(updated) => setRecords((items) => items?.map((item) => item.taskId === updated.taskId ? updated : item))}
            />
          ) : <p role="status" className={styles.card}>当前工作区中找不到这项整改任务。</p>}
        </>
      ) : (
        <section className={styles.card}>
          <h2 className={styles.listHeading}>商品整改</h2>
          {latestProductTasks.size === 0 ? (
            <p className={styles.subtle}>在店铺复盘对话中确认发起整改后，可在这里跟进。</p>
          ) : (
            <ul className={styles.list}>
              {[...latestProductTasks.values()].map((record) => (
                <li key={record.productKey}>
                  <button type="button" onClick={() => focus(record.taskId)}>
                    <span className={styles.listSubject}><strong>{subject(record)}</strong><small>{record.storeName}{record.simulation ? " · 模拟" : ""}{record.sku ? ` · SKU ${record.sku}` : ""}</small></span>
                    <span className={styles.status} data-recorded={record.status !== "pending"}>{statusLabel(record.status)}</span>
                    <span aria-hidden="true" className={styles.arrow}>→</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}
