"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useAttachments } from "@copilotkit/react-core/v2";
import { useLocale, useT } from "../../../../i18n/locale-context";
import { configApi, ConfigApiError } from "../../../../lib/config-api";
import { identityInitials, useDataTaskIdentity } from "../../data-task-identity";
import { resolveChatInputWidth } from "../../chat-input-layout";
import { DataTaskChatInput } from "./DataTaskChatInput";
import { useDataTaskChatInputBindings } from "./DataTaskChatInputBindingsContext";
import type {
  ShopReviewAnalysis,
  ShopReviewCommand,
  ShopReviewDraft,
  ShopReviewReport,
  ShopReviewSource,
  ShopReviewSourceKind,
  ShopReviewState,
} from "../../../../lib/config-api/shop-review";

const fieldClass = "min-h-9 w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30";
const buttonClass = "inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-default disabled:opacity-50";
const primaryClass = `${buttonClass} bg-foreground text-surface hover:opacity-85`;
const secondaryClass = `${buttonClass} border border-border bg-surface text-foreground hover:bg-surface-subtle`;
const cardClass = "space-y-3 rounded-xl border border-border bg-surface px-4 py-3";
const avatarClass = "grid size-7 shrink-0 place-items-center rounded-lg border border-border bg-surface-subtle text-xs font-semibold";

const sourceKinds = ["shop", "product", "note"] as const;
const columnFields = {
  shop: ["date", "storeName", "paidUnits", "paidOrders", "visitors", "payingBuyers"],
  product: ["date", "sku", "productName", "paidUnits", "paidOrders"],
  note: ["date", "noteId", "noteTitle", "views", "likes", "shares"],
} as const;

type ReviewRequest = (command: ShopReviewCommand | FormData) => Promise<boolean>;

