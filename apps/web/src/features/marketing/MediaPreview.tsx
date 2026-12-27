import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, Film, Image as ImageIcon, ImageOff, Search, X } from "lucide-react";
import type { Asset, Draft, Translate, Workspace } from "./types";
import css from "./media.module.css";

export function SearchBox({ value, change, label }: {
  value: string; change(value: string): void; label: string;
}) {
  return <label className={css.search}>
    <Search size={15} aria-hidden />
    <input type="search" value={value} onChange={e => change(e.target.value)}
      aria-label={label} placeholder={label} />
  </label>;
}

export function Empty({ title, reset, t }: { title: string; reset(): void; t: Translate }) {
  return <div className={css.empty}>
    <Search size={26} aria-hidden />
    <p role="status">{title}</p>
    <button type="button" className={css.btn} onClick={reset}>{t("清空筛选", "Clear filters")}</button>
  </div>;
}

export function Drawer({ title, close, children, actions, t }: {
  title: string; close(): void; children: ReactNode; actions: ReactNode; t: Translate;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={css.drawer} aria-label={title}
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className={css.panel}>
      <header>
        <h2>{title}</h2>
        <button type="button" aria-label={t("关闭", "Close")} className={css.dismiss} onClick={close}>
          <X size={18} aria-hidden />
        </button>
      </header>
      <div className={css.body}>{children}</div>
      {actions && <footer>{actions}</footer>}
    </div>
  </dialog>;
}

// Adapted from JimengResultPreview. Keep failures local to each medium and keep the download available.
export function PreviewImage({ url, label, t }: { url: string; label: string; t: Translate }) {
  const [failed, setFailed] = useState(false);
  return failed || !url
    ? <span className={css.fallback} role="status"><ImageOff size={18} aria-hidden />{t("图片暂不可预览", "Image unavailable")}</span>
    : <img src={url} alt={label} loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

// Captions follow the edited shot timings. The downloadable MP4 remains a reusable sample.
export function SampleVideo({ url, poster, label, draft, fallback, autoPlay, muted = autoPlay }: {
  url: string; poster: string; label: string; draft?: Draft; fallback: string; autoPlay?: boolean; muted?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const captions = useRef<TextTrack | null>(null);
  useEffect(() => {
    if (!video.current || !draft || typeof VTTCue === "undefined") return;
    const track = captions.current ??= video.current.addTextTrack("captions", label, draft.language);
    track.mode = "showing";
    let start = 0;
    const cues = draft.shots.map(shot => {
      const cue = new VTTCue(start, start + shot.seconds, shot.caption.replaceAll("<", "&lt;"));
      start += shot.seconds;
      track.addCue(cue);
      return cue;
    });
    return () => cues.forEach(cue => track.removeCue(cue));
  }, [draft, label]);
  return failed || !url
    ? <span className={css.fallback} role="status">{fallback}</span>
    : <video ref={video} src={url} aria-label={label} controls playsInline autoPlay={autoPlay} muted={muted} preload="metadata"
        poster={poster} onError={() => setFailed(true)} />;
}

export function Preview({ asset, t, autoPlay }: { asset: Asset; t: Translate; autoPlay?: boolean }) {
  if (asset.kind === "copy") return <blockquote className={css.quote} lang={asset.language}>{asset.copy}</blockquote>;
  return <div className={css.preview}>
    {asset.kind === "clip" || asset.kind === "video"
      ? <SampleVideo key={asset.url} autoPlay={autoPlay} url={asset.url} poster={asset.poster} label={asset.title}
          muted={autoPlay && asset.renderedSeconds == null} draft={asset.renderedSeconds == null ? asset.draft : undefined}
          fallback={t("无法预览视频，可下载后观看。", "Video unavailable. Download to watch.")} />
      : <a href={asset.url} target="_blank" rel="noreferrer" aria-label={t("打开原图", "Open full image")}>
          <PreviewImage key={asset.url} url={asset.url} label={asset.title} t={t} />
        </a>}
  </div>;
}

export function DownloadAsset({ asset, t }: { asset: Asset; t: Translate }) {
  const copy = asset.kind === "copy";
  const href = copy ? "data:text/plain;charset=utf-8," + encodeURIComponent(asset.copy) : asset.url;
  return <a className={css.btn} href={href} download={copy ? asset.title + ".txt" : true}>
    <Download size={14} aria-hidden />{t("下载", "Download")}
  </a>;
}

export function UseCopy({ asset, w }: { asset: Asset; w: Workspace }) {
  if (asset.kind !== "copy") return null;
  const create = (kind: "image" | "video") => w.create({
    kind, productId: asset.productId, channel: asset.channel, language: asset.language,
    strategyId: asset.draft?.strategyId, spec: asset.draft?.spec, sellingPoint: asset.draft?.sellingPoint,
    style: asset.draft?.style, copyText: asset.copy,
  });
  return <>
    <button type="button" className={css.btn} onClick={() => create("image")}>
      <ImageIcon size={14} aria-hidden />{w.t("用文案做图", "Create image")}
    </button>
    <button type="button" className={css.btn} onClick={() => create("video")}>
      <Film size={14} aria-hidden />{w.t("用文案做视频", "Create video")}
    </button>
  </>;
}

export function AnimateImage({ asset, w }: { asset: Asset; w: Workspace }) {
  if (asset.kind !== "product" && asset.kind !== "scene") return null;
  return <button type="button" className={css.btn} onClick={() => w.create({
    productId: asset.productId, channel: asset.channel, language: asset.language,
    kind: "video", variant: "animate", referenceId: asset.id, strategyId: asset.draft?.strategyId, spec: asset.draft?.spec, style: asset.draft?.style,
    copyText: asset.draft?.copyText, sellingPoint: asset.draft?.sellingPoint,
  })}><Film size={14} aria-hidden />{w.t("图生视频", "Image to video")}</button>;
}
