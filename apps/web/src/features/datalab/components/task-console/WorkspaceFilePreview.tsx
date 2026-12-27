"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { EvidenceRef } from "@datafoundry/contracts";
import { useT } from "../../../../i18n/locale-context";
import { configApi, type FileAssetRefDto, type JobDto } from "../../../../lib/config-api";
import { triggerBlobDownload } from "../../artifact-actions";
import { artifactExportClient } from "../../artifact-export-client";
import { isReportArtifact } from "../../artifact-presentation";
import { FILE_PREVIEW_MAX_BYTES, hasCapability, type DataArtifact } from "../../../../workbench/workspace-state";
import { artifactDetailFromPreview } from "../../live-run-state";
import { btnSecondaryClass } from "../../ui-tokens";
import { ExpandedArtifactView } from "./ExpandedArtifactView";
import { FileDetailView } from "./TaskConsole";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";
import { IconDots, IconDownload } from "./console-icons";

export type WorkspacePreviewTab =
  | { id: string; kind: "artifact"; artifact: DataArtifact; sessionId: string; runId?: string }
  | { id: string; kind: "workspace"; file: FileAssetRefDto }
  | { id: string; kind: "html"; title: string; filename: string; html: string }
  | { id: string; kind: "text"; title: string; filename: string; content: string };