export function ShopReviewConversation({
  threadId,
  onViewReport,
  onReportChange,
  onOpenRectification,
  onOpenLocalFiles,
}: {
  threadId: string;
  onViewReport: (report: ShopReviewReport) => void;
  onReportChange?: (report: ShopReviewReport | null) => void;
  onOpenRectification: (taskId: string) => void;
  onOpenLocalFiles: () => void;
}) {
  const t = useT();
  const chatInputBindings = useDataTaskChatInputBindings();
  const chatContentWidth = resolveChatInputWidth(chatInputBindings.chatColumnWidth);
  const attachmentsApi = useAttachments({ config: { enabled: false } });
  const [state, setState] = useState<ShopReviewState | null>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>();
  const [replace, setReplace] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [reviewingReportId, setReviewingReportId] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [followUps, setFollowUps] = useState<Array<{ text: string; reply: string }>>([]);
  const activeRequest = useRef<AbortController>(null);
  const transcript = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void configApi.getShopReview(threadId, controller.signal).then((response) => {
      if (!controller.signal.aborted) setState(response.state);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : null);
    });
    return () => {
      controller.abort();
      activeRequest.current?.abort();
    };
  }, [loadAttempt, threadId]);

  useEffect(() => {
    const scroller = transcript.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [state, reviewingReportId, editing, followUps]);

  const request: ReviewRequest = async (command) => {
    if (activeRequest.current) return false;
    const controller = new AbortController();
    activeRequest.current = controller;
    setPending(true);
    setError(undefined);
    try {
      const response = await configApi.updateShopReview(threadId, command, controller.signal);
      if (controller.signal.aborted) return false;
      setState(response.state);
      return true;
    } catch (err) {
      if (controller.signal.aborted) return false;
      if (err instanceof ConfigApiError && err.status === 409) {
        const latest = await configApi.getShopReview(threadId, controller.signal).catch(() => undefined);
        if (latest && !controller.signal.aborted) setState(latest.state);
      }
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : t("shopReview.requestFailed"));
      return false;
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  };

  const importReports = async (form: FormData) => {
    if (await request(form)) setReplace(false);
  };

  const report = state?.report;
  const reportLoaded = state !== undefined;
  useEffect(() => {
    if (reportLoaded) onReportChange?.(report ?? null);
  }, [onReportChange, report, reportLoaded]);
  const action = state?.action;
  const accepted = !!report && state?.reportAcceptance?.reportId === report.id;
  const rectification = state?.rectificationRequest;
  const task = state?.rectificationTask;
  const canSend = !!report && !!action && accepted && !rectification && !task && !editing;
  const askToAccept = !!report && (reviewingReportId === report.id || accepted);
  const taskProgress = task ? t(
    task.status === "recorded" ? "shopReview.progressRecorded" : "shopReview.progressPending",
    { target: task.draft.target, owner: task.draft.owner },
  ) : "";
  const sendMessage = async (text: string) => {
    if (!text || pending) return;
    const startRectification = /^(?:(?:请|麻烦|帮我|我确认|我要)\s*)*(?:发起整改|提交整改|创建整改任务)(?:[。！!\s])*$|^(?:please\s+)?(?:start|submit|request)\s+(?:the\s+)?rectification[.!]?$/iu.test(text);
    if (canSend && startRectification) {
      if (!(await request({ action: "request_rectification", reportId: report.id, revision: action.revision, text }))) {
        setMessage((draft) => draft || text);
      }
      return;
    }
    const guidance = editing ? "shopReview.finishEditing"
      : rectification ? "shopReview.confirmInChat"
      : canSend ? "shopReview.actionPrompt"
      : report ? "shopReview.reportReady"
      : state?.analysis ? "shopReview.reportSuggestion"
      : state ? "shopReview.importedMessage" : "shopReview.intro";
    setFollowUps((current) => [...current, { text, reply: taskProgress || t(guidance) }]);
  };
  const viewReportButton = report ? (
    <button type="button" className={secondaryClass} onClick={() => onViewReport(report)}>
      {t("shopReview.viewReport")}
    </button>
  ) : null;

  return (
    <section
      id="shop-review-conversation"
      aria-label={t("shopReview.title")}
      data-testid="shop-review-conversation"
      aria-busy={pending}
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface"
    >
      <div ref={transcript} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges]">
      <div data-testid="shop-review-message-column" className="mx-auto max-w-full space-y-5 py-6" style={{ width: chatContentWidth }}>
        {error !== undefined ? <p role="alert" className="rounded-lg border border-step-error/30 bg-surface px-3 py-2 text-sm text-step-error">{error ?? t("shopReview.requestFailed")}</p> : null}
        {state === undefined ? (
          error !== undefined ? (
            <button type="button" className={secondaryClass} onClick={() => { setError(undefined); setLoadAttempt((value) => value + 1); }}>
              {t("shopReview.retry")}
            </button>
          ) : <p role="status" className="text-sm text-muted">{t("common.loading")}</p>
        ) : null}
        {state === null || replace ? (
          <ReviewMessage>
            <p>{t("shopReview.intro")}</p>
            <ReviewImportForm
              initialStore={state?.storeName}
              pending={pending}
              onImport={importReports}
              onCancel={replace ? () => setReplace(false) : undefined}
            />
          </ReviewMessage>
        ) : null}
        {state && !replace ? (
          <>
            {state.stage === "imported" ? (
              <ReviewMessage>
                <p>{t("shopReview.importedMessage")}</p>
                <SourceReview state={state} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={pending} className={primaryClass} onClick={() => void request({ action: "analyze", importId: state.importId })}>
                    {t("shopReview.confirmImport")}
                  </button>
                  <button type="button" disabled={pending} className={secondaryClass} onClick={() => { setError(undefined); setReplace(true); }}>
                    {t("shopReview.replace")}
                  </button>
                </div>
              </ReviewMessage>
            ) : null}
            {state.analysis ? (
              <ReviewMessage>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-surface-subtle px-2 py-1 text-xs font-medium text-muted">{state.storeName}</span>
                  <span className="text-xs tabular-nums text-muted">{state.analysis.comparison.startDate} – {state.analysis.comparison.endDate}</span>
                </div>
                <h3 className="text-lg font-semibold">{t(`shopReview.monitoring.${state.analysis.signal}`)}</h3>
                <p className="font-medium">{state.analysis.summary}</p>
                <p className="text-muted">{state.analysis.diagnosis}</p>
                <MonitoringEvidence analysis={state.analysis} />
                {state.analysis.products[0]?.name ? (
                  <p>{t("shopReview.productFocus", { target: state.analysis.products[0].name })}</p>
                ) : null}
                <details className="rounded-lg border border-border p-3">
                  <summary className="cursor-pointer text-sm font-medium">{t("shopReview.analysisTitle")}</summary>
                  <div className="mt-3 space-y-2"><AnalysisCard analysis={state.analysis} /><SourceReview state={state} /></div>
                </details>
                {state.stage === "analyzed" ? (
                  <>
                    <p>{t("shopReview.reportSuggestion")}</p>
                    <button type="button" disabled={pending} className={primaryClass} onClick={() => void request({ action: "generate_report", importId: state.importId })}>
                      {t("shopReview.generateReport")}
                    </button>
                  </>
                ) : null}
              </ReviewMessage>
            ) : null}
            {report ? (
              <>
                <ReviewMessage user>{t("shopReview.generateReport")}</ReviewMessage>
                <ReviewMessage>
                  <p>{t("shopReview.reportReady")}</p>
                  <section className={`${cardClass} bg-surface-subtle`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="rounded-md border border-border bg-surface px-2 py-1 text-xs font-semibold text-muted">HTML</span>
                      <h3 className="min-w-0 break-words text-sm font-semibold">{report.title}</h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {viewReportButton}
                      {!askToAccept ? <button type="button" className={primaryClass} onClick={() => setReviewingReportId(report.id)}>{t("shopReview.next")}</button> : null}
                    </div>
                  </section>
                </ReviewMessage>
              </>
            ) : null}
            {askToAccept ? (
              <ReviewMessage>
                <p className="font-medium">{t("shopReview.acceptQuestion")}</p>
                {!accepted ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={primaryClass} disabled={pending} onClick={() => void request({ action: "accept_report", reportId: report.id })}>
                      {t("shopReview.acceptReport")}
                    </button>
                    <button type="button" className={secondaryClass} onClick={() => onViewReport(report)}>{t("shopReview.recheckReport")}</button>
                  </div>
                ) : null}
              </ReviewMessage>
            ) : null}
            {accepted && action ? (
              <>
                <ReviewMessage user>{t("shopReview.acceptReply")}</ReviewMessage>
                <ReviewMessage>
                  {!task ? <p className="font-medium">{t("shopReview.actionProposed")}</p> : null}
                  {task ? (
                    <details className="rounded-xl border border-border bg-surface-subtle px-4 py-3">
                      <summary className="cursor-pointer font-medium">
                        <span className="ml-1">{t("shopReview.handoffCard")}</span>
                        <span className="ml-2 rounded-full border border-border bg-surface px-2 py-0.5 text-xs text-muted">{t("common.completed")}</span>
                      </summary>
                      <div className="mt-3"><ActionDetails draft={task.draft} /></div>
                    </details>
                  ) : editing ? (
                    <ActionEditor
                      key={`${report.id}:${action.revision}`}
                      action={action}
                      pending={pending}
                      onCancel={() => setEditing(false)}
                      onSave={async (draft) => {
                        if (await request({ action: "save_action", reportId: report.id, revision: action.revision, draft })) setEditing(false);
                      }}
                    />
                  ) : <ActionDetails draft={action.draft} />}
                  {!editing && !task ? (
                    <>
                      {!rectification ? <p>{t("shopReview.actionPrompt")}</p> : null}
                      {!action.confirmation ? (
                        <button type="button" className={secondaryClass} disabled={pending} onClick={() => setEditing(true)}>{t("shopReview.editAction")}</button>
                      ) : null}
                    </>
                  ) : null}
                </ReviewMessage>
              </>
            ) : null}
            {action?.confirmation && !task && !accepted ? (
              <ReviewMessage>
                <p className="font-semibold">{t("shopReview.confirmed")}</p>
                <ActionDetails draft={action.draft} />
              </ReviewMessage>
            ) : null}
            {rectification && report && action ? (
              <>
                <ReviewMessage user>{rectification.text}</ReviewMessage>
                <ReviewMessage>
                  <p>{t("shopReview.rectificationQuestion", { target: action.draft.target })}</p>
                  {!task ? (
                    <button type="button" className={primaryClass} disabled={pending || editing} onClick={() => void request({
                      action: "confirm_rectification", reportId: report.id, revision: action.revision, requestId: rectification.id,
                    })}>{t("shopReview.confirmRectification")}</button>
                  ) : null}
                </ReviewMessage>
              </>
            ) : null}
            {task ? (
              <>
                <ReviewMessage user>{t("shopReview.confirmRectification")}</ReviewMessage>
                <ReviewMessage>
                  <h3 className="font-semibold">{t("shopReview.taskHandoff")}</h3>
                  <p>{taskProgress}</p>
                  <button type="button" className={`${primaryClass} gap-2`} onClick={() => onOpenRectification(task.id)}>
                    {t("shopReview.launch")} <span aria-hidden="true">↗</span>
                  </button>
                </ReviewMessage>
              </>
            ) : null}
          </>
        ) : null}
        {followUps.map(({ text, reply }, index) => (
          <div key={index} className="space-y-5">
            <ReviewMessage user>{text}</ReviewMessage>
            <ReviewMessage><p>{reply}</p></ReviewMessage>
          </div>
        ))}
        {pending ? <p role="status" className="text-sm text-muted">{t("shopReview.processing")}</p> : null}
      </div>
      </div>
      <div className="shrink-0 pt-2">
        <DataTaskChatInput
          {...chatInputBindings}
          localWorkflow
          addFileAction={{
            id: "preview-local-file",
            label: t("filePreview.openFile"),
            description: t("shopReview.previewLocalFile"),
            run: onOpenLocalFiles,
          }}
          attachmentsApi={attachmentsApi}
          value={message}
          onChange={setMessage}
          onSubmitMessage={pending ? undefined : (text) => void sendMessage(text)}
          textArea={{
            "aria-label": t("shopReview.composeLabel"),
            placeholder: t(canSend ? "shopReview.composePlaceholder" : task ? "shopReview.askProgress" : "shopReview.askReview"),
            maxLength: 500,
            disabled: pending,
          }}
          sendButton={{ "aria-label": t("shopReview.send") }}
          showDisclaimer={false}
        />
      </div>
    </section>
  );
}

