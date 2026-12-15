"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale, useT } from "../../../../i18n/locale-context";
import { configApi } from "../../../../lib/config-api";
import { DataMessageHeader } from "../../../../workbench/chat/ChatMessageMeta";
import type {
  MockOperationsAction,
  MockOperationsMetrics,
  MockOperationsReportDto,
  MockOperationsState,
} from "../../../../lib/config-api/mock-operations";

type SessionMockState = {
  threadId: string;
  value: MockOperationsState | null;
  pending?: MockOperationsAction;
  error?: boolean;
};

export function useMockOperations(threadId: string | undefined, enabled: boolean) {
  const [session, setSession] = useState<SessionMockState>();
  const [view, setView] = useState<{ threadId: string; open: boolean }>();
  const mutation = useRef<AbortController>(null);
  const current = session?.threadId === threadId ? session : undefined;

  useEffect(() => {
    if (!threadId || !enabled) return;
    const controller = new AbortController();
    void configApi.getMockOperations(threadId, controller.signal).then(({ state }) => {
      if (!controller.signal.aborted) setSession({ threadId, value: state });
    }).catch(() => {
      if (!controller.signal.aborted) setSession({ threadId, value: null });
    });
    return () => {
      controller.abort();
      mutation.current?.abort();
      mutation.current = null;
    };
  }, [enabled, threadId]);

  const run = async (action: MockOperationsAction) => {
    if (!threadId || !current || mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setSession({ ...current, error: false, pending: action });
    try {
      const { state } = await configApi.runMockOperationsAction(
        threadId, action, current.value?.report.id, controller.signal,
      );
      if (!controller.signal.aborted) setSession({ threadId, value: state });
    } catch {
      if (!controller.signal.aborted) {
        // The request can fail locally after the server persisted the transition.
        const recovered = await configApi.getMockOperations(threadId, controller.signal).catch(() => null);
        if (!controller.signal.aborted) {
          const value = recovered?.state ?? current.value;
          setSession({ threadId, value, error: value?.status === current.value?.status });
        }
      }
    } finally {
      if (mutation.current === controller) mutation.current = null;
    }
  };

  const visible = view && view.threadId === threadId ? view.open : Boolean(current?.value);
  const open = () => {
    if (!threadId || !current) return;
    setView({ threadId, open: true });
    if (!current.value) void run("start");
  };
  const close = () => {
    if (threadId) setView({ threadId, open: false });
  };

  return { current, visible, open, close, run };
}

const actionClass = "inline-flex min-h-9 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-60";
const secondaryClass = `${actionClass} border border-border bg-surface text-foreground hover:bg-surface-subtle`;
const primaryClass = `${actionClass} bg-[#c74512] text-white hover:bg-[#a83709]`;

function MockMessage({ children, fromUser = false }: { children: ReactNode; fromUser?: boolean }) {
  const t = useT();
  return (
    <li className={fromUser ? "av-user" : "av-assistant"}>
      <DataMessageHeader role={fromUser ? "user" : "assistant"} />
      <div className={fromUser
        ? "av-bubble break-words text-sm"
        : "w-full space-y-3 text-sm leading-6"}
      >
        <span className="sr-only">{t(fromUser ? "mockOperations.user" : "mockOperations.assistant")}</span>
        {children}
      </div>
    </li>
  );
}

export function MockOperationsTranscript({
  current,
  run,
  onViewReport,
}: {
  current: SessionMockState | undefined;
  run: (action: MockOperationsAction) => void;
  onViewReport: (report: MockOperationsReportDto) => void;
}) {
  const { locale, t } = useLocale();
  const state = current?.value;
  const review = state?.review;
  const pending = Boolean(current?.pending);
  const scrollRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    scrollRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [state?.status]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="mock-operations-chat">
      <ol ref={scrollRef} className="mx-auto max-w-3xl space-y-7 px-5 py-6">
        <MockMessage fromUser>{t("mockOperations.prompt")}</MockMessage>
        {!state && pending ? <MockMessage><p role="status">{t("mockOperations.loading")}</p></MockMessage> : null}
        {state ? (
          <>
            <MockMessage>
              <p><strong>{t("mockOperations.alert")}</strong> {state.report.summary}</p>
              <section className="rounded-xl border border-border bg-surface-subtle p-4">
                <span className="text-xs font-semibold text-muted">{t("mockOperations.badge")}</span>
                <h3 className="mb-3 text-base font-semibold">{state.report.title}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={secondaryClass} onClick={() => onViewReport(state.report)}>
                    {t("mockOperations.viewReport")}
                  </button>
                  {state.status === "report_ready" ? (
                    <button type="button" className={primaryClass} disabled={pending} onClick={() => run("confirm_report")}>
                      {t("mockOperations.useReport")}
                    </button>
                  ) : <span className="text-muted">{t("mockOperations.reportConfirmed")}</span>}
                </div>
              </section>
            </MockMessage>
            {state.status !== "report_ready" ? (
              <>
                <MockMessage fromUser>{t("mockOperations.useReport")}</MockMessage>
                <MockMessage>
                  <section className="rounded-xl border border-border p-4">
                    <h3 className="mb-2 text-base font-semibold">{t("mockOperations.proposal")}</h3>
                    <p>{state.strategy.productName} · {state.strategy.planName}</p>
                    <dl className="my-3 grid grid-cols-2 gap-3 rounded-lg bg-surface-subtle p-3">
                      <div><dt className="text-xs text-muted">{t("mockOperations.beforeCreative")}</dt><dd>{state.strategy.beforeCreative}</dd></div>
                      <div><dt className="text-xs text-muted">{t("mockOperations.afterCreative")}</dt><dd>{state.strategy.afterCreative}</dd></div>
                    </dl>
                    {state.status === "report_confirmed" ? (
                      <button type="button" className={primaryClass} disabled={pending} onClick={() => run("execute")}>
                        {t("mockOperations.execute")}
                      </button>
                    ) : null}
                  </section>
                </MockMessage>
              </>
            ) : null}
            {state.execution ? (
              <>
                <MockMessage fromUser>{t("mockOperations.execute")}</MockMessage>
                <MockMessage>
                  <p>{t("mockOperations.applied", { creative: state.execution.currentCreative })}</p>
                  {state.status === "executed" ? (
                    <button type="button" className={primaryClass} disabled={pending} onClick={() => run("replay")}>
                      {t("mockOperations.replay")}
                    </button>
                  ) : null}
                </MockMessage>
              </>
            ) : null}
            {review ? (
              <>
                <MockMessage fromUser>{t("mockOperations.replay")}</MockMessage>
                <MockMessage>
                  <section className="rounded-xl border border-border p-4">
                    <h3 className="text-base font-semibold">{t("mockOperations.review")}</h3>
                    <p className="text-muted">{review.periodLabel}</p>
                    <p className="my-2">{review.summary}</p>
                    <table className="w-full text-left tabular-nums">
                      <thead className="text-xs text-muted">
                        <tr><th className="py-2">{t("mockOperations.metric")}</th><th>{t("mockOperations.before")}</th><th>{t("mockOperations.after")}</th></tr>
                      </thead>
                      <tbody>
                        {([
                          ["sales", "sales"],
                          ["likeRate", "likes"],
                          ["shareRate", "shares"],
                        ] as const).map(([label, field]) => (
                          <tr key={label} className="border-t border-border">
                            <th className="py-2 font-medium">{t(`mockOperations.${label}`)}</th>
                            <td>{formatMetric(state.report.current, field, locale)}</td>
                            <td>{formatMetric(review.metrics, field, locale)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                </MockMessage>
              </>
            ) : null}
          </>
        ) : null}
        {current?.error ? (
          <MockMessage>
            <p role="alert">{t("mockOperations.error")}</p>
            {!state ? (
              <button type="button" className={secondaryClass} disabled={pending} onClick={() => run("start")}>
                {t("mockOperations.start")}
              </button>
            ) : null}
          </MockMessage>
        ) : null}
      </ol>
    </div>
  );
}

function formatMetric(metrics: MockOperationsMetrics, field: "sales" | "likes" | "shares", locale: string) {
  if (field === "sales") return metrics.sales.toLocaleString(locale);
  if (!metrics.views) return "—";
  return (metrics[field] / metrics.views).toLocaleString(locale, { style: "percent", maximumFractionDigits: 2 });
}
