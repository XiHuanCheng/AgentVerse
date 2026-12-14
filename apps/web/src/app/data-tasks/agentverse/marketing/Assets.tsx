import { useState } from "react";
import { AlignLeft, Clapperboard, Heart, Image as ImageIcon, Images, Play, Scissors, WandSparkles } from "lucide-react";
import { channels, languageLabel } from "./data";
import { AnimateImage, DownloadAsset, Drawer, Empty, Preview, PreviewImage, SearchBox } from "./MediaPreview";
import type { Asset, AssetKind, Category, Language, Scene, Translate, Workspace } from "./types";
import css from "./media.module.css";

const kinds = ["product", "scene", "video", "copy", "clip"] as const;
const icons = { product: ImageIcon, scene: Images, video: Clapperboard, copy: AlignLeft, clip: Scissors };

function kindLabel(kind: AssetKind, t: Translate) {
  return {
    product: t("商品图片", "Product images"), scene: t("场景图片", "Room scenes"),
    video: t("营销视频", "Videos"), copy: t("营销文案", "Copy"), clip: t("直播切片", "Live clips"),
  }[kind];
}

function time(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function Favorite({ w, asset }: { w: Workspace; asset: Asset }) {
  const active = w.favorites.includes(asset.id);
  const label = active ? w.t("取消收藏", "Remove favorite") : w.t("收藏", "Add favorite");
  return <button type="button" className={css.favorite} onClick={() => w.favorite(asset.id)}
    aria-label={label + " " + asset.title} aria-pressed={active} title={label}>
    <Heart size={16} fill={active ? "currentColor" : "none"} aria-hidden />
  </button>;
}

function AssetCard({ w, asset }: { w: Workspace; asset: Asset }) {
  const { t } = w;
  const Icon = icons[asset.kind];
  const playable = asset.kind === "video" || asset.kind === "clip";
  return <article className={css.tile}>
    <button type="button" className={css.card} onClick={() => w.viewAsset(asset.id)} aria-haspopup="dialog">
      <span className={css.cover} data-kind={asset.kind}>
        {asset.kind === "copy"
          ? <span lang={asset.language} className={css.excerpt}>{asset.copy}</span>
          : <PreviewImage url={asset.poster || asset.url} label="" t={t} />}
        <span className={css.tag}><Icon size={13} aria-hidden />{kindLabel(asset.kind, t)}</span>
        {playable && <span className={css.duration}>
          <Play size={10} fill="currentColor" aria-hidden />
          {asset.kind === "clip" ? time(asset.clipStart ?? 0) + " – " + time((asset.clipStart ?? 0) + 15) : "00:15"}
        </span>}
      </span>
      <strong title={asset.title}>{asset.title}</strong>
      <small>{asset.channel} · {languageLabel(asset.language, t)}</small>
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
  const image = asset.kind === "scene" || asset.kind === "product";
  const create = () => w.create({
    productId: asset.productId, channel: asset.channel, language: asset.language,
    kind: image ? "image" : asset.kind === "copy" ? "copy" : "video",
    variant: asset.draft?.variant ?? (asset.kind === "product" ? "white" : undefined),
    referenceId: image ? asset.id : asset.draft?.referenceId, strategyId: asset.draft?.strategyId,
    style: asset.draft?.style, prompt: asset.prompt || undefined, shots: asset.draft?.shots,
  });
  return <Drawer title={asset.title} close={close} t={t} actions={<>
    <Favorite asset={asset} w={w} />
    <DownloadAsset asset={asset} t={t} />
    <AnimateImage asset={asset} w={w} />
    <button type="button" className={css.primary} onClick={create}>
      <WandSparkles size={15} aria-hidden />{t("做同款", "Create similar")}
    </button>
  </>}>
    <Preview asset={asset} t={t} />
    {asset.kind === "clip" && <ClipTimeline asset={asset} w={w} />}
    <dl className={css.facts}>
      <div><dt>{t("关联商品", "Product")}</dt><dd>{product?.name ?? asset.productId}</dd></div>
      <div><dt>{t("素材类型", "Type")}</dt><dd>{kindLabel(asset.kind, t)}</dd></div>
      <div><dt>{t("投放渠道", "Channel")}</dt><dd>{asset.channel}</dd></div>
      <div><dt>{t("文案语言", "Language")}</dt><dd>{languageLabel(asset.language, t)}</dd></div>
    </dl>
    {asset.copy && asset.kind !== "copy" && <section>
      <h3>{t("营销文案", "Marketing copy")}</h3><p lang={asset.language}>{asset.copy}</p>
    </section>}
    {asset.prompt && asset.kind !== "clip" && <section>
      <h3>{t("提示词", "Prompt")}</h3><p>{asset.prompt}</p>
    </section>}
  </Drawer>;
}

export function Assets({ w, assetId, close }: { w: Workspace; assetId?: string; close(): void }) {
  const { t } = w;
  const [kind, setKind] = useState<AssetKind | "">("");
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [category, setCategory] = useState("");
  const [scene, setScene] = useState("");
  const [channel, setChannel] = useState("");
  const [language, setLanguage] = useState("");
  const categories: Record<Category, string> = {
    furniture: t("家具", "Furniture"), home: t("家居", "Home goods"), rug: t("地毯", "Rugs"), mat: t("地垫", "Mats"),
  };
  const scenes: Record<Scene, string> = {
    living: t("客厅", "Living room"), bedroom: t("卧室", "Bedroom"), entry: t("玄关", "Entryway"),
    bath: t("浴室", "Bathroom"), kitchen: t("厨房", "Kitchen"),
  };
  const languages: Language[] = ["ja", "vi", "th", "en"];
  const products = new Map(w.products.map(product => [product.id, product]));
  const selected = w.assets.find(a => a.id === assetId);
  const keyword = query.trim().toLowerCase();
  const filtered = w.assets.filter(a => {
    const product = products.get(a.productId);
    return (!kind || a.kind === kind) && (!favorites || w.favorites.includes(a.id))
      && (!category || category === product?.category) && (!scene || scene === product?.scene)
      && (!channel || channel === a.channel) && (!language || language === a.language)
      && [product?.name, a.productId, a.title, a.channel, a.copy].join(" ").toLowerCase().includes(keyword);
  });
  function reset() {
    setKind(""); setQuery(""); setCategory(""); setScene(""); setChannel(""); setLanguage(""); setFavorites(false);
  }
  return <>
    <div className={css.toolbar} role="group" aria-label={t("素材类型", "Asset type")}>
      <button type="button" aria-pressed={!kind} onClick={() => setKind("")}>{t("全部", "All")}</button>
      {kinds.map(type => <button key={type} type="button" onClick={() => setKind(type)}
        aria-pressed={kind === type}>{kindLabel(type, t)}</button>)}
      <button type="button" onClick={() => setFavorites(!favorites)} aria-pressed={favorites}>
        <Heart size={14} fill={favorites ? "currentColor" : "none"} aria-hidden />{t("我的收藏", "Favorites")}
      </button>
    </div>
    <div className={css.filters}>
      <SearchBox value={query} change={setQuery} label={t("搜索商品、素材或渠道", "Search products, assets or channels")} />
      <select value={category} aria-label={t("商品品类", "Category")} onChange={e => setCategory(e.target.value)}>
        <option value="">{t("全部品类", "All categories")}</option>
        {Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <select value={scene} aria-label={t("使用场景", "Scene")} onChange={e => setScene(e.target.value)}>
        <option value="">{t("全部场景", "All scenes")}</option>
        {Object.entries(scenes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <select value={channel} aria-label={t("投放渠道", "Channel")} onChange={e => setChannel(e.target.value)}>
        <option value="">{t("全部渠道", "All channels")}</option>
        {channels.map(item => <option key={item}>{item}</option>)}
      </select>
      <select value={language} aria-label={t("文案语言", "Language")} onChange={e => setLanguage(e.target.value)}>
        <option value="">{t("全部语言", "All languages")}</option>
        {languages.map(item => <option key={item} value={item}>{languageLabel(item, t)}</option>)}
      </select>
      <span role="status">{t(`共 ${filtered.length} 条`, `${filtered.length} assets`)}</span>
      {(kind || query || category || scene || channel || language || favorites) && filtered.length > 0 &&
        <button type="button" className={css.link} onClick={reset}>{t("重置", "Reset")}</button>}
    </div>
    <div className={css.gallery}>
      {filtered.map(asset => <AssetCard w={w} asset={asset} key={asset.id} />)}
    </div>
    {!filtered.length && <Empty t={t} title={t("没有符合条件的素材", "No matching assets")} reset={reset} />}
    {selected && <AssetDetails w={w} asset={selected} close={close} />}
  </>;
}
