"use client";

import { useState } from "react";
import { ArrowRight, Check, ChevronDown, Clapperboard, FileText, Image as ImageIcon, RotateCcw, Sparkles } from "lucide-react";
import { channelLabel, channelOptions, languageLabel, localizedCopy } from "./data";
import { makeDraft, styles, variantLabel, variants } from "./draft";
import { imageOutput } from "./imageOutput";
import { PreviewImage, SampleVideo } from "./MediaPreview";
import type { Draft, Kind, Language, Workspace } from "./types";
import css from "./studio.module.css";

const languages: Language[] = ["ja", "vi", "th", "en"];

// Adapted from the workbench's three editable five-second shots.
function Storyboard({ w, reset }: { w: Workspace; reset: () => void }) {
  const { t, draft: d } = w;
  const [openShot, setOpenShot] = useState<number | null>(null);
  function editShot(index: number, key: "title" | "caption" | "prompt", value: string) {
    const shots = d.shots.map((shot, i) => index === i ? { ...shot, [key]: value } : shot);
    w.setDraft({ ...d, shots });
  }

  return <section className={css.stack}>
    <div className={css.line}>
      <strong>{t("视频分镜", "Storyboard")} <small>{t("3 个镜头 · 15 秒", "3 shots · 15 s")}</small></strong>
      <button className={css.link} type="button" onClick={reset}>
        <RotateCcw size={13} />{t("重置分镜", "Reset shots")}
      </button>
    </div>
    <div className={css.shots}>
      {d.shots.map((shot, index) => {
        const open = openShot === index;
        return <div key={index}>
          <button type="button" className={css.shot} aria-expanded={open} onClick={() => setOpenShot(open ? null : index)}>
            <span>{String(index * 5).padStart(2, "0")}–{String((index + 1) * 5).padStart(2, "0")}s</span>
            <strong>{shot.title.trim() || t("未命名镜头", "Untitled")}</strong>
            <span lang={d.language} title={shot.caption}>{shot.caption}</span>
            <ChevronDown size={15} />
          </button>
          {open && <div className={css.editor}>
            <label>{t("镜头名称", "Shot name")}
              <input value={shot.title} maxLength={50} onChange={e => editShot(index, "title", e.target.value)} />
            </label>
            <label>{languageLabel(d.language, t)}{t("字幕", " caption")}
              <input lang={d.language} value={shot.caption} maxLength={200} onChange={e => editShot(index, "caption", e.target.value)} />
            </label>
            <label>{t("画面提示词", "Shot prompt")}
              <textarea value={shot.prompt} rows={3} maxLength={1500} onChange={e => editShot(index, "prompt", e.target.value)} />
            </label>
          </div>}
        </div>;
      })}
    </div>
  </section>;
}

