"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useT } from "../../../../i18n/locale-context";
import { configApi } from "../../../../lib/config-api";
import type { MockOperationsReportDto } from "../../../../lib/config-api/mock-operations";
import type { ShopReviewReport } from "../../../../lib/config-api/shop-review";
import type { DataArtifact } from "../../data-task-state";

const chatHeaderIconButtonClass = "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 aria-expanded:bg-surface-subtle aria-expanded:text-foreground";

type ArtifactsProps = {
  threadId: string;
  artifacts: readonly DataArtifact[];
  mockReport?: MockOperationsReportDto;
  reviewReport?: ShopReviewReport | null;
  lookupManualReport: boolean;
  onViewArtifact: (artifact: DataArtifact) => void;
  onViewMockReport: (report: MockOperationsReportDto) => void;
  onViewShopReviewReport: (report: ShopReviewReport) => void;
};

export function ChatArtifactsPopover(props: ArtifactsProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const contentId = useId();
  const label = t("filePreview.primaryArtifacts");
  const [savedReport, setSavedReport] = useState<ShopReviewReport | null>();
  const [unavailable, setUnavailable] = useState(false);
  const { threadId, lookupManualReport, reviewReport } = props;
  const needsReport = lookupManualReport && reviewReport === undefined && savedReport === undefined;

  useEffect(() => {
    if (!open || !needsReport) return;
    const controller = new AbortController();
    void configApi.getShopReview(threadId, controller.signal).then(({ state }) => {
      if (!controller.signal.aborted) setSavedReport(state?.report ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setUnavailable(true);
    });
    return () => controller.abort();
  }, [open, needsReport, threadId]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        onClick={() => {
          setUnavailable(false);
          setOpen(!open);
        }}
        className={chatHeaderIconButtonClass}
      >
        <DocumentIcon stacked />
      </button>
      {open && (
        <section id={contentId} aria-label={label} className="absolute right-0 top-full z-40 mt-2 w-[min(19rem,calc(100vw-4.5rem))] rounded-xl border border-border bg-surface shadow-lg">
          <h3 className="px-3.5 pb-1 pt-3 text-sm font-semibold">{label}</h3>
          <ArtifactList
            {...props}
            reviewReport={reviewReport === undefined ? savedReport : reviewReport}
            loading={needsReport && !unavailable}
            unavailable={needsReport && unavailable}
            onSelect={(show) => {
              setOpen(false);
              trigger.current?.focus();
              show();
            }}
          />
        </section>
      )}
    </div>
  );
}

function ArtifactList({
  artifacts, mockReport, reviewReport, loading, unavailable, onViewArtifact, onViewMockReport, onViewShopReviewReport, onSelect,
}: ArtifactsProps & { loading: boolean; unavailable: boolean; onSelect: (show: () => void) => void }) {
  const t = useT();
  const hasReport = Boolean(reviewReport || mockReport);
  const hasItems = artifacts.length > 0 || hasReport;
  return (
    <div className="max-h-72 overflow-y-auto overscroll-contain px-2 pb-2 pt-1">
      {hasItems && <ul className="space-y-1">
        {reviewReport && <ArtifactItem primary title={reviewReport.title} filename={reviewReport.filename} onClick={() => onSelect(() => onViewShopReviewReport(reviewReport))} />}
        {mockReport && <ArtifactItem primary={!reviewReport} title={mockReport.title} filename={mockReport.filename} onClick={() => onSelect(() => onViewMockReport(mockReport))} />}
        {artifacts.map((artifact, index) => {
          const filename = artifact.detail?.type === "file" ? artifact.detail.path : artifact.sourcePath;
          return <ArtifactItem key={artifact.id} primary={!hasReport && index === 0} title={artifact.title} filename={filename} onClick={() => onSelect(() => onViewArtifact(artifact))} />;
        })}
      </ul>}
      {loading && !hasItems ? (
        <p role="status" className="px-2 py-2 text-xs text-muted">{t("common.loading")}</p>
      ) : unavailable ? (
        <p role="status" className="px-2 py-2 text-xs text-muted">{t("filePreview.outputsUnavailable")}</p>
      ) : !hasItems ? (
        <p className="px-2 py-2 text-xs text-muted">{t("filePreview.outputsEmpty")}</p>
      ) : null}
    </div>
  );
}

function ArtifactItem({ title, filename, primary, onClick }: { title: string; filename?: string; primary: boolean; onClick: () => void }) {
  const extension = filename?.match(/\.([a-z\d]{1,8})$/iu)?.[1].toUpperCase();
  const icon: ReactNode = extension
    ? <span aria-hidden="true" className="text-[10px] font-semibold text-muted">{extension}</span>
    : <DocumentIcon />;
  return (
    <li>
      <button
        type="button"
        title={filename ?? title}
        onClick={onClick}
        className={`flex w-full min-w-0 items-center gap-2.5 rounded-lg border px-2 py-2 text-left text-sm hover:border-border hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30 ${primary ? "border-border bg-surface-subtle" : "border-transparent"}`}
      >
        <span className={`inline-grid size-8 shrink-0 place-items-center rounded-md text-muted ${primary ? "bg-surface" : "bg-surface-subtle"}`}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{title}</span>
          {primary && filename && filename !== title && <span className="block truncate text-xs text-muted">{filename}</span>}
        </span>
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 4 4 4-4 4" />
        </svg>
      </button>
    </li>
  );
}

function DocumentIcon({ stacked = false }: { stacked?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      {stacked && <path d="M8 2.5h6l3 3v9" />}
      <path d="M4 5h6l3 3v9H4z M10 5v3h3 M6.5 11h4m-4 2.8h4" />
    </svg>
  );
}
