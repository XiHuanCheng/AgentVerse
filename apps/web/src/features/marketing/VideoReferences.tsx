"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Film, Play, Search, X } from "lucide-react";
import { channelAliases, channelLabel, channels } from "./data";
import { PreviewImage, SampleVideo } from "./MediaPreview";
import { referenceProfile } from "./storyboard";
import type { Asset, Workspace } from "./types";
import css from "./videoReferences.module.css";

type Props = { w: Workspace; select(asset?: Asset): void };

function Picker({ w, samples, current, select, close }: Props & {
  samples: Asset[]; current?: Asset; close(): void;
}) {
  const { t } = w;
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("");
  const [previewId, setPreviewId] = useState(current?.id ?? samples.find(a => a.productId === w.draft.productId)?.id);
  const keyword = query.trim().toLowerCase();
  const results = samples.filter(asset => {
    if (platform && platform !== asset.channel) return false;
    const name = w.products.find(p => p.id === asset.productId)?.name;
    return [asset.title, name, ...channelAliases(asset.channel)].join(" ").toLowerCase().includes(keyword);
  });
  const preview = results.find(a => a.id === previewId) ?? results[0];
  const profile = referenceProfile(preview?.draft?.variant ?? "showcase", t);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    search.current?.focus();
    node.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest" });
    return () => node.close();
  }, []);

  return <dialog ref={dialog} className={css.picker} aria-labelledby={title}
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className={css.layout}>
      <header>
        <div>
          <h2 id={title}>{t("查找爆款视频", "Find trending videos")}</h2>
          <p>{t("本地模拟案例，不联网检索。", "Simulated examples from the local library. No online search.")}</p>
        </div>
        <button type="button" className={css.close} aria-label={t("关闭", "Close")} onClick={close}>
          <X size={18} aria-hidden />
        </button>
      </header>

      <div className={css.content}>
        <div className={css.browser}>
          <div className={css.filters}>
            <label>
              <Search size={15} aria-hidden />
              <input ref={search} type="search" value={query} onChange={e => setQuery(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault(); }}
                aria-label={t("搜索视频或商品名称", "Search videos or products")}
                placeholder={t("搜索视频或商品名称", "Search videos or products")} />
            </label>
            <select aria-label={t("参考平台", "Reference platform")} value={platform} onChange={e => setPlatform(e.target.value)}>
              <option value="">{t("全部平台", "All platforms")}</option>
              {channels.map(id => <option key={id} value={id}>{channelLabel(id, t)}</option>)}
            </select>
          </div>
          <div className={css.list} role="group" aria-label={t("参考视频", "Reference videos")}>
            {results.map(asset => <button type="button" key={asset.id} aria-pressed={preview.id === asset.id}
              onClick={() => setPreviewId(asset.id)}>
              <span className={css.thumb}>
                <PreviewImage url={asset.poster} t={t} label="" />
                <Play size={14} aria-hidden fill="currentColor" />
              </span>
              <span className={css.text}>
                <strong>{asset.title}</strong>
                <small>{channelLabel(asset.channel, t)} · {referenceProfile(asset.draft?.variant ?? "showcase", t).name}</small>
              </span>
              {asset.id === preview.id && <Check size={16} aria-hidden />}
            </button>)}
            {!preview && <div className={css.empty}>
              <span role="status">{t("未找到匹配视频", "No matching videos")}</span>
              <button type="button" onClick={() => { setPlatform(""); setQuery(""); search.current?.focus(); }}>
                {t("清空筛选", "Clear filters")}
              </button>
            </div>}
          </div>
        </div>
        <div className={css.inspector}>
          {preview ? <>
            <div className={css.player}>
              <SampleVideo key={preview.id} label={preview.title} poster={preview.poster} url={preview.url}
                draft={preview.draft} autoPlay fallback={t("视频暂不可预览", "Video unavailable")} />
            </div>
            <div aria-live="polite">
              <strong>{profile.name}</strong>
              <p>{profile.rhythm}</p>
            </div>
          </> : <Film aria-hidden size={28} />}
        </div>
      </div>
      <footer>
        <p>{t("只参考分镜节奏，保留当前商品。", "Use the shot sequence and keep your product.")}</p>
        <button type="button" className={css.secondary} onClick={() => select()}>
          {t("仅用商品信息", "Product only")}
        </button>
        <button type="button" className={css.confirm} disabled={!preview} onClick={() => select(preview)}>
          {t("使用此参考", "Use reference")}
        </button>
      </footer>
    </div>
  </dialog>;
}

export function VideoReferences({ w, select }: Props) {
  const { t } = w;
  const [open, setOpen] = useState(false);
  const samples = w.assets.filter(asset => asset.kind === "video" && asset.id.startsWith("video-"));
  const current = samples.find(asset => asset.id === w.draft.videoReferenceId);
  function choose(asset?: Asset) {
    setOpen(false);
    select(asset);
  }

  return <section className={css.reference} aria-label={t("爆款视频参考", "Trending video reference")}>
    {current ? <>
      <button type="button" className={css.selected} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className={css.thumb}>
          <PreviewImage key={current.id} url={current.poster} t={t} label="" />
          <Play size={14} aria-hidden fill="currentColor" />
        </span>
        <span className={css.text}>
          <strong>{current.title}</strong>
          <small>{channelLabel(current.channel, t)} · {referenceProfile(current.draft?.variant ?? "showcase", t).rhythm}</small>
        </span>
      </button>
      <div className={css.actions}>
        <button type="button" className={css.find} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          {t("换一个", "Change")}
        </button>
        <button type="button" className={css.remove} onClick={() => choose()}>{t("取消参考", "Remove")}</button>
      </div>
    </> : <>
      <div className={css.text}>
        <strong>{t("视频参考", "Video reference")} <small>{t("可选", "Optional")}</small></strong>
        <small>{t("默认按商品信息生成分镜。", "By default, shots use your product details.")}</small>
      </div>
      <button type="button" className={css.find} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Search size={14} aria-hidden />{t("查找爆款视频", "Find trending videos")}
      </button>
    </>}
    {open && <Picker w={w} samples={samples} current={current} select={choose} close={() => setOpen(false)} />}
  </section>;
}
