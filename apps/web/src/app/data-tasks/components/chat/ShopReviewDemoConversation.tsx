"use client";

import { useAttachments } from "@copilotkit/react-core/v2";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useLocale, useT } from "../../../../i18n/locale-context";
import { ConfigApiError, configApi } from "../../../../lib/config-api";
import type {
  ShopReviewDemoCommand,
  ShopReviewDemoDraft,
  ShopReviewDemoReport,
  ShopReviewDemoState,
} from "../../../../lib/config-api/shop-review-demo";
import { resolveChatInputWidth } from "../../chat-input-layout";
import { identityInitials, useDataTaskIdentity } from "../../data-task-identity";
import { createClientId } from "../../data-task-state";
import { DataTaskChatInput } from "./DataTaskChatInput";
import { useDataTaskChatInputBindings } from "./DataTaskChatInputBindingsContext";

type Props = {
  threadId: string;
  onViewReport: (report: ShopReviewDemoReport) => void;
  onReportChange?: (report: ShopReviewDemoReport | null) => void;
  onOpenRectification?: (taskId: string) => void;
};

type MessageCommand = Extract<ShopReviewDemoCommand, { action: "start" | "chat" }>;

const fieldClass = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/30";
const buttonClass = "inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-default disabled:opacity-50";
const primaryClass = `${buttonClass} bg-foreground text-surface hover:opacity-85`;
const secondaryClass = `${buttonClass} border border-border bg-surface text-foreground hover:bg-surface-subtle`;
const cardClass = "space-y-3 rounded-xl border border-border bg-surface px-4 py-3";
const avatarClass = "grid size-7 shrink-0 place-items-center rounded-lg border border-border bg-surface-subtle text-xs font-semibold";
const draftFields = ["diagnosis", "action", "replacementCreative"] as const;

export function ShopReviewDemoConversation(props: Props) {
  return <DemoConversation key={props.threadId} {...props} />;
}

