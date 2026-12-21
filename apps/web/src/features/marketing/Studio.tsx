"use client";

import { CreativeChat } from "./CreativeChat";
import { VideoReferences } from "./VideoReferences";
import { VideoBoard } from "./VideoBoard";
import { ArrowRight, Check, Clapperboard, FileText, Image as ImageIcon, RotateCcw, Sparkles } from "lucide-react";
import { channelLabel, channelOptions, languageLabel } from "./data";
import { draftCopy, makeDraft, styles, variantLabel, variants } from "./draft";
import { imageOutput } from "./imageOutput";
import { PreviewImage } from "./MediaPreview";
import type { Draft, Kind, Language, Strategy, Workspace } from "./types";
import css from "./studio.module.css";

const languages: Language[] = ["ja", "vi", "th", "en"];

// Studio can be opened directly from selection, a reviewed asset, or a saved task.
// Keep the approved listing immutable and store creative edits on this draft only.
function listingDraft(w: Workspace, plan: Strategy, example: string, prompts: Record<Kind, string>): Draft {
  const d = w.draft;
  const listing = plan.amazonListing;
  if (!listing || d.amazonEdits) return d;
  const prior = w.assets.find(a => a.draft?.strategyId === plan.id && a.copy === d.copyText
    && a.draft.spec === plan.spec && a.language === plan.language && a.draft.amazonEdits)?.draft?.amazonEdits;
  const copies = {
    full: [listing.title, ...listing.bullets, listing.description].join("\n\n"),
    title: listing.title, points: listing.bullets.join("\n"), description: listing.description,
  };
  const format = d.kind === "copy" && (d.variant === "title" || d.variant === "points") ? d.variant : "full";
  return {
    ...d, spec: plan.spec, copyText: d.copyText ?? copies[format],
    prompt: d.prompt === example ? prompts[d.kind] : d.prompt,
    amazonEdits: prior ?? { format, copies, prompts },
  };
}