type WorkspaceFilePreviewProps = {
  tabs: WorkspacePreviewTab[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCollapse: () => void;
  onOpenFiles?: () => void;
  onReferenceEvidence?: (ref: EvidenceRef) => void;
  onArtifactExportJob?: (job: JobDto) => void;
  onMentionArtifact?: (artifact: DataArtifact) => void;
  onPromoteArtifact?: (artifact: DataArtifact) => Promise<void>;
  promotedArtifactIds?: ReadonlySet<string>;
  drawer?: boolean;
};

const iconButtonClass =
  "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30";
const htmlFilename = /\.html?$/iu;
const markdownFilename = /\.(?:md|markdown|mdx)$/iu;
const textFilename = /\.(?:txt|log|csv|tsv|json|jsonl|geojson|ya?ml|xml|css|js|sql)$/iu;

type TextPreview = {
  source?: string;
  download?: { blob: Blob; filename: string };
  failed?: boolean;
  tooLarge?: boolean;
};

function tabTitle(tab: WorkspacePreviewTab): string {
  switch (tab.kind) {
    case "artifact": return tab.artifact.title;
    case "workspace": return tab.file.filename;
    default: return tab.title;
  }
}

function tabFilename(tab: WorkspacePreviewTab): string {
  if (tab.kind === "workspace") return tab.file.filename;
  if (tab.kind === "artifact") {
    return tab.artifact.detail?.type === "file"
      ? tab.artifact.detail.path
      : tab.artifact.sourcePath ?? tab.artifact.title;
  }
  return tab.filename;
}

export function WorkspaceFilePreview({
  tabs,
  activeId,
  onActivate,
  onCloseTab,
  onCollapse,
  onOpenFiles,
  onReferenceEvidence,
  onArtifactExportJob,
  onMentionArtifact,
  onPromoteArtifact,
  promotedArtifactIds,
  drawer = false,
}: WorkspaceFilePreviewProps) {
  const t = useT();
  const label = t("filePreview.title");
  const tabRoot = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const viewId = useId();
  const selected = tabs.find((tab) => tab.id === activeId) ?? tabs.at(-1);
  const selectedId = selected?.id;
  const tabControlId = (id: string) => `${viewId}-tab-${encodeURIComponent(id)}`;
  const tabPanelId = (id: string) => `${viewId}-file-${encodeURIComponent(id)}`;

  useEffect(() => {
    const element = dialogRef.current;
    if (drawer && element && !element.open) element.showModal();
  }, [drawer]);

  useEffect(() => {
    if (!selectedId) return;
    const button = document.getElementById(`${viewId}-tab-${encodeURIComponent(selectedId)}`);
    if (button && tabRoot.current) {
      const strip = tabRoot.current;
      const tabBounds = button.getBoundingClientRect();
      const visibleBounds = strip.getBoundingClientRect();
      if (tabBounds.right > visibleBounds.right) strip.scrollLeft += tabBounds.right - visibleBounds.right;
      if (tabBounds.left < visibleBounds.left) strip.scrollLeft -= visibleBounds.left - tabBounds.left;
    }
  }, [selectedId, viewId]);

  const navigateTabs = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let target: number;
    switch (event.key) {
      case "ArrowLeft": target = (index + tabs.length - 1) % tabs.length; break;
      case "ArrowRight": target = (index + 1) % tabs.length; break;
      case "Home": target = 0; break;
      case "End": target = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    onActivate(tabs[target].id);
    document.getElementById(tabControlId(tabs[target].id))?.focus();
  };

  const panel = (
    <section
      id="workspace-file-preview"
      aria-label={label}
      className="flex h-full min-h-0 min-w-0 w-full flex-col overflow-hidden border-l border-border bg-surface"
      data-testid="workspace-file-preview"
    >
      <header className="flex min-h-12 shrink-0 items-center gap-2 border-b border-border bg-surface-subtle px-2">
        {selected ? <div
          ref={tabRoot}
          role="tablist"
          aria-label={label}
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain py-1 [scrollbar-width:thin]"
        >
          {tabs.map((tab, index) => {
            const title = tabTitle(tab);
            const active = tab.id === selectedId;
            const filename = tabFilename(tab);
            const report = tab.kind === "artifact" && isReportArtifact(tab.artifact);
            const badge = report || htmlFilename.test(filename) ? "HTML" : markdownFilename.test(filename) ? "MD" : null;
            const displayTitle = report && markdownFilename.test(title) && tabs.length === 1 ? t("filePreview.report") : title;
            const closeLabel = t("filePreview.closeTab", { title });
            return (
              <div
                key={tab.id}
                className={`flex max-w-[min(240px,85%)] shrink-0 items-center gap-0.5 rounded-md border pr-1 ${active
                  ? "border-border bg-surface text-foreground shadow-[var(--shadow-card)]"
                  : "border-transparent text-muted hover:bg-surface"}`}
              >
                <button
                  type="button"
                  role="tab"
                  id={tabControlId(tab.id)}
                  aria-controls={tabPanelId(tab.id)}
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onKeyDown={(event) => navigateTabs(event, index)}
                  onClick={() => onActivate(tab.id)}
                  title={title}
                  className="flex h-8 min-w-0 items-center gap-1.5 rounded-md px-2 text-left text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30"
                >
                  {badge ? (
                    <span aria-hidden="true" className="shrink-0 font-mono text-[9px] tracking-tight text-muted">{badge}</span>
                  ) : <FileGlyph />}
                  <span className="truncate">{displayTitle}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCloseTab(tab.id)}
                  className={`${iconButtonClass} h-6 w-6 text-base`}
                  title={closeLabel}
                  aria-label={closeLabel}
                >
                  <CloseGlyph />
                </button>
              </div>
            );
          })}
        </div> : <h2 className="min-w-0 flex-1 truncate px-2 text-xs font-semibold text-foreground">{label}</h2>}
        {selected && onOpenFiles ? (
          <button type="button" className={iconButtonClass} onClick={onOpenFiles} title={t("filePreview.openFile")} aria-label={t("filePreview.openFile")}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M8 3v10M3 8h10" />
            </svg>
          </button>
        ) : null}
        {selected?.kind === "artifact" ? (
          <FileActions
            key={selected.id}
            artifact={selected.artifact}
            onMention={onMentionArtifact}
            onPromote={onPromoteArtifact}
            promoted={promotedArtifactIds?.has(selected.artifact.id) ?? false}
          />
        ) : null}
        <button type="button" className={iconButtonClass} onClick={onCollapse} title={t("filePreview.collapsePanel")} aria-label={t("filePreview.collapsePanel")}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="1.75" y="3" width="12.5" height="10" rx="1.75" />
            <path d="M9.75 3v10" />
          </svg>
        </button>
      </header>
      {!selected ? (
        <div className="grid min-h-0 flex-1 place-content-center justify-items-center gap-3 px-4 text-center">
          <p className="text-sm text-muted">{t("filePreview.empty")}</p>
          {onOpenFiles ? (
            <button type="button" className={btnSecondaryClass} onClick={onOpenFiles}>
              {t("filePreview.openFile")}
            </button>
          ) : null}
        </div>
      ) : null}
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={tabPanelId(tab.id)}
          aria-labelledby={tabControlId(tab.id)}
          className={`min-h-0 min-w-0 flex-1 ${tab.id === selectedId ? "flex flex-col" : "hidden"}`}
        >
          <FilePage tab={tab} onReferenceEvidence={onReferenceEvidence} onArtifactExportJob={onArtifactExportJob} />
        </div>
      ))}
    </section>
  );

  if (!drawer) return panel;
  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-2xl border-none bg-surface p-0 backdrop:bg-black/40"
      onCancel={(event) => { event.preventDefault(); onCollapse(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onCollapse(); }}
    >
      {panel}
    </dialog>
  );
}

function CloseGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <path d="m3 3 6 6m0-6-6 6" />
    </svg>
  );
}

function FileGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-muted" aria-hidden="true">
      <path d="M9 2.25H4.5a1 1 0 0 0-1 1v9.5a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-7L9 2.25ZM9 2.5v3.25h3.25" />
    </svg>
  );
}

function FileActions({
  artifact,
  onMention,
  onPromote,
  promoted,
}: {
  artifact: DataArtifact;
  onMention?: (artifact: DataArtifact) => void;
  onPromote?: (artifact: DataArtifact) => Promise<void>;
  promoted: boolean;
}) {
  const t = useT();
  const [promoting, setPromoting] = useState(false);
  const [failed, setFailed] = useState(false);
  const actions: ActionMenuItem[] = [];
  if (onMention && artifact.detail?.type === "file" && artifact.detail.path) {
    actions.push({ key: "mention", label: t("console.mention"), onSelect: () => onMention(artifact) });
  }
  if (onPromote && artifact.fileId && hasCapability("artifact.promote")) {
    actions.push({
      key: "promote",
      label: t(promoted ? "console.addedToProject" : promoting ? "console.adding" : "console.addToProject"),
      disabled: promoted || promoting,
      onSelect: () => {
        setPromoting(true);
        setFailed(false);
        void onPromote(artifact)
          .catch(() => setFailed(true))
          .finally(() => setPromoting(false));
      },
    });
  }
  return (
    <>
      {failed ? <span role="alert" className="max-w-24 truncate text-xs text-step-error" title={t("console.failedToAddToProject")}>{t("console.failedToAddToProject")}</span> : null}
      <ActionMenu
        items={actions}
        align="right"
        triggerClass={iconButtonClass}
        triggerIcon={<IconDots />}
        ariaLabel={t("common.actions")}
        showChevron={false}
      />
    </>
  );
}

function FilePage({
  tab,
  onReferenceEvidence,
  onArtifactExportJob,
}: {
  tab: WorkspacePreviewTab;
  onReferenceEvidence?: (ref: EvidenceRef) => void;
  onArtifactExportJob?: (job: JobDto) => void;
}) {
  if (tab.kind === "html") return <TextFilePage filename={tab.filename} title={tab.title} content={tab.html} html />;
  if (tab.kind === "text") return <TextFilePage filename={tab.filename} title={tab.title} content={tab.content} html={htmlFilename.test(tab.filename)} />;
  if (tab.kind === "workspace") return <WorkspaceAssetPage file={tab.file} />;
  const artifact = tab.artifact;
  if ([artifact.sourcePath, artifact.title, artifact.detail?.type === "file" ? artifact.detail.path : undefined].some((path) => path && htmlFilename.test(path))) {
    return <HtmlArtifactPage artifact={artifact} />;
  }
  return (
    <ExpandedArtifactView
      key={artifact.fileId ?? artifact.version}
      artifact={artifact}
      sessionId={tab.sessionId}
      runId={tab.runId}
      onReferenceEvidence={onReferenceEvidence ?? (() => undefined)}
      onArtifactExportJob={onArtifactExportJob}
    />
  );
}

function HtmlArtifactPage({ artifact }: { artifact: DataArtifact }) {
  const fileDetail = artifact.detail?.type === "file" ? artifact.detail : undefined;
  const inlineContent = fileDetail?.content;
  const size = fileDetail?.size;
  const canFetch = artifact.previewAvailable || artifact.fileId;
  const tooLarge = size !== undefined && size > FILE_PREVIEW_MAX_BYTES;
  const [preview, setPreview] = useState<TextPreview>();
  useEffect(() => {
    if (tooLarge || !canFetch || (!artifact.fileId && inlineContent !== undefined)) return;
    let disposed = false;
    const load = async (): Promise<TextPreview> => {
      if (artifact.fileId) {
        const download = await artifactExportClient.download(artifact.id);
        if (download.blob.size > FILE_PREVIEW_MAX_BYTES) return { tooLarge: true };
        return { source: await download.blob.text(), download };
      }
      const payload = await artifactExportClient.fetchPreview(artifact.id);
      const detail = artifactDetailFromPreview(artifact, payload);
      return detail?.type === "file" && detail.content !== undefined ? { source: detail.content } : { failed: true };
    };
    setPreview(undefined);
    void load().then((value) => {
      if (!disposed) setPreview(value);
    }).catch(() => { if (!disposed) setPreview({ failed: true }); });
    return () => { disposed = true; };
  }, [artifact.fileId, artifact.id, artifact.kind, artifact.title, artifact.type, artifact.versionCount, canFetch, inlineContent, tooLarge]);

  const oversized = tooLarge || preview?.tooLarge;
  const content = oversized ? undefined : preview?.source ?? inlineContent;
  return (
    <TextFilePage
      filename={(fileDetail?.path ?? artifact.sourcePath ?? artifact.title).split(/[\\/]/u).at(-1) ?? artifact.title}
      title={artifact.title}
      content={content}
      download={canFetch ? () => preview?.download ?? artifactExportClient.download(artifact.id) : undefined}
      failed={preview?.failed}
      loading={Boolean(canFetch) && !oversized && content === undefined && !preview}
      tooLarge={oversized}
      html
    />
  );
}

