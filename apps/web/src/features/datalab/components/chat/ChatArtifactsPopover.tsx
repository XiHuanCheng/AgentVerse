"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ContentsIcon, Popover } from "../../../../workbench/chat/ChatHeader";
import { useT } from "../../../../i18n/locale-context";
import { configApi } from "../../../../lib/config-api";
import type { MockOperationsReportDto } from "../../../../lib/config-api/mock-operations";
import type { ShopReviewReport } from "../../../../lib/config-api/shop-review";
import type { DataArtifact } from "../../../../workbench/workspace-state";
import { artifactFilename } from "../../artifact-presentation";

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
  const label = t("filePreview.primaryArtifacts");
  return (
    <Popover label={label} icon={<ContentsIcon/>}>
      {close => <ArtifactPanel {...props} label={label} close={close}/>}
    </Popover>
  );
}

function ArtifactPanel(props: ArtifactsProps & { label: string; close: () => void }) {
  const [savedReport, setSavedReport] = useState<ShopReviewReport | null>();
  const [unavailable, setUnavailable] = useState(false);
  const { threadId, lookupManualReport, reviewReport } = props;
  const needsReport = lookupManualReport && reviewReport === undefined && savedReport === undefined;

  useEffect(() => {
    if (!needsReport) return;
    const controller = new AbortController();
    void configApi.getShopReview(threadId, controller.signal).then(({ state }) => {
      if (!controller.signal.aborted) setSavedReport(state?.report ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setUnavailable(true);
    });
    return () => controller.abort();
  }, [needsReport, threadId]);

  return (
    <section aria-label={props.label}>
      <h4>{props.label}</h4>
      <ArtifactList
        {...props}
        reviewReport={reviewReport === undefined ? savedReport : reviewReport}
        loading={needsReport && !unavailable}
        unavailable={needsReport && unavailable}
        onSelect={(show) => { props.close(); show(); }}
      />
    </section>
  );
}

function ArtifactList({
  artifacts, mockReport, reviewReport, loading, unavailable, onViewArtifact, onViewMockReport, onViewShopReviewReport, onSelect,
}: ArtifactsProps & { loading: boolean; unavailable: boolean; onSelect: (show: () => void) => void }) {
  const t = useT();
  const hasReport = Boolean(reviewReport || mockReport);
  const hasItems = artifacts.length > 0 || hasReport;
  return (
    <div>
      {hasItems && <ul className="space-y-1">
        {reviewReport && <ArtifactItem primary title={reviewReport.title} filename={reviewReport.filename} onClick={() => onSelect(() => onViewShopReviewReport(reviewReport))} />}
        {mockReport && <ArtifactItem primary={!reviewReport} title={mockReport.title} filename={mockReport.filename} onClick={() => onSelect(() => onViewMockReport(mockReport))} />}
        {artifacts.map((artifact, index) => {
          const path = artifact.detail?.type === "file" ? artifact.detail.path : artifact.sourcePath;
          const filename = path ? artifactFilename(path, artifact.title) : undefined;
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
