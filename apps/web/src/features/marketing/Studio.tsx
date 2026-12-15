"use client";

import { CreativeChat } from "./CreativeChat";
import { VideoReferences } from "./VideoReferences";
import { VideoBoard } from "./VideoBoard";
import { ArrowRight, Check, Clapperboard, FileText, Image as ImageIcon, RotateCcw, Sparkles } from "lucide-react";
import { channelLabel, channelOptions, languageLabel } from "./data";
import { draftCopy, makeDraft, styles, variantLabel, variants } from "./draft";
import { imageOutput } from "./imageOutput";
import { PreviewImage } from "./MediaPreview";
import type { Draft, Kind, Language, Workspace } from "./types";
import css from "./studio.module.css";

const languages: Language[] = ["ja", "vi", "th", "en"];

export function Studio({ w, onPoster }: { w: Workspace; onPoster?(draft: Draft): void }) {
  const { t, draft: d } = w;
  const product = w.products.find(item => item.id === d.productId) ?? w.products[0];
  const source = w.assets.find(asset => asset.id === d.referenceId && asset.productId === product.id);
  const pictures = w.assets.filter(asset => asset.productId === product.id && (asset.kind === "product" || asset.kind === "scene"));
  const original = pictures.find(asset => asset.kind === "product" && asset.url === product.productUrl && asset.id === "product-" + product.id);
  const references = pictures.filter(asset => asset !== original);
  if (source && !pictures.includes(source)) references.unshift(source);
  const suggestion = makeDraft(product, { ...d, prompt: undefined, shots: undefined }, t);
  const options = [
    { kind: "copy", name: t("文案生成", "Copy"), icon: FileText },
    { kind: "image", name: t("图片生成", "Image"), icon: ImageIcon },
    { kind: "video", name: t("视频生成", "Video"), icon: Clapperboard },
  ] as const;
  const action = { image: t("生成图片", "Generate image"), video: t("生成视频", "Generate video"), copy: t("生成文案", "Generate copy") }[d.kind];
  const variant = variantLabel(d, t);
  const plan = w.strategies?.find(s => s.id === d.strategyId);
  const copy = draftCopy(d);
  const warning = !d.prompt.trim() ? t("请填写创作提示词", "Enter a prompt")
    : d.kind === "copy" && !copy.trim() ? t("请填写本地化文案", "Enter localized copy") : "";
  const origin = d.redoId ? t("任务重做", "Revision") : d.alertId ? t("预警优化", "Alert follow-up")
    : d.strategyId ? t("上品策略", "Listing strategy") : "";
  const image = imageOutput(product, d.variant, d.language);

  function configure(changes: Partial<Draft>) {
    const formatChanged = changes.variant && changes.variant !== d.variant;
    const resetText = (changes.language && changes.language !== d.language) || (d.kind === "copy" && formatChanged);
    const copyText = resetText ? undefined : d.kind === "copy" && changes.kind ? copy.trim() || undefined : d.copyText;
    const next = makeDraft(product, { ...d, ...changes, copyText, prompt: undefined }, t);
    if (d.prompt !== suggestion.prompt && (d.kind === next.kind || d.alertId)) next.prompt = d.prompt;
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

  const referencesPanel = (
      <div className={css.stack}>
        <div className={css.line}>
          <strong>{t("商品参考图", "Product reference")}</strong>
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
  );

  return <div className={css.studio} data-video={d.kind === "video"}>
    <form className={css.panel} onSubmit={event => {
      event.preventDefault();
      if (!warning && d.kind !== "video") w.submit(d.kind === "copy" ? { ...d, copyText: copy.trim() } : d);
    }}>
      <div className={css.mode} role="group" aria-label={t("创作类型", "Content type")}>
        {options.map(({ kind, name, icon: Icon }) =>
          <button type="button" key={kind} aria-pressed={kind === d.kind} disabled={(!!d.redoId && kind !== d.kind) || (d.alertId === "compliance" && kind !== "copy")} onClick={() => switchKind(kind)}>
            <Icon size={16} />{name}
          </button>)}
      </div>
      {origin && <p className={css.origin}>{origin} · {product.name}{plan?.spec && ` · ${plan.spec} · ${plan.price}`}
        {d.redoId && <button type="button" className={css.link} onClick={() => w.setDraft({ ...d, redoId: undefined })}>
          {t("改为新任务", "Switch to new task")}</button>}</p>}
      <CreativeChat key={product.id} w={w} />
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
      {d.kind === "video" && <>
        <VideoReferences w={w} select={asset => w.setDraft({ ...d,
          videoReferenceId: asset?.id, referenceFormat: asset?.draft?.variant })} />
        <label>{t("商品卖点", "Product benefits")}
          <input maxLength={240} value={d.sellingPoint ?? product.sellingPoint}
            onChange={e => configure({ sellingPoint: e.target.value })} />
        </label>
      </>}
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
      {d.kind !== "copy" && <label>{t("营销文案", "Marketing copy")} · {languageLabel(d.language, t)}
        <textarea rows={2} lang={d.language} maxLength={500} value={copy}
          onChange={e => w.setDraft({ ...d, copyText: e.target.value })}/>
      </label>}
      {d.kind === "video" ? referencesPanel : <div className={css.footer}>
        {warning ? <span role="status">{warning}</span> : <small>{t("提交后前往生成任务查看进度", "Track progress in Tasks after submitting")}</small>}
        <button className={css.submit} disabled={Boolean(warning)} type="submit"><Sparkles size={16} />{action}</button>
      </div>}
    </form>
    {d.kind === "video" ? <VideoBoard key={product.id} w={w} product={product} /> : <section className={css.panel}>
      <div className={css.line}>
        <h3>{t("创作预览", "Preview")}</h3>
        <small>{variant} · {t("示例", "Sample")}</small>
      </div>
      <div className={css.preview} data-variant={d.variant} data-kind={d.kind}>
          <a href={image} target="_blank" rel="noreferrer" aria-label={t("打开示例原图", "Open full sample image")}>
            <PreviewImage key={image} url={image} label={product.name} t={t} />
          </a>
      </div>
      {d.kind === "copy" && <label>{t("本地化文案", "Localized copy")} · {languageLabel(d.language, t)}
        <textarea lang={d.language} className={css.copy} rows={4} maxLength={500} value={copy}
          onChange={e => w.setDraft({ ...d, copyText: e.target.value })} />
        <small>{t("可直接修改文案，审核入库后可用于制作图片和视频。", "Edit the copy here, then approve it in Tasks to reuse it for images or videos.")}</small>
      </label>}
      <div className={css.caption}>
        <strong>{product.name}</strong>
        <span>{d.sellingPoint || product.sellingPoint}</span>
      </div>
      {d.kind === "image" && onPoster && <button type="button" className={css.secondary}
        onClick={() => onPoster({ ...d, copyText: copy })}>
        {t("在服务端制作海报", "Create a poster on the server")}<ArrowRight size={14}/>
      </button>}
      {d.kind === "image" && referencesPanel}
      {d.kind === "image" && !d.redoId && <button type="button" className={css.secondary} onClick={animate}>
        <Clapperboard size={15} />{t("用作视频参考", "Use as video reference")}<ArrowRight size={14} />
      </button>}
    </section>}
  </div>;
}
