import { useState } from "react";
import { AlignLeft, ChevronUp, Clapperboard, Heart, Images, Play, RotateCcw, Scissors, WandSparkles } from "lucide-react";
import { Feedback } from "./Feedback";
import { styles, variantLabel, variants } from "./draft";
import { channelAliases, channelLabel, channels, languageLabel } from "./data";
import { AnimateImage, DownloadAsset, Drawer, Empty, Preview, PreviewImage, SearchBox, UseCopy } from "./MediaPreview";
import type { Asset, Category, Language, Scene, Translate, Workspace } from "./types";
import css from "./media.module.css";

const sections = ["video", "image", "copy", "clip"] as const;
type Section = typeof sections[number];
const icons = { image: Images, video: Clapperboard, copy: AlignLeft, clip: Scissors };
const languages: Language[] = ["ja", "vi", "th", "en"];

function sectionOf(asset: Asset): Section {
  return asset.kind === "product" || asset.kind === "scene" ? "image" : asset.kind;
}

function typeOptions(section: Section, t: Translate): Record<string, string> {
  if (section === "clip") return {};
  if (section === "video") return {
    lifestyle: t("种草内容", "Lifestyle"), feature: t("转化口播", "Sales pitch"),
    animate: t("爆款复刻", "Viral remake"), showcase: t("投放素材", "Paid ads"),
  };
  return Object.fromEntries(variants[section].map(variant =>
    [variant, variantLabel({ kind: section, variant }, t)]));
}

function filterLabels(t: Translate) {
  const categories: Record<Category, string> = {
    furniture: t("家具", "Furniture"), home: t("家居用品", "Home goods"), rug: t("地毯", "Rugs"), mat: t("地垫", "Mats"),
  };
  const scenes: Record<Scene, string> = {
    living: t("客厅", "Living room"), bedroom: t("卧室", "Bedroom"), entry: t("玄关", "Entryway"),
    bath: t("浴室", "Bathroom"), kitchen: t("厨房", "Kitchen"),
  };
  return { categories, scenes, looks: Object.fromEntries(styles(t).map(s => [s.key, s.name])) };
}

function FilterRow({ label, value, options, change, t }: {
  label: string; value: string; options: Record<string, string>; change(value: string): void; t: Translate;
}) {
  return <div role="group" aria-label={label} className={css.facet}>
    <strong>{label}</strong>
    <div>{Object.entries({ "": t("全部", "All"), ...options }).map(([id, name]) =>
      <button key={id} type="button" aria-pressed={value === id} onClick={() => change(id)}>{name}</button>)}</div>
  </div>;
}

