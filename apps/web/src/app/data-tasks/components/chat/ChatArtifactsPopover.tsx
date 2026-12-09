"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useT } from "../../../../i18n/locale-context";
import { configApi } from "../../../../lib/config-api";
import type { MockOperationsReportDto } from "../../../../lib/config-api/mock-operations";
import type { ShopReviewReport } from "../../../../lib/config-api/shop-review";
import type { DataArtifact } from "../../data-task-state";

export const chatHeaderIconButtonClass = "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 aria-expanded:bg-surface-subtle aria-expanded:text-foreground";

type ArtifactsProps = {
  threadId: string;
  artifacts: readonly DataArtifact[];
  mockReport?: MockOperationsReportDto;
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
  const label = t("filePreview.outputs");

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
        onClick={() => setOpen((value) => !value)}
        className={chatHeaderIconButtonClass}
      >
        <DocumentIcon stacked />
      </button>
      {open && (
        <section id={contentId} aria-label={label} className="absolute right-0 top-full z-40 mt-1 w-[min(18rem,calc(100vw-2rem))] rounded-lg border border-border bg-surface shadow-lg">
          <h3 className="border-b border-border px-3 py-2 text-xs font-medium text-muted">{label}</h3>
          <ArtifactList {...props} onSelect={(show) => {
            setOpen(false);
            trigger.current?.focus();
            show();
          }} />
        </section>
      )}
    </div>
  );
}

function ArtifactList({
  threadId, artifacts, mockReport, onViewArtifact, onViewMockReport, onViewShopReviewReport, onSelect,
}: ArtifactsProps & { onSelect: (show: () => void) => void }) {
  const t = useT();
  const [shopReport, setShopReport] = useState<ShopReviewReport | null>();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void configApi.getShopReview(threadId, controller.signal).then(({ state }) => {
      if (!controller.signal.aborted) setShopReport(state?.report ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setShopReport(null);
        setUnavailable(true);
      }
    });
    return () => controller.abort();
  }, [threadId]);

  const hasItems = artifacts.length > 0 || Boolean(mockReport || shopReport);
  return (
    <div className="max-h-72 overflow-y-auto overscroll-contain p-1">
      {hasItems && <ul>
        {artifacts.map((artifact) => {
          const filename = artifact.detail?.type === "file" ? artifact.detail.path : artifact.sourcePath;
          return <ArtifactItem key={`artifact:${artifact.id}`} title={artifact.title} filename={filename} onClick={() => onSelect(() => onViewArtifact(artifact))} />;
        })}
        {mockReport && <ArtifactItem title={mockReport.title} filename={mockReport.filename} onClick={() => onSelect(() => onViewMockReport(mockReport))} />}
        {shopReport && <ArtifactItem title={shopReport.title} filename={shopReport.filename} onClick={() => onSelect(() => onViewShopReviewReport(shopReport))} />}
      </ul>}
      {shopReport === undefined ? (
        <p role="status" className="px-2 py-2 text-xs text-muted">{t("common.loading")}</p>
      ) : unavailable ? (
        <p role="status" className="px-2 py-2 text-xs text-muted">{t("filePreview.outputsUnavailable")}</p>
      ) : !hasItems ? (
        <p className="px-2 py-2 text-xs text-muted">{t("filePreview.outputsEmpty")}</p>
      ) : null}
    </div>
  );
}

function ArtifactItem({ title, filename, onClick }: { title: string; filename?: string; onClick: () => void }) {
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
        className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30"
      >
        <span className="inline-grid w-8 shrink-0 place-items-center text-muted">{icon}</span>
        <span className="truncate">{title}</span>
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