export function Studio({ w }: { w: Workspace }) {
  const { t, draft: d } = w;
  const product = w.products.find(item => item.id === d.productId) ?? w.products[0];
  const source = w.assets.find(asset => asset.id === d.referenceId && asset.productId === product.id);
  const pictures = w.assets.filter(asset => asset.productId === product.id && (asset.kind === "product" || asset.kind === "scene"));
  const original = pictures.find(asset => asset.kind === "product" && asset.url === product.productUrl && asset.id === "product-" + product.id);
  const references = pictures.filter(asset => asset !== original);
  if (source && !pictures.includes(source)) references.unshift(source);
  const suggestion = makeDraft(product, { ...d, prompt: undefined, shots: undefined }, t);
  const options = [
    { kind: "image", name: t("图片生成", "Image"), icon: ImageIcon },
    { kind: "video", name: t("视频生成", "Video"), icon: Clapperboard },
    { kind: "copy", name: t("文案生成", "Copy"), icon: FileText },
  ] as const;
  const action = { image: t("生成图片", "Generate image"), video: t("生成视频", "Generate video"), copy: t("生成文案", "Generate copy") }[d.kind];
  const variant = variantLabel(d, t);
  const invalidShot = d.shots.findIndex(shot => !shot.title.trim() || !shot.prompt.trim());
  const warning = !d.prompt.trim() ? t("请填写创作提示词", "Enter a prompt")
    : invalidShot !== -1 ? t(`请补全第 ${invalidShot + 1} 个镜头的名称和提示词`, `Complete the name and prompt for shot ${invalidShot + 1}`) : "";
  const origin = d.redoId ? t("任务重做", "Revision") : d.alertId ? t("预警优化", "Alert follow-up")
    : d.strategyId ? t("上品策略", "Listing strategy") : "";
  const image = imageOutput(product, d.variant, d.language);

  // Regenerate template fields without overwriting a manually edited prompt or shot.
  function configure(changes: Partial<Draft>) {
    const next = makeDraft(product, { ...d, ...changes, prompt: undefined, shots: undefined }, t);
    if (d.prompt !== suggestion.prompt && (d.kind === next.kind || d.strategyId || d.alertId)) next.prompt = d.prompt;
    if (d.kind === "video" && next.kind === "video") {
      next.shots = next.shots.map((shot, i) => {
        const current = d.shots[i];
        const before = suggestion.shots[i];
        const keep = (key: "prompt" | "title" | "caption") =>
          current[key] === before[key] ? shot[key] : current[key];
        return { ...shot, title: keep("title"), caption: keep("caption"), prompt: keep("prompt") };
      });
    }
    w.setDraft(next);
  }
  function switchKind(kind: Kind) {
    if (kind !== d.kind) configure({ kind, variant: undefined });
  }
  function changeProduct(id: string) {
    const selected = w.products.find(item => item.id === id);
    if (!selected || d.redoId) return;
    w.setDraft(makeDraft(selected, { kind: d.kind, variant: d.variant, language: d.language, channel: d.channel, style: d.style }, t));
  }
  function animate() {
    const reference = source && pictures.includes(source) ? source
      : pictures.find(asset => asset.url === image) ?? pictures.find(asset => asset.url === product.imageUrl);
    configure({ kind: "video", variant: "animate", referenceId: reference?.id });
  }

  return <div className={css.studio}>
    <form className={css.panel} onSubmit={event => {
      event.preventDefault();
      if (!warning) w.submit(d);
    }}>
      <div className={css.mode} role="group" aria-label={t("创作类型", "Content type")}>
        {options.map(({ kind, name, icon: Icon }) =>
          <button type="button" key={kind} aria-pressed={kind === d.kind} disabled={d.alertId === "compliance" && kind !== "copy"} onClick={() => switchKind(kind)}>
            <Icon size={16} />{name}
          </button>)}
      </div>
      {origin && <p className={css.origin}>{origin} · {product.name}</p>}
      <div className={css.fields}>
        <label>{t("关联商品", "Product")}
          <select value={d.productId} disabled={Boolean(d.redoId)} onChange={e => changeProduct(e.target.value)}>
            {w.products.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>{t("投放平台", "Platform")}
          <select value={d.channel} onChange={e => configure({ channel: e.target.value })}>
            {channelOptions(d.channel).map(channel => <option key={channel} value={channel}>{channelLabel(channel, t)}</option>)}
          </select>
        </label>
        <label>{t("目标语言", "Language")}
          <select value={d.language} onChange={e => configure({ language: e.target.value as Language })}>
            {languages.map(language => <option key={language} value={language}>{languageLabel(language, t)}</option>)}
          </select>
        </label>
      </div>
      <div className={css.stack}>
        <strong>{t("内容形式", "Format")}</strong>
        <div className={css.choices}>
          {variants[d.kind].map(value => <button type="button" key={value} aria-pressed={value === d.variant}
            onClick={() => configure({ variant: value })}>{variantLabel({ kind: d.kind, variant: value }, t)}</button>)}
        </div>
      </div>
      {d.kind !== "copy" && d.variant !== "white" && <div className={css.stack}>
        <strong>{t("风格参考", "Visual style")}</strong>
        <div className={css.choices}>
          {styles(t).map(style => <button key={style.key} type="button" title={style.direction} aria-pressed={style.key === d.style}
            onClick={() => configure({ style: style.key })}>
            <span className={css.swatch} data-style={style.key} />{style.name}
          </button>)}
        </div>
      </div>}
      <div className={css.stack}>
        <div className={css.line}>
          <label htmlFor="marketing-brief">{t("创作提示词", "Creative prompt")}</label>
          <button type="button" className={css.link} onClick={() => w.setDraft({ ...d, prompt: suggestion.prompt })}>
            <RotateCcw size={13} />{t("填入示例", "Fill example")}
          </button>
        </div>
        <textarea id="marketing-brief" rows={3} maxLength={1500} value={d.prompt}
          placeholder={t("描述想要的内容和重点展示的卖点", "Describe your content and the benefits to highlight")}
          onChange={e => w.setDraft({ ...d, prompt: e.target.value })} />
      </div>
      {d.kind === "video" && <Storyboard key={product.id} w={w} reset={() => w.setDraft({ ...d, shots: suggestion.shots })} />}
      <div className={css.footer}>
        {warning ? <span role="status">{warning}</span> : <small>{t("提交后前往生成任务查看进度", "Track progress in Tasks after submitting")}</small>}
        <button className={css.submit} disabled={Boolean(warning)} type="submit"><Sparkles size={16} />{action}</button>
      </div>
    </form>
    <section className={css.panel}>
      <div className={css.line}>
        <h3>{t("创作预览", "Preview")}</h3>
        <small>{variant} · {t("示例", "Sample")}</small>
      </div>
      <div className={css.preview} data-variant={d.variant} data-kind={d.kind}>
        {d.kind === "video" ?
          <SampleVideo key={product.videoUrl + d.language} draft={d} url={product.videoUrl} poster={product.imageUrl}
            label={t("商品示例视频", "Sample product video")} fallback={t("视频暂不可预览", "Video unavailable")} /> :
          <a href={image} target="_blank" rel="noreferrer" aria-label={t("打开示例原图", "Open full sample image")}>
            <PreviewImage key={image} url={image} label={product.name} t={t} />
          </a>}
      </div>
      {d.kind === "copy" && <p className={css.copy} lang={d.language}>{localizedCopy(product.id, d.language, d.variant)}</p>}
      <div className={css.caption}>
        <strong>{product.name}</strong>
        <span>{product.sellingPoint}</span>
      </div>
      <div className={css.stack}>
        <div className={css.line}>
          <strong>{t("参考素材", "Reference")}</strong>
          {source && <button className={css.link} type="button" onClick={() => w.viewAsset(source.id)}>{t("查看原素材", "View source")}<ArrowRight size={14} /></button>}
        </div>
        <div className={css.refs}>
          <button type="button" aria-pressed={!source || source === original} onClick={() => w.setDraft({ ...d, referenceId: original?.id })}>
            <img src={product.productUrl} alt="" />
            {t("商品原图", "Original")}
          </button>
          {references.map(asset =>
            <button type="button" key={asset.id} title={asset.title} aria-label={asset.title} aria-pressed={source === asset}
              onClick={() => w.setDraft({ ...d, referenceId: asset.id })}>
              <img src={asset.poster || asset.url || product.imageUrl} alt="" />
              <span>{asset.draft ? variantLabel(asset.draft, t) + (asset.draft.variant === "poster" ? " · " + languageLabel(asset.language, t) : "") : asset.title}</span>
              {source === asset && <Check size={14} />}
            </button>)}
        </div>
      </div>
      {d.kind === "image" && <button type="button" className={css.secondary} onClick={animate}>
        <Clapperboard size={15} />{t("用作视频参考", "Use as video reference")}<ArrowRight size={14} />
      </button>}
    </section>
  </div>;
}