function time(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function Favorite({ w, asset }: { w: Workspace; asset: Asset }) {
  const active = w.favorites.includes(asset.id);
  const label = active ? w.t("取消收藏", "Remove favorite") : w.t("收藏", "Add favorite");
  return <button type="button" className={css.favorite} onClick={() => w.favorite(asset.id)}
    aria-label={label + " " + asset.title + " · " + languageLabel(asset.language, w.t)} aria-pressed={active} title={label}>
    <Heart size={16} fill={active ? "currentColor" : "none"} aria-hidden />
  </button>;
}

function AssetCard({ w, asset, label }: { w: Workspace; asset: Asset; label: string }) {
  const { t } = w;
  const Icon = icons[sectionOf(asset)];
  const playable = asset.kind === "video" || asset.kind === "clip";
  return <article className={css.tile}>
    <button type="button" className={css.card} onClick={() => w.viewAsset(asset.id)} aria-haspopup="dialog">
      <span className={css.cover} data-kind={asset.kind} data-variant={asset.draft?.variant}>
        {asset.kind === "copy"
          ? <span lang={asset.language} className={css.excerpt}>{asset.copy}</span>
          : <PreviewImage url={asset.poster || asset.url} label="" t={t} />}
        {asset.draft?.variant === "poster"
          ? <span className={css.duration}>{languageLabel(asset.language, t)}</span>
          : <span className={css.tag}><Icon size={13} aria-hidden />{label}</span>}
        {playable && <span className={css.play}><Play size={18} fill="currentColor" aria-hidden /></span>}
        {playable && <span className={css.duration}>
          {asset.kind === "clip" ? time(asset.clipStart ?? 0) + " – " + time((asset.clipStart ?? 0) + 15) : time(asset.renderedSeconds ?? 15)}
        </span>}
      </span>
      <strong title={asset.title}>{asset.title}</strong>
      <small>{channelLabel(asset.channel, t)} · {languageLabel(asset.language, t)}</small>
    </button>
    <Favorite w={w} asset={asset} />
  </article>;
}

function ClipTimeline({ w, asset }: { w: Workspace; asset: Asset }) {
  const { t } = w;
  const start = asset.clipStart ?? 0;
  const clips = w.assets.filter(a => a.kind === "clip");
  const duration = Math.ceil(Math.max(...clips.map(a => (a.clipStart ?? 0) + 15)) / 60) * 60;
  return <figure className={css.timeline}>
    <figcaption>{t("直播高光", "Livestream highlight")} · {time(start)} – {time(start + 15)}</figcaption>
    <div className={css.track}>
      {clips.map(item => <button key={item.id} type="button" title={item.title} aria-label={item.title}
        aria-pressed={item.id === asset.id} onClick={() => w.viewAsset(item.id)}
        style={{ left: (item.clipStart ?? 0) / duration * 100 + "%", width: 15 / duration * 100 + "%" }} />)}
    </div>
    <div className={css.axis}><span>00:00</span><span>{time(duration)}</span></div>
    <p>{asset.prompt}</p>
  </figure>;
}

function AssetDetails({ asset, w, close }: { asset: Asset; w: Workspace; close(): void }) {
  const { t } = w;
  const product = w.products.find(p => p.id === asset.productId);
  const { looks, scenes } = filterLabels(t);
  const image = asset.kind === "scene" || asset.kind === "product";
  const create = () => w.create({
    productId: asset.productId, channel: asset.channel, language: asset.language,
    kind: image ? "image" : asset.kind === "copy" ? "copy" : "video",
    variant: asset.draft?.variant ?? (asset.kind === "product" ? "white" : undefined),
    referenceId: image ? asset.id : asset.draft?.referenceId, strategyId: asset.draft?.strategyId,
    style: asset.draft?.style, prompt: asset.prompt || undefined,
    copyText: asset.kind === "copy" ? asset.copy : asset.draft?.copyText, sellingPoint: asset.draft?.sellingPoint,
    shotCount: asset.draft?.shotCount,
    videoReferenceId: asset.id.startsWith("video-") ? asset.id : asset.draft?.videoReferenceId,
    referenceFormat: asset.id.startsWith("video-") ? asset.draft?.variant : asset.draft?.referenceFormat,
  });
  return <Drawer title={asset.title} close={close} t={t} actions={<>
    <Favorite asset={asset} w={w} />
    <DownloadAsset asset={asset} t={t} />
    <UseCopy asset={asset} w={w} />
    <AnimateImage asset={asset} w={w} />
    <button type="button" className={css.primary} onClick={create}>
      <WandSparkles size={15} aria-hidden />{t("做同款", "Create similar")}
    </button>
  </>}>
    <Preview asset={asset} t={t} autoPlay />
    <Feedback w={w} id={asset.feedbackId ?? asset.id} label={t("对这条素材满意吗？", "How is this asset?")} />
    {asset.kind === "clip" && <ClipTimeline asset={asset} w={w} />}
    <dl className={css.facts}>
      <div><dt>{t("关联商品", "Product")}</dt><dd>{product?.name ?? asset.productId}</dd></div>
      <div><dt>{t("素材类型", "Type")}</dt><dd>{asset.draft ? typeOptions(sectionOf(asset), t)[asset.draft.variant] : t("直播切片", "Live clip")}</dd></div>
      <div><dt>{t("投放平台", "Platform")}</dt><dd>{channelLabel(asset.channel, t)}</dd></div>
      <div><dt>{t("文案语言", "Language")}</dt><dd>{languageLabel(asset.language, t)}</dd></div>
      {asset.draft && <div><dt>{t("家居风格", "Home style")}</dt><dd>{looks[asset.draft.style]}</dd></div>}
      {product && <div><dt>{t("适用场景", "Room")}</dt><dd>{scenes[product.scene]}</dd></div>}
    </dl>
    {asset.copy && asset.kind !== "copy" && <section>
      <h3>{t("营销文案", "Marketing copy")}</h3><p lang={asset.language}>{asset.copy}</p>
    </section>}
    {asset.prompt && asset.kind !== "clip" && <section>
      <h3>{t("提示词", "Prompt")}</h3><p>{asset.prompt}</p>
    </section>}
  </Drawer>;
}

const initialFilters = {
  variant: "", category: "", scene: "", style: "", channel: "", language: "", query: "", favorites: false,
};

export function Assets({ w, assetId, close }: { w: Workspace; assetId?: string; close(): void }) {
  const { t } = w;
  const selected = w.assets.find(a => a.id === assetId);
  const [section, setSection] = useState<Section>(() => selected ? sectionOf(selected) : "video");
  const [filters, setFilters] = useState(initialFilters);
  const [collapsed, setCollapsed] = useState(false);
  const reset = () => setFilters(initialFilters);
  const change = (key: keyof typeof filters) => (value: string) => setFilters({ ...filters, [key]: value });
  const { variant, category, scene, style, channel, language, favorites, query } = filters;
  const labels = {
    video: t("视频素材", "Videos"), image: t("图片素材", "Images"),
    copy: t("营销文案", "Copy"), clip: t("直播切片", "Live clips"),
  };
  const types = typeOptions(section, t);
  const { categories, scenes, looks } = filterLabels(t);
  const available = new Set(channels);
  for (const asset of w.assets) if (sectionOf(asset) === section) available.add(asset.channel);
  const platforms = Object.fromEntries([...available].map(id => [id, channelLabel(id, t)]));
  const products = new Map(w.products.map(product => [product.id, product]));
  const keyword = query.trim().toLowerCase();
  const filtered = w.assets.filter(a => {
    const product = products.get(a.productId);
    if (!product || sectionOf(a) !== section || (favorites && !w.favorites.includes(a.id))) return false;
    if ((variant && variant !== a.draft?.variant) || (category && category !== product.category)
      || (scene && scene !== product.scene) || (style && style !== a.draft?.style)
      || (channel && channel !== a.channel)
      || (language && language !== a.language)) return false;
    return !keyword || [product.name, product.id, a.title, ...channelAliases(a.channel), a.copy, categories[product.category],
      scenes[product.scene], a.draft && types[a.draft.variant],
      a.draft && looks[a.draft.style], languageLabel(a.language, t)].join(" ").toLowerCase().includes(keyword);
  });
  const active = [variant, category, scene, style, channel].filter(Boolean).length;
  return <>
    <div className={css.libraries} role="group" aria-label={t("素材类型", "Asset type")}>
      {sections.map(id => {
        const Icon = icons[id];
        return <button type="button" key={id} aria-pressed={section === id}
          onClick={() => { if (id !== section) { reset(); setSection(id); } }}>
          <Icon size={16} aria-hidden />{labels[id]}<span>{w.assets.filter(a => sectionOf(a) === id).length}</span>
        </button>;
      })}
      <button type="button" className={css.saved} onClick={() => setFilters({ ...filters, favorites: !favorites })}
        aria-pressed={favorites}>
        <Heart size={15} fill={favorites ? "currentColor" : "none"} aria-hidden />{t("我的收藏", "Favorites")}
      </button>
    </div>
    {!collapsed && <div className={css.facets}>
      {section !== "clip" && <FilterRow t={t} value={variant} change={change("variant")} options={types}
        label={{ video: t("视频类型", "Video type"), image: t("图片类型", "Image type"), copy: t("文案类型", "Copy type") }[section]} />}
      <FilterRow t={t} label={t("商品类型", "Category")} value={category} change={change("category")} options={categories} />
      {section !== "clip" && <FilterRow t={t} label={t("家居风格", "Home style")} value={style} change={change("style")} options={looks} />}
      <FilterRow t={t} label={t("适用场景", "Room")} value={scene} change={change("scene")} options={scenes} />
      <FilterRow t={t} label={t("投放平台", "Platform")} value={channel} change={change("channel")} options={platforms} />
    </div>}
    <div className={css.filters}>
      <SearchBox value={query} change={change("query")} label={t("搜索模板名称、商品或平台", "Search templates, products or platforms")} />
      <select value={language} aria-label={t("文案语言", "Language")} onChange={e => change("language")(e.target.value)}>
        <option value="">{t("全部语言", "All languages")}</option>
        {languages.map(item => <option key={item} value={item}>{languageLabel(item, t)}</option>)}
      </select>
      <span role="status">{t("共 " + filtered.length + " 个结果", filtered.length + " results")}</span>
      {Object.values(filters).some(Boolean) && <button type="button" className={css.link} onClick={reset}>
        <RotateCcw size={13} aria-hidden />{t("重置", "Reset")}</button>}
      <button type="button" aria-expanded={!collapsed} className={css.fold} onClick={() => setCollapsed(!collapsed)}>
        {collapsed ? t("展开筛选", "Show filters") : t("收起筛选", "Hide filters")}
        {collapsed && active > 0 && " (" + active + ")"}<ChevronUp size={15} aria-hidden />
      </button>
    </div>
    <div className={css.gallery} data-masonry={section === "image" && !variant && filtered.length > 6}>
      {filtered.map(asset => <AssetCard w={w} asset={asset} key={asset.id}
        label={(asset.draft && types[asset.draft.variant]) || labels[section]} />)}
    </div>
    {!filtered.length && <Empty t={t} title={t("没有符合条件的素材", "No matching assets")} reset={reset} />}
    {selected && <AssetDetails w={w} asset={selected} close={close} />}
  </>;
}