function ReviewMessage({ user, children }: { user?: boolean; children: ReactNode }) {
  const { currentUser } = useDataTaskIdentity();
  return user ? (
    <div data-testid="shop-review-user-message" className="flex items-center justify-end gap-3">
      <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-surface-subtle px-4 py-2.5 text-sm leading-relaxed">{children}</div>
      <span role="img" aria-label={currentUser.displayName} title={currentUser.displayName} className={avatarClass}>
        {identityInitials(currentUser)}
      </span>
    </div>
  ) : (
    <article data-testid="shop-review-assistant-message" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
      <span aria-hidden="true" className={avatarClass}>D</span>
      <p className="text-xs font-semibold text-muted">DataLab</p>
      <div className="col-start-2 min-w-0 space-y-3 text-sm leading-relaxed">
        {children}
      </div>
    </article>
  );
}

function MonitoringEvidence({ analysis }: { analysis: ShopReviewAnalysis }) {
  const { locale, t } = useLocale();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const metrics = analysis.metrics.filter((metric) => (
    (metric.key === "visitors" || metric.key === "conversion") && metric.baseline !== null && metric.current !== null
  ));
  const product = analysis.products[0];
  if (!metrics.length && !product) return null;
  return (
    <dl className="grid gap-x-4 gap-y-2 rounded-lg bg-surface-subtle px-3 py-2 sm:grid-cols-3">
      {metrics.map((metric) => (
        <div key={metric.key}>
          <dt className="text-xs text-muted">{t(`shopReview.fields.${metric.key}`)}</dt>
          <dd className="font-medium tabular-nums">{number.format(metric.baseline!)}{metric.unit === "%" ? "%" : ""} → {number.format(metric.current!)}{metric.unit === "%" ? "%" : ""}</dd>
        </div>
      ))}
      {product ? (
        <div>
          <dt className="text-xs text-muted">{product.name || product.sku}</dt>
          <dd className="font-medium tabular-nums">{number.format(product.baseline)} → {number.format(product.current)}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function ReviewImportForm({ initialStore, pending, onImport, onCancel }: {
  initialStore?: string;
  pending: boolean;
  onImport: (form: FormData) => Promise<void>;
  onCancel?: () => void;
}) {
  const t = useT();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.set("action", "import");
    for (const kind of sourceKinds) {
      const file = data.get(`${kind}File`);
      if (!(file instanceof File) || file.size === 0) {
        data.delete(`${kind}File`);
        data.delete(`${kind}Mapping`);
        data.delete(`${kind}Sheet`);
      }
    }
    void onImport(data);
  };

  return (
    <form onSubmit={submit} className={`${cardClass} space-y-4`}>
      <div>
        <h3 className="text-base font-semibold">{t("shopReview.importTitle")}</h3>
        <p className="mt-1 text-sm text-muted">{t("shopReview.importHint")}</p>
      </div>
      <label className="block space-y-1 text-sm font-medium">
        <span>{t("shopReview.fields.storeName")}</span>
        <input name="storeName" required maxLength={100} className={fieldClass} defaultValue={initialStore} />
      </label>
      <SourceInput kind="shop" />
      <details className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer text-sm font-medium">{t("shopReview.additionalReports")}</summary>
        <div className="mt-3 space-y-3">
          <SourceInput kind="product" />
          <SourceInput kind="note" />
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={primaryClass}>{t("shopReview.importReport")}</button>
        {onCancel ? <button type="button" disabled={pending} className={secondaryClass} onClick={onCancel}>{t("common.cancel")}</button> : null}
      </div>
    </form>
  );
}

function SourceInput({ kind }: { kind: ShopReviewSourceKind }) {
  const t = useT();
  const [mapping, setMapping] = useState<Record<string, string>>({});
  return (
    <div className="space-y-2">
      <label className="block space-y-1 text-sm font-medium">
        <span>{t(`shopReview.sources.${kind}`)}</span>
        <input
          type="file"
          name={`${kind}File`}
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          required={kind === "shop"}
          className={`${fieldClass} file:mr-3 file:rounded file:border-0 file:bg-surface-subtle file:px-2 file:py-1 file:text-current`}
        />
      </label>
      <details className="text-sm text-muted">
        <summary className="cursor-pointer text-xs font-medium">{t("shopReview.mapping")}</summary>
        <p className="my-2 text-xs">{t("shopReview.mappingHint")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span>{t("shopReview.sheetName")}</span>
            <input name={`${kind}Sheet`} className={fieldClass} />
          </label>
          {columnFields[kind].map((field) => (
            <label key={field} className="space-y-1 text-xs">
              <span>{t("shopReview.columnLabel", { field: t(`shopReview.fields.${field}`) })}</span>
              <input
                value={mapping[field] ?? ""}
                className={fieldClass}
                onChange={(event) => {
                  const heading = event.currentTarget.value;
                  setMapping((current) => ({ ...current, [field]: heading }));
                }}
              />
            </label>
          ))}
        </div>
      </details>
      <input
        type="hidden"
        name={`${kind}Mapping`}
        value={JSON.stringify(Object.fromEntries(Object.entries(mapping).filter(([, header]) => header.trim()).map(([field, header]) => [field, header.trim()])))}
      />
    </div>
  );
}

function SourceReview({ state }: { state: ShopReviewState }) {
  const t = useT();
  const sources = (
    <ul className="divide-y divide-border" aria-label={t("shopReview.sourceReview")}>
      {state.sources.map((source) => <SourceSummary key={source.kind} source={source} />)}
    </ul>
  );
  if (state.stage === "imported") {
    return (
      <section className={cardClass}>
        <h3 className="text-base font-semibold">{t("shopReview.sourceReview")} · {state.storeName}</h3>
        {sources}
      </section>
    );
  }
  return (
    <details className={cardClass}>
      <summary className="cursor-pointer text-sm font-semibold">{t("shopReview.sourceReview")} · {state.storeName}</summary>
      {sources}
    </details>
  );
}

function SourceSummary({ source }: { source: ShopReviewSource }) {
  const t = useT();
  const labels = (fields: string[]) => fields.map((field) => t(`shopReview.fields.${field}`)).join(" · ");
  return (
    <li className="py-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <strong>{t(`shopReview.sources.${source.kind}`)}</strong>
        <span className="min-w-0 break-all text-xs text-muted">{source.filename}{source.sheet ? ` · ${source.sheet}` : ""}</span>
      </div>
      <p className="mt-1 text-xs text-muted">{source.startDate} – {source.endDate} · {t("shopReview.rowCount", { count: source.rowCount })}</p>
      {source.metrics.length ? <p className="mt-1 text-xs">{t("shopReview.recognized")} · {labels(source.metrics)}</p> : null}
      {source.missingMetrics.length ? <p className="mt-1 text-xs text-muted">{t("shopReview.missing")} · {labels(source.missingMetrics)}</p> : null}
    </li>
  );
}

function AnalysisCard({ analysis }: { analysis: ShopReviewAnalysis }) {
  const { locale, t } = useLocale();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const display = (value: number | null, unit: string) => value === null ? "—" : `${number.format(value)}${unit === "%" ? "%" : ""}`;
  return (
    <section className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{t("shopReview.analysisTitle")}</h3>
        <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium">{t(`shopReview.signals.${analysis.signal}`)}</span>
      </div>
      <p className="text-xs text-muted">{analysis.baseline.startDate} – {analysis.baseline.endDate} / {analysis.comparison.startDate} – {analysis.comparison.endDate}</p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-xs tabular-nums">
          <thead className="text-muted">
            <tr><th scope="col" className="py-2">{t("shopReview.metric")}</th><th scope="col">{t("shopReview.baseline")}</th><th scope="col">{t("shopReview.comparison")}</th></tr>
          </thead>
          <tbody>
            {analysis.metrics.map((metric) => (
              <tr className="border-t border-border" key={`${metric.source}:${metric.key}`}>
                <th scope="row" className="py-2 pr-3 font-medium">{metric.label} <span className="text-muted">· {t(`shopReview.sourceShort.${metric.source}`)}</span></th>
                <td className="pr-3">{display(metric.baseline, metric.unit)}</td><td>{display(metric.current, metric.unit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {analysis.products.length ? (
        <div className="text-xs">
          <p className="font-semibold">{t("shopReview.productContribution")}</p>
          <ul className="mt-1 space-y-1 text-muted">
            {analysis.products.slice(0, 3).map((product) => <li key={product.sku}>{product.name || product.sku} · {number.format(product.baseline)} → {number.format(product.current)}</li>)}
          </ul>
        </div>
      ) : null}
      {analysis.missingEvidence.length ? (
        <div className="rounded-lg bg-surface-subtle px-3 py-2 text-sm text-muted">
          <p className="font-medium text-foreground">{t("shopReview.missingEvidence")}</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">{analysis.missingEvidence.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      ) : null}
    </section>
  );
}

const draftFields = ["target", "action", "owner", "dueDate", "metric"] as const;

function ActionDetails({ draft }: { draft: ShopReviewDraft }) {
  const t = useT();
  return (
    <section className={`${cardClass} bg-surface-subtle`}>
      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        {draftFields.map((field) => (
          <div key={field} className={field === "action" ? "sm:col-span-2" : ""}>
            <dt className="text-xs text-muted">{t(`shopReview.fields.${field}`)}</dt>
            <dd className="whitespace-pre-wrap break-words">{draft[field]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ActionEditor({ action, pending, onSave, onCancel }: {
  action: NonNullable<ShopReviewState["action"]>;
  pending: boolean;
  onSave: (draft: ShopReviewDraft) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(action.draft);
  const edited = draftFields.some((field) => draft[field] !== action.draft[field]);
  const update = (field: keyof ShopReviewDraft, value: string) => setDraft((current) => ({ ...current, [field]: value }));

  return (
    <form className={cardClass} onSubmit={(event) => {
      event.preventDefault();
      if (edited) void onSave(draft);
    }}>
      <h3 className="text-base font-semibold">{t("shopReview.nextAction")}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {draftFields.map((field) => (
          <label key={field} className={`space-y-1 text-xs font-medium ${field === "action" || field === "target" ? "sm:col-span-2" : ""}`}>
            <span>{t(`shopReview.fields.${field}`)}</span>
            {field === "action" ? (
              <textarea required rows={2} maxLength={2000} disabled={pending} className={fieldClass} value={draft[field]} onChange={(event) => update(field, event.currentTarget.value)} />
            ) : (
              <input required type={field === "dueDate" ? "date" : "text"} maxLength={field === "owner" ? 100 : 300} disabled={pending} className={fieldClass} value={draft[field]} onChange={(event) => update(field, event.currentTarget.value)} />
            )}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={!edited || pending} className={secondaryClass}>{t("shopReview.saveAction")}</button>
        <button type="button" disabled={pending} className={secondaryClass} onClick={onCancel}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}