export function Studio({ w, onPoster }: { w: Workspace; onPoster?(draft: Draft): void }) {
  const { t, draft } = w;
  const product = w.products.find(item => item.id === draft.productId) ?? w.products[0];
  const plan = w.strategies?.find(s => s.id === draft.strategyId);
  const listing = plan?.amazonListing;
  if ((draft.amazonEdits && !listing) || (listing && (
    !plan.sku || !plan.spec || plan.productId !== draft.productId || plan.productId !== product.id ||
    (draft.spec && draft.spec !== plan.spec) || draft.channel !== plan.channel || draft.language !== plan.language
  ))) {
    return <p role="alert" className={css.origin}>{t("草稿与已确认的上架方案不符，请从商品上架页重新选择对应规格。",
      "This draft does not match its confirmed listing. Reopen the correct variant from Listings.")}</p>;
  }
  const suggestion = makeDraft(product, { ...draft, prompt: undefined, shots: undefined }, t);
  const prompts = listing && {
    copy: [listing.title, plan.spec, plan.point].join(" · "), image: listing.images, video: listing.video,
  };
  const d = prompts && plan ? listingDraft(w, plan, suggestion.prompt, prompts) : draft;
  const linked = d === draft ? w : { ...w, draft: d };
  const allowed = w.assets.filter(asset => asset.productId === product.id && (!listing ||
    ((!asset.draft?.spec || asset.draft.spec === d.spec) &&
      (!asset.draft?.strategyId || asset.draft.strategyId === d.strategyId))));
  const source = allowed.find(asset => asset.id === d.referenceId);
  const pictures = allowed.filter(asset => asset.kind === "product" || asset.kind === "scene");
  const original = pictures.find(asset => asset.kind === "product" && asset.url === product.productUrl && asset.id === "product-" + product.id);
  const references = pictures.filter(asset => asset !== original);
  if (source && !pictures.includes(source)) references.unshift(source);
  const options = [
    { kind: "copy", name: t("文案生成", "Copy"), icon: FileText },
    { kind: "image", name: t("图片生成", "Image"), icon: ImageIcon },
    { kind: "video", name: t("视频生成", "Video"), icon: Clapperboard },
  ] as const;
  const action = { image: t("生成图片", "Generate image"), video: t("生成视频", "Generate video"), copy: t("生成文案", "Generate copy") }[d.kind];
  const listingCopy = listing && d.kind === "copy";
  const formats = listingCopy ? ["full", ...variants.copy] : variants[d.kind];
  const active = listingCopy && d.amazonEdits ? d.amazonEdits.format : d.variant;
  const label = (value: string) => listingCopy && value === "full" ? t("完整文案", "Full listing")
    : listingCopy && value === "points" ? t("五点描述", "Five bullet points")
    : variantLabel({ kind: d.kind, variant: value }, t);
  const variant = label(active);
  const copy = draftCopy(d);
  const warning = !d.prompt.trim() ? t("请填写创作提示词", "Enter a prompt")
    : d.kind === "copy" && !copy.trim() ? t("请填写本地化文案", "Enter localized copy") : "";
  const origin = d.redoId ? t("任务重做", "Revision") : d.alertId ? t("预警优化", "Alert follow-up")
    : d.strategyId ? t("上品策略", "Listing strategy") : "";
  const image = imageOutput(product, d.variant, d.language);

  function configure(changes: Partial<Draft>) {
    if (listing && d.amazonEdits) {
      if (changes.language || changes.channel || changes.productId) return;
      const { format, copies, prompts } = d.amazonEdits;
      const nextFormat = listingCopy && changes.variant ? changes.variant : format;
      const nextKind = changes.kind ?? d.kind;
      const saved = {
        format: nextFormat, copies: { ...copies, [format]: copy },
        prompts: { ...prompts, [d.kind]: d.prompt },
      };
      // Full listing uses the existing description task type, with a separate editing buffer.
      const nextVariant = nextKind === "copy" ? (nextFormat === "full" ? "description" : nextFormat)
        : changes.variant ?? (changes.kind ? undefined : d.variant);
      w.setDraft(makeDraft(product, {
        ...d, ...changes, amazonEdits: saved, variant: nextVariant,
        copyText: saved.copies[nextFormat], prompt: saved.prompts[nextKind],
      }, t));
      return;
    }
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
    if (!selected || d.redoId || listing) return;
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
      {origin && <div className={css.origin}>{listing ? <div className={css.listing}>
        <strong>{plan.language === "ja" ? t("亚马逊日本站", "Amazon Japan") : t("亚马逊美国站", "Amazon US")} · {product.name} · {plan.spec}</strong>
        <span>SKU {plan.sku} · {t("库存", "Stock")} {plan.stock ?? "—"} · {plan.price} · {plan.offer}</span>
      </div> : <span>{origin} · {product.name}{plan?.spec && ` · ${plan.spec} · ${plan.price}`}</span>}
        {d.redoId && <button type="button" className={css.link} onClick={() => w.setDraft({ ...d, redoId: undefined })}>
          {t("改为新任务", "Switch to new task")}</button>}</div>}
      <CreativeChat key={listing ? plan.id : product.id} w={linked} />
      <div className={css.fields}>
        <label>{t("关联商品", "Product")}
          <select value={d.productId} disabled={Boolean(d.redoId || listing)} onChange={e => changeProduct(e.target.value)}>
            {w.products.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>{t("投放平台", "Platform")}
          <select value={d.channel} disabled={Boolean(listing)} onChange={e => configure({ channel: e.target.value })}>
            {channelOptions(d.channel).map(channel => <option key={channel} value={channel}>{channelLabel(channel, t)}</option>)}
          </select>
        </label>
        <label>{t("目标语言", "Language")}
          <select value={d.language} disabled={Boolean(listing)} onChange={e => configure({ language: e.target.value as Language })}>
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
          {formats.map(value => <button type="button" key={value} aria-pressed={value === active}
            onClick={() => configure({ variant: value })}>{label(value)}</button>)}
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
          <button type="button" className={css.link} onClick={() => w.setDraft({ ...d,
            prompt: prompts?.[d.kind] ?? suggestion.prompt })}>
            <RotateCcw size={13} />{listing ? t("恢复方案提示词", "Restore listing prompt") : t("填入示例", "Fill example")}
          </button>
        </div>
        <textarea id="marketing-brief" rows={3} maxLength={listing ? undefined : 1500} value={d.prompt}
          placeholder={t("描述想要的内容和重点展示的卖点", "Describe your content and the benefits to highlight")}
          onChange={e => w.setDraft({ ...d, prompt: e.target.value })} />
      </div>
      {d.kind !== "copy" && <label>{t("营销文案", "Marketing copy")} · {languageLabel(d.language, t)}
        <textarea rows={listing ? 4 : 2} lang={d.language} maxLength={listing ? undefined : 500} value={copy}
          onChange={e => w.setDraft({ ...d, copyText: e.target.value })}/>
      </label>}
      {d.kind === "video" ? referencesPanel : <div className={css.footer}>
        {warning ? <span role="status">{warning}</span> : <small>{t("提交后前往生成任务查看进度", "Track progress in Tasks after submitting")}</small>}
        <button className={css.submit} disabled={Boolean(warning)} type="submit"><Sparkles size={16} />{action}</button>
      </div>}
    </form>
    {d.kind === "video" ? <VideoBoard key={listing ? plan.id : product.id} w={linked} product={product} /> : <section className={css.panel}>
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
        <textarea lang={d.language} className={css.copy} rows={listingCopy && active === "full" ? 9 : 4}
          maxLength={listing ? undefined : 500} value={copy}
          onChange={e => w.setDraft({ ...d, copyText: e.target.value })} />
        <small>{t("可直接修改文案，审核入库后可用于制作图片和视频。", "Edit the copy here, then approve it in Tasks to reuse it for images or videos.")}</small>
      </label>}
      <div className={css.caption}>
        <strong>{product.name}</strong>
        <span>{d.sellingPoint || product.sellingPoint}</span>
      </div>
      {d.kind === "image" && onPoster && <button type="button" className={css.secondary}
        onClick={() => onPoster({ ...d, copyText: copy })}>
        {listing ? t("单独制作服务端海报", "Create a separate server poster")
          : t("在服务端制作海报", "Create a poster on the server")}<ArrowRight size={14}/>
      </button>}
      {listing && d.kind === "image" && onPoster && <small>{t("海报任务独立保存，文案限 500 字，结果不会关联此上架方案。",
        "Server poster jobs accept up to 500 characters and save separately from this listing.")}</small>}
      {d.kind === "image" && referencesPanel}
      {d.kind === "image" && !d.redoId && <button type="button" className={css.secondary} onClick={animate}>
        <Clapperboard size={15} />{t("用作视频参考", "Use as video reference")}<ArrowRight size={14} />
      </button>}
    </section>}
  </div>;
}