function WorkspaceAssetPage({ file }: { file: FileAssetRefDto }) {
  const mime = file.mimeType?.split(";")[0].trim().toLowerCase();
  const html = mime === "text/html" || mime === "application/xhtml+xml" || htmlFilename.test(file.filename);
  const markdown = mime === "text/markdown" || mime === "text/x-markdown" || markdownFilename.test(file.filename);
  const text = html || markdown || Boolean(mime?.startsWith("text/")) || textFilename.test(file.filename);
  const tooLarge = file.sizeBytes !== undefined && file.sizeBytes > FILE_PREVIEW_MAX_BYTES;
  const [preview, setPreview] = useState<TextPreview>();
  useEffect(() => {
    if (!text || tooLarge) return;
    let disposed = false;
    void configApi.downloadWorkspaceFile(file.id).then(async (download) => {
      if (download.blob.size > FILE_PREVIEW_MAX_BYTES) {
        if (!disposed) setPreview({ tooLarge: true });
        return;
      }
      const source = await download.blob.text();
      if (!disposed) setPreview({ source, download });
    }).catch(() => { if (!disposed) setPreview({ failed: true }); });
    return () => { disposed = true; };
  }, [file.id, text, tooLarge]);

  const filename = markdown && !markdownFilename.test(file.filename) ? `${file.filename}.md` : file.filename;
  return (
    <TextFilePage
      filename={filename}
      title={file.filename}
      content={preview?.source}
      download={() => preview?.download ?? configApi.downloadWorkspaceFile(file.id)}
      failed={preview?.failed}
      loading={text && !tooLarge && !preview}
      tooLarge={tooLarge || preview?.tooLarge}
      html={html}
    />
  );
}

const previewPolicy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'\">";

function TextFilePage({
  filename,
  title,
  content,
  download,
  loading,
  failed,
  tooLarge,
  html,
}: {
  filename: string;
  title: string;
  content?: string;
  download?: () => { blob: Blob; filename: string } | Promise<{ blob: Blob; filename: string }>;
  loading?: boolean;
  failed?: boolean;
  tooLarge?: boolean;
  html: boolean;
}) {
  const t = useT();
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const canDownload = Boolean(download) || content !== undefined;
  const handleDownload = async () => {
    setDownloadError(false);
    setDownloadBusy(true);
    try {
      const file = download
        ? await download()
        : { blob: new Blob([content ?? ""], { type: html ? "text/html;charset=utf-8" : "text/plain;charset=utf-8" }), filename };
      triggerBlobDownload(file.blob, file.filename);
    } catch {
      setDownloadError(true);
    } finally {
      setDownloadBusy(false);
    }
  };

  return (
    <>
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-border px-3">
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted" title={filename}>{filename}</span>
        {canDownload ? (
          <button type="button" onClick={() => void handleDownload()} disabled={downloadBusy} className={`inline-flex items-center gap-1.5 disabled:opacity-60 ${btnSecondaryClass}`}>
            <IconDownload className="h-3.5 w-3.5" />
            {html ? t("filePreview.downloadHtml") : t("common.download")}
          </button>
        ) : null}
      </div>
      {downloadError ? <p role="alert" className="shrink-0 px-3 py-2 text-xs text-step-error">{t("assets.downloadFailed")}</p> : null}
      {content !== undefined && html ? (
        <iframe
          sandbox=""
          referrerPolicy="no-referrer"
          title={title}
          srcDoc={`<!doctype html>${previewPolicy}${content.replace(/^\s*<!doctype[^>]*>/iu, "")}`}
          className="min-h-0 w-full flex-1 border-0 bg-white"
        />
      ) : content !== undefined ? (
        <div className="min-h-0 min-w-0 flex-1 overflow-auto px-5 py-4">
          <FileDetailView detail={{ type: "file", path: filename, content }} bare />
        </div>
      ) : (
        <p role={failed ? "alert" : "status"} className="px-4 py-5 text-sm text-muted">
          {tooLarge ? t("filePreview.tooLarge", { name: filename })
            : t(failed ? "filePreview.loadFailed" : loading ? "console.loadingPreview" : "filePreview.unsupported")}
        </p>
      )}
    </>
  );
}
