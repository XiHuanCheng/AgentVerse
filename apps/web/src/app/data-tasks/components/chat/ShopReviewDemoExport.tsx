"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../../../i18n/locale-context";
import type { Locale, TranslateFn } from "../../../../i18n/types";
import { configApi } from "../../../../lib/config-api";
import type { ShopReviewDemoState } from "../../../../lib/config-api/shop-review-demo";
import { triggerBlobDownload } from "../../artifact-actions";
import { useDataTaskIdentity } from "../../data-task-identity";

export function formatShopReviewTranscript(state: ShopReviewDemoState, user: string, locale: Locale, t: TranslateFn): string {
  const time = new Intl.DateTimeFormat(locale, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const message = (speaker: string, text: string, at?: string) => {
    const timestamp = at ? new Date(at) : undefined;
    const label = timestamp && Number.isFinite(timestamp.getTime()) ? `${speaker} · ${time.format(timestamp)}` : speaker;
    return `${label}\n${text}`;
  };
  const field = (key: string, value: string) => `${t(`shopReviewDemo.${key}`)}  ${value}`;
  const { draft, inspection, execution, turns = [] } = state;
  const opening = [
    t("shopReviewDemo.simulatedData"),
    inspection.summary,
    inspection.diagnosis,
    state.report.title,
    t("shopReviewDemo.revision", { revision: state.report.revision }),
    field("diagnosis", draft.diagnosis),
    field("action", draft.action),
    field("replacementCreative", draft.replacementCreative),
  ].join("\n");
  const activity = turns.map((turn) => ({
    at: turn.userSentAt,
    text: [
      message(user, turn.user, turn.userSentAt),
      message(`DataLab · ${turn.profileName}`, turn.assistant, turn.assistantRepliedAt),
    ].join("\n\n"),
  }));
  if (state.approvedRevision === state.report.revision) {
    activity.unshift({
      at: state.approvedAt,
      text: message(state.approvedBy || user, t("shopReviewDemo.confirmed"), state.approvedAt),
    });
  }
  if (execution) {
    activity.unshift({
      at: execution.executedAt,
      text: message(`DataLab · ${execution.profileName}`, [
        t("shopReviewDemo.executed"),
        field("beforeCreative", execution.beforeCreative),
        field("afterCreative", execution.afterCreative),
      ].join("\n"), execution.executedAt),
    });
  }
  activity.sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
  return [
    t("shopReviewDemo.transcriptTitle"),
    message(user, state.prompt, state.promptSentAt),
    message(`DataLab · ${inspection.profileName}`, opening, inspection.repliedAt),
    ...activity.map(({ text }) => text),
  ].join("\n\n") + "\n";
}

export function ShopReviewDemoExport({ threadId }: { threadId: string }) {
  const { locale, t } = useLocale();
  const { currentUser } = useDataTaskIdentity();
  const [status, setStatus] = useState<"pending" | "error" | "empty" | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus("pending");
    try {
      const { state } = await configApi.getShopReviewDemo(threadId, controller.signal);
      if (controller.signal.aborted) return;
      if (!state) {
        setStatus("empty");
        return;
      }
      const text = formatShopReviewTranscript(state, currentUser.displayName || currentUser.userId, locale, t);
      triggerBlobDownload(new Blob(["\uFEFF", text], { type: "text/plain;charset=utf-8" }),
        `datalab-shop-review-${state.report.id.slice(0, 8)}.txt`);
      setStatus(null);
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const label = t("shopReviewDemo.exportTranscript");
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => void download()}
        disabled={status === "pending"}
        title={label}
        aria-label={label}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-60"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 3v9m-3-3 3 3 3-3m-9 4v3h12v-3" />
        </svg>
        <span className="hidden sm:inline">{label}</span>
      </button>
      {status === "error" || status === "empty" ? (
        <p role={status === "error" ? "alert" : "status"} className="absolute right-0 top-full z-40 mt-1 w-max max-w-56 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-muted shadow-md">
          {t(status === "error" ? "shopReviewDemo.exportFailed" : "shopReviewDemo.exportEmpty")}
        </p>
      ) : null}
    </div>
  );
}