function DemoConversation({ threadId, onViewReport, onReportChange, onOpenRectification }: Props) {
  const t = useT();
  const chatInputBindings = useDataTaskChatInputBindings();
  const attachmentsApi = useAttachments({ config: { enabled: false } });
  const [state, setState] = useState<ShopReviewDemoState | null>();
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [prompt, setPrompt] = useState<string>();
  const [submittedMessage, setSubmittedMessage] = useState<MessageCommand>();
  const [error, setError] = useState<{ message: string; modelConfigMissing: boolean }>();
  const [pending, setPending] = useState<ShopReviewDemoCommand["action"]>();
  const [editing, setEditing] = useState(false);
  const [resourceHelp, setResourceHelp] = useState(false);
  const activeRequest = useRef<AbortController>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const notifiedReport = useRef<string | null | undefined>(undefined);
  const report = state?.report;
  const approved = !!report && state?.approvedRevision === report.revision;
  const selectedModel = chatInputBindings.activeLlmId ? { modelProfileId: chatInputBindings.activeLlmId } : {};
  const resourceHint = t("shopReviewDemo.resourceHint");

  useEffect(() => {
    const controller = new AbortController();
    void configApi.getShopReviewDemo(threadId, controller.signal).then((response) => {
      if (!controller.signal.aborted) setState(response.state);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(requestError(cause));
    });
    return () => {
      controller.abort();
      activeRequest.current?.abort();
    };
  }, [loadAttempt, threadId]);

  useEffect(() => {
    const scroller = transcript.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [state, pending, editing, error]);

  useEffect(() => {
    if (state === undefined || !onReportChange) return;
    const changeKey = report ? `${report.id}:${report.revision}` : null;
    if (notifiedReport.current === changeKey) return;
    notifiedReport.current = changeKey;
    onReportChange(report ?? null);
  }, [onReportChange, report, state]);

  const request = async (command: ShopReviewDemoCommand) => {
    if (activeRequest.current) return false;
    const controller = new AbortController();
    activeRequest.current = controller;
    setError(undefined);
    setPending(command.action);
    const acceptState = (next: ShopReviewDemoState) => {
      setState(next);
      if (command.action === "start" || command.action === "save") onViewReport(next.report);
    };
    try {
      const { state: next } = await configApi.updateShopReviewDemo(threadId, command, controller.signal);
      if (controller.signal.aborted) return false;
      if (!next) throw new Error();
      acceptState(next);
      return true;
    } catch (cause) {
      if (controller.signal.aborted) return false;
      const latest = await configApi.getShopReviewDemo(threadId, controller.signal).catch(() => undefined);
      if (controller.signal.aborted) return false;
      if (latest?.state && commandCommitted(command, latest.state)) {
        acceptState(latest.state);
        return true;
      }
      if (latest) setState(latest.state);
      if (command.action === "start" || command.action === "chat") {
        setPrompt((current) => current?.trim() ? current : messageText(command));
      }
      setError(requestError(cause));
      return false;
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null;
      if (!controller.signal.aborted) setPending(undefined);
    }
  };

  const sendMessage = (text: string) => {
    const value = text.trim();
    if (!value || activeRequest.current || state === undefined) return;
    const priorId = submittedMessage?.action === "chat" && submittedMessage.text === value ? submittedMessage.messageId : undefined;
    const command: MessageCommand = state
      ? { action: "chat", messageId: priorId ?? createClientId("demo-message"), text: value, ...selectedModel }
      : { action: "start", prompt: value, ...selectedModel };
    setPrompt("");
    setSubmittedMessage(command);
    void request(command).then((committed) => {
      if (committed) setSubmittedMessage(undefined);
    });
  };

  const initialQuestion = state?.prompt ?? (submittedMessage?.action === "start" ? submittedMessage.prompt : undefined);

  return (
    <section aria-label={t("shopReviewDemo.title")} data-testid="shop-review-demo-conversation"
      className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div ref={transcript} className="min-h-0 flex-1 overflow-y-auto px-4">
        <div className="mx-auto max-w-full space-y-5 py-6" style={{ width: resolveChatInputWidth(chatInputBindings.chatColumnWidth) }}>
          {state === undefined && !error ? <p role="status" className="text-sm text-muted">{t("shopReviewDemo.loading")}</p> : null}
          {state === null ? <DemoMessage><p>{t("shopReviewDemo.intro")}</p></DemoMessage> : null}
          {initialQuestion ? <DemoMessage user>{initialQuestion}</DemoMessage> : null}
          {state ? (
            <>
              <DemoMessage>
                <Inspection inspection={state.inspection} />
                <section className={`${cardClass} bg-surface-subtle`} aria-label={state.report.title}>
                  <h3 className="font-semibold">{state.report.title}</h3>
                  <p className="text-xs text-muted">{t("shopReviewDemo.revision", { revision: state.report.revision })}</p>
                  {editing ? (
                    <ReportEditor key={`${state.report.id}:${state.report.revision}`} draft={state.draft} disabled={!!pending}
                      onCancel={() => setEditing(false)} onSave={async (draft) => {
                        if (await request({ action: "save", reportId: state.report.id, revision: state.report.revision, draft })) setEditing(false);
                      }} />
                  ) : (
                    <>
                      <p className="whitespace-pre-wrap break-words">{state.draft.diagnosis}</p>
                      <dl className="space-y-2">
                        <div><dt className="text-xs font-medium text-muted">{t("shopReviewDemo.action")}</dt><dd className="whitespace-pre-wrap break-words">{state.draft.action}</dd></div>
                        <div><dt className="text-xs font-medium text-muted">{t("shopReviewDemo.replacementCreative")}</dt><dd className="break-words">{state.draft.replacementCreative}</dd></div>
                      </dl>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className={secondaryClass} onClick={() => onViewReport(state.report)}>{t("shopReviewDemo.viewReport")}</button>
                        {!state.execution ? (
                          <button type="button" className={secondaryClass} disabled={!!pending} onClick={() => setEditing(true)}>{t("shopReviewDemo.editReport")}</button>
                        ) : null}
                        {approved ? <span role="status" className="text-xs text-muted">{t("shopReviewDemo.confirmed")}</span> : (
                          <button type="button" className={primaryClass} disabled={!!pending}
                            onClick={() => void request({ action: "confirm", reportId: state.report.id, revision: state.report.revision })}>
                            {t("shopReviewDemo.confirmReport")}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </section>
              </DemoMessage>
              {approved && !editing && !state.execution ? (
                <DemoMessage>
                  <button type="button" className={primaryClass} disabled={!!pending}
                    onClick={() => void request({ action: "execute", reportId: state.report.id, revision: state.report.revision, ...selectedModel })}>
                    {t("shopReviewDemo.execute")}
                  </button>
                </DemoMessage>
              ) : null}
              {state.execution ? <DemoMessage><Execution execution={state.execution} /></DemoMessage> : null}
              {approved && onOpenRectification ? (
                <DemoMessage>
                  <button type="button" className={secondaryClass} onClick={() => onOpenRectification(state.report.id)}>
                    {t("shopReviewDemo.viewRectification")}
                  </button>
                </DemoMessage>
              ) : null}
              {state.turns?.map((turn) => (
                <div key={turn.id} className="space-y-5" data-testid="shop-review-demo-turn">
                  <DemoMessage user>{turn.user}</DemoMessage>
                  <DemoMessage model={turn.profileName}><p className="whitespace-pre-wrap break-words">{turn.assistant}</p></DemoMessage>
                </div>
              ))}
              {submittedMessage?.action === "chat" && !state.turns?.some(({ id }) => id === submittedMessage.messageId)
                ? <DemoMessage user>{submittedMessage.text}</DemoMessage> : null}
            </>
          ) : null}
          {pending ? <p role="status" className="text-sm text-muted">{t(`shopReviewDemo.pending.${pending}`)}</p> : null}
          {error ? (
            <div className="space-y-2">
              <p role="alert" className="rounded-lg border border-step-error/30 bg-surface px-3 py-2 text-sm text-step-error">
                {error.message || t("shopReviewDemo.requestFailed")}
              </p>
              {state === undefined ? (
                <button type="button" className={secondaryClass} onClick={() => { setError(undefined); setLoadAttempt((attempt) => attempt + 1); }}>
                  {t("shopReviewDemo.retry")}
                </button>
              ) : null}
              {state !== undefined && submittedMessage ? (
                <button type="button" className={secondaryClass} onClick={() => sendMessage(messageText(submittedMessage))}>{t("shopReviewDemo.retry")}</button>
              ) : null}
              {error.modelConfigMissing ? (
                <button type="button" className={secondaryClass} onClick={chatInputBindings.onOpenLlmConfig}>{t("shopReviewDemo.modelSettings")}</button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="shrink-0 pt-2">
          {resourceHelp ? <p role="status" className="mx-auto max-w-full px-3 pb-1 text-xs text-muted"
            style={{ width: resolveChatInputWidth(chatInputBindings.chatColumnWidth) }}>{resourceHint}</p> : null}
          <DataTaskChatInput
            {...chatInputBindings}
            localWorkflow
            addFileAction={{ id: "demo-data", label: t("shopReviewDemo.demoData"), description: resourceHint, run: () => setResourceHelp(true) }}
            attachmentsApi={attachmentsApi}
            value={prompt ?? (state === null ? t("shopReviewDemo.prompt") : "")}
            onChange={setPrompt}
            onSubmitMessage={pending || state === undefined ? undefined : sendMessage}
            textArea={{ "aria-label": t("shopReviewDemo.question"), placeholder: state ? t("shopReviewDemo.followUp") : t("shopReviewDemo.question"),
              maxLength: 1000, disabled: !!pending || state === undefined }}
            sendButton={{ "aria-label": t("shopReviewDemo.send") }}
            showDisclaimer={false}
          />
      </div>
    </section>
  );
}

function messageText(command: MessageCommand) {
  return command.action === "start" ? command.prompt : command.text;
}

function requestError(cause: unknown) {
  return {
    message: cause instanceof Error ? cause.message : "",
    modelConfigMissing: cause instanceof ConfigApiError && cause.code === "PROVIDER_CONFIG_MISSING",
  };
}

function commandCommitted(command: ShopReviewDemoCommand, state: ShopReviewDemoState) {
  if (command.action === "start") return state.prompt === command.prompt;
  if (command.action === "chat") return state.turns?.some(({ id, user }) => id === command.messageId && user === command.text);
  if (state.report.id !== command.reportId) return false;
  if (command.action === "save") {
    return state.report.revision > command.revision && draftFields.every((field) => state.draft[field] === command.draft[field]);
  }
  if (state.report.revision !== command.revision || state.approvedRevision !== command.revision) return false;
  return command.action === "confirm" || !!state.execution;
}

function DemoMessage({ user, model, children }: { user?: boolean; model?: string; children: ReactNode }) {
  const { currentUser } = useDataTaskIdentity();
  return user ? (
    <div className="flex items-end justify-end gap-3" data-testid="shop-review-demo-user-message">
      <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-surface-subtle px-4 py-2.5 text-sm leading-relaxed">{children}</div>
      <span role="img" aria-label={currentUser.displayName} title={currentUser.displayName} className={avatarClass}>{identityInitials(currentUser)}</span>
    </div>
  ) : (
    <article className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
      <span aria-hidden="true" className={avatarClass}>D</span>
      <p className="text-xs font-semibold text-muted">DataLab{model ? <span className="font-normal"> · {model}</span> : null}</p>
      <div className="col-start-2 min-w-0 space-y-3 text-sm leading-relaxed">{children}</div>
    </article>
  );
}

function Inspection({ inspection }: { inspection: ShopReviewDemoState["inspection"] }) {
  const { locale, t } = useLocale();
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: "exceptZero" });
  return (
    <section className={cardClass} data-testid="shop-review-demo-inspection" data-tool-call-id={inspection.toolCallId}>
      <div>
        <p className="text-xs text-muted">{inspection.storeName} · {t("shopReviewDemo.simulatedData")}</p>
        <h3 className="font-semibold">{t(`shopReviewDemo.signals.${inspection.signal}`)}</h3>
      </div>
      <p>{inspection.summary}</p>
      <table className="w-full text-left tabular-nums">
        <thead className="text-xs text-muted">
          <tr>
            <th scope="col" className="pb-1 font-medium">{t("shopReviewDemo.metric")}</th>
            <th scope="col" className="pb-1 font-medium"><span>{t("shopReviewDemo.baseline")}</span><br />{inspection.baseline.startDate} – {inspection.baseline.endDate}</th>
            <th scope="col" className="pb-1 font-medium"><span>{t("shopReviewDemo.comparison")}</span><br />{inspection.comparison.startDate} – {inspection.comparison.endDate}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-border"><th scope="row" className="py-1 font-medium">{t("shopReviewDemo.sales")}</th><td>{number.format(inspection.sales.baseline)}</td><td>{number.format(inspection.sales.current)} <span className="text-xs text-muted">({percent.format(inspection.sales.changePercent)}%)</span></td></tr>
          <tr className="border-t border-border"><th scope="row" className="py-1 font-medium">{t("shopReviewDemo.visitors")}</th><td>{number.format(inspection.visitors.baseline)}</td><td>{number.format(inspection.visitors.current)}</td></tr>
        </tbody>
      </table>
      <ToolCallDetails label={t("shopReviewDemo.inspectionCall")} id={inspection.toolCallId} profile={inspection.profileName} />
    </section>
  );
}

function Execution({ execution }: { execution: NonNullable<ShopReviewDemoState["execution"]> }) {
  const { locale, t } = useLocale();
  const date = new Date(execution.executedAt);
  return (
    <section className={cardClass} data-testid="shop-review-demo-execution" data-tool-call-id={execution.toolCallId}>
      <h3 className="font-semibold">{t("shopReviewDemo.executed")}</h3>
      <dl className="grid gap-2 sm:grid-cols-2">
        <div><dt className="text-xs text-muted">{t("shopReviewDemo.beforeCreative")}</dt><dd className="break-words">{execution.beforeCreative}</dd></div>
        <div><dt className="text-xs text-muted">{t("shopReviewDemo.afterCreative")}</dt><dd className="break-words">{execution.afterCreative}</dd></div>
      </dl>
      {Number.isFinite(date.getTime()) ? (
        <time className="text-xs text-muted" dateTime={execution.executedAt}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date)}</time>
      ) : null}
      <ToolCallDetails label={t("shopReviewDemo.executionCall")} id={execution.toolCallId} profile={execution.profileName} />
    </section>
  );
}

function ToolCallDetails({ label, id, profile }: { label: string; id: string; profile: string }) {
  const t = useT();
  return (
    <details className="rounded-md bg-surface-subtle px-3 py-2">
      <summary className="cursor-pointer text-xs font-medium">{label}</summary>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
        <dt className="text-muted">{t("shopReviewDemo.toolCallId")}</dt><dd className="break-all font-mono">{id}</dd>
        <dt className="text-muted">{t("shopReviewDemo.model")}</dt><dd className="break-words">{profile}</dd>
      </dl>
    </details>
  );
}

function ReportEditor({ draft, disabled, onCancel, onSave }: {
  draft: ShopReviewDemoDraft;
  disabled: boolean;
  onCancel: () => void;
  onSave: (draft: ShopReviewDemoDraft) => void;
}) {
  const t = useT();
  const [value, setValue] = useState(draft);
  const cleaned = { diagnosis: value.diagnosis.trim(), action: value.action.trim(), replacementCreative: value.replacementCreative.trim() };
  const canSave = draftFields.every((field) => cleaned[field]) && draftFields.some((field) => cleaned[field] !== draft[field]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!disabled && canSave) onSave(cleaned);
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      {draftFields.map((field) => (
        <label className="block space-y-1.5 text-xs font-medium" key={field}>
          <span>{t(`shopReviewDemo.${field}`)}</span>
          <textarea className={fieldClass} required disabled={disabled} value={value[field]}
            rows={field === "replacementCreative" ? 2 : 3} maxLength={field === "replacementCreative" ? 240 : 2000}
            onChange={(event) => setValue({ ...value, [field]: event.currentTarget.value })} />
        </label>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryClass} disabled={disabled || !canSave}>{t("shopReviewDemo.saveReport")}</button>
        <button type="button" className={secondaryClass} disabled={disabled} onClick={onCancel}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}
