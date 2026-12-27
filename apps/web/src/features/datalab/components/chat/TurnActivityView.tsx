"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown, CircleAlert, Database, Eye, FileText, ListChecks, LoaderCircle, Pencil, Search, SquareTerminal, Wrench } from "lucide-react";
import { useT } from "../../../../i18n/locale-context";
import { toolDisplayTitle } from "../../../../workbench/workspace-state";
import { activityLines, groupResolvedChecks, type ActivityCall, type TurnActivity } from "../../turn-activity";

import styles from "./TurnActivityView.module.css";

function iconFor(name: string) {
  if (name === "execute_command" || name === "run_data_command" || name === "run_sql_readonly") return SquareTerminal;
  if (name === "write_file" || name === "edit_file") return Pencil;
  if (name === "preview_table" || name === "list_data_sources") return Database;
  if (name === "inspect_schema" || name === "grep" || name === "skill_search") return Search;
  if (name === "read_file" || name === "read_workspace_file") return Eye;
  if (name.includes("file") || name === "skill" || name === "skill_read") return FileText;
  if (name.startsWith("task_") || name === "analysis_requirements_commit") return ListChecks;
  return Wrench;
}

function Duration({ activity }: { activity: TurnActivity }) {
  const [now, setNow] = useState(Date.now);
  const running = activity.status === "running";
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  const end = running ? now : activity.finishedAt;
  if (end == null || activity.startedAt == null || end < activity.startedAt) return null;
  const seconds = Math.floor((end - activity.startedAt) / 1000);
  return <span className="tabular-nums">{seconds >= 60 ? Math.floor(seconds / 60) + "m" : ""}{seconds % 60}s</span>;
}

type OpenTool = ((id: string) => void) | null;

function ToolLine({ call, details, open }: { call: ActivityCall; details: string[]; open: OpenTool }) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const failed = call.status === "failed";
  const active = call.status === "running";
  const Icon = failed ? CircleAlert : active ? LoaderCircle : iconFor(call.name);
  const read = call.name === "read_file" || call.name === "read_workspace_file";
  const label = read && call.file ? t("chat.activity.view")
    : call.created && call.status === "success" ? t("chat.activity.create")
    : call.name === "ask_user" ? t("chat.activity.question")
    : toolDisplayTitle(call.name, t);
  const subject = call.command ?? call.file ?? call.target;
  const result = failed ? t("common.failed") : active ? t("common.running")
    : call.rows != null ? t("chat.activity.rows", { count: call.rows })
    : call.orderChange != null ? t("chat.activity.orders", { count: call.orderChange })
    : call.change != null ? t("chat.activity.change", { count: call.change })
    : null;
  return (
    <div className={styles.action}>
      <button type="button" className={styles.call} data-testid="activity-call"
        aria-expanded={expanded} aria-controls={detailId}
        onClick={() => setExpanded(value => !value)}>
        <Icon size={15} strokeWidth={1.8} aria-hidden className={active ? "animate-spin" : failed ? styles.failed : undefined} />
        <span className={styles.subject}>{label}{call.file && " " + call.file}</span>
        {result && <span className={failed ? styles.failed : styles.meta}>· {result}</span>}
      </button>
      {expanded && (
        <div className={styles.detail} id={detailId}>
          {subject && <pre>{subject}</pre>}
          {details.map((note, i) => <p key={i}>{note}</p>)}
          <div className={styles.actions}>
            <span>{label}{call.seconds ? " · " + call.seconds + "s" : ""}</span>
            {call.status === "success" && (call.diff
              ? <span>+{call.diff.added} −{call.diff.removed}</span>
              : call.lines != null && <span>{t("chat.activity.lines", { count: call.lines })}</span>)}
            {open && <button type="button" onClick={() => open(call.id)}>{t("chat.viewStepDetails")}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

export function TurnActivityView({ activity, onSelectTool, children }: {
  activity: TurnActivity;
  onSelectTool: OpenTool;
  children: ReactNode;
}) {
  const t = useT();
  const [manual, setManual] = useState<boolean>();
  const [dismissed, setDismissed] = useState(false);
  const panel = useId();
  const { status, items } = activity;
  const running = status === "running";
  const lines = activityLines(items);
  const display = status === "completed" ? groupResolvedChecks(lines) : lines;
  const last = lines.at(-1);
  const lastCall = last?.kind === "action" ? last.call : null;
  const expanded = manual ?? (running || activity.isLatest || status === "suspended");
  const hasItems = lines.length > 0;
  const label = running ? t("chat.activity.processing")
    : status === "suspended" ? t("chat.waitingForInput")
    : status === "failed" ? t("common.failed")
    : status === "canceled" ? t("common.canceled")
    : t("common.completed");
  const hint = lastCall?.status === "running" ? toolDisplayTitle(lastCall.name, t)
    : lastCall?.status === "failed" ? t("chat.activity.checking")
    : lastCall ? t("chat.activity.reviewing") : t("chat.activity.waiting");
  function renderLine(line: ReturnType<typeof activityLines>[number], index: number) {
    if (line.kind === "action") return <ToolLine key={line.call.id} call={line.call} details={line.details} open={onSelectTool} />;
    return (
      <p className={styles.note} data-testid="activity-note" key={"note-" + index}>
        {line.text.replace(/`([^`\n]+)`|\*\*([^*\n]+)\*\*/g, "$1$2")}
      </p>
    );
  }
  return (
    <section className={`av-assistant mb-2 min-w-0 text-left ${styles.turn}`} data-testid="turn-activity">
      {children}
      {(status !== "completed" || hasItems) && (
        <button type="button" className={styles.heading}
          aria-expanded={hasItems ? expanded : undefined} aria-controls={hasItems ? panel : undefined}
          title={hasItems ? t("chat.workProcess") : undefined}
          disabled={!hasItems} onClick={() => setManual(!expanded)}>
          {label} <Duration activity={activity} />
          {hasItems && <ChevronDown size={14} aria-hidden className={expanded ? "" : "-rotate-90"} />}
        </button>
      )}
      {hasItems && <div hidden={!expanded} id={panel} aria-label={t("chat.workProcess")}>
        {expanded && <div className={styles.progress}>
          {display.map((line, index) => line.kind === "checks" ? (
            <details key={line.id} className={styles.checks}>
              <summary>
                <ListChecks size={15} aria-hidden />
                {t("chat.activity.checks", { count: line.failures })}
                <ChevronDown size={14} aria-hidden />
              </summary>
              <div className={styles.progress}>{line.steps.map(renderLine)}</div>
            </details>
          ) : renderLine(line, index))}
        </div>}
      </div>}
      {running && !dismissed && !activity.answering && !(expanded && lastCall?.status === "running") && (
        <div className={styles.status}>
          <span role="status">{hint}</span>
          <button type="button" onClick={() => setDismissed(true)}>{t("chat.activity.hide")}</button>
        </div>
      )}
    </section>
  );
}
