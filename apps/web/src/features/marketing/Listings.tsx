import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronRight, Image, Sparkles } from "lucide-react";
import { tierLabel } from "./selection";
import { channelAliases, channelLabel, channelOptions, languageLabel } from "./data";
import { Drawer, Empty, SearchBox } from "./MediaPreview";
import type { Language, Product, Stage, Strategy, Translate, Workspace } from "./types";
import css from "./business.module.css";

const allStages: Stage[] = ["pending", "making", "ready", "listed", "fix", "rejected"];

function stageLabel(stage: Stage, t: Translate) {
  return {
    pending: t("待审核", "In review"), making: t("制作中", "In production"),
    ready: t("待上架", "Ready"), listed: t("已上架", "Listed"),
    fix: t("待整改", "Needs changes"), rejected: t("已驳回", "Rejected"),
  }[stage];
}

function StageBadge({ stage, t }: { stage: Stage; t: Translate }) {
  return <span className={css.badge} data-state={stage}>{stageLabel(stage, t)}</span>;
}

function Action({ w, strategy, close }: { w: Workspace; strategy: Strategy; close?: () => void }) {
  const { t } = w;
  if (strategy.stage === "ready") {
    return <button type="button" className={css.primary} onClick={() => {
      close?.();
      w.publish(strategy.id);
    }}>{t("模拟上架", "Simulate listing")}</button>;
  }
  if (strategy.stage === "pending") {
    const valid = strategy.point.trim() && strategy.price.trim() && strategy.offer.trim();
    return <button type="button" className={css.primary} disabled={!valid}
      onClick={() => w.accept({ ...strategy, point: strategy.point.trim(), price: strategy.price.trim(), offer: strategy.offer.trim() })}>
      {strategy.amazonBrief ? t("确认并制作", "Confirm & create") : t("采纳并制作", "Accept & create")}
    </button>;
  }
  if (strategy.stage === "making") {
    return <button type="button" className={css.secondary} onClick={() => w.accept(strategy)}>
      {t("继续制作", "Continue")}
    </button>;
  }
  if (strategy.stage === "fix") {
    const alert = w.alerts.find(item => item.strategyId === strategy.id && item.status !== "resolved");
    if (alert) return <button type="button" className={css.secondary} onClick={() => w.fix(alert.id)}>
      {t("去整改", "Revise")}
    </button>;
  }
  return null;
}

function StrategyDetails({ product, strategy, w, close }: {
  product: Product; strategy: Strategy; w: Workspace; close(): void;
}) {
  const { t } = w;
  const [edited, setEdited] = useState(strategy);
  const listing = strategy.amazonListing;
  const editable = strategy.stage === "pending" && !listing;
  const assets = strategy.assetIds.map(id => w.assets.find(a => a.id === id)).filter(a => !!a);
  return <Drawer title={t("上品策略详情", "Listing strategy")} t={t} close={close} actions={strategy.stage !== "listed" && strategy.stage !== "rejected" && <>
    {editable && <button type="button" className={css.secondary} onClick={() => {
      close();
      w.reject(strategy.id);
    }}>{t("驳回策略", "Reject")}</button>}
    <Action w={w} strategy={editable ? edited : strategy} close={close} />
  </>}>
    <div className={css.details}>
      <div className={css.identity}>
        <img src={product.imageUrl} alt="" />
        <div><h3>{product.name}</h3>
          <p>{strategy.market} · {t(`库存 ${strategy.stock ?? product.stock} 件`, `${strategy.stock ?? product.stock} in stock`)}</p>
        </div>
        <StageBadge stage={strategy.stage} t={t} />
      </div>
      {strategy.tier && <p>{strategy.tier} · {tierLabel(strategy.tier, t)}　{strategy.sku} · {strategy.spec}</p>}
      {!strategy.tier && (listing || strategy.amazonBrief) && <p>SKU {strategy.sku} · {strategy.spec}</p>}
      <section className={css.advice}>
        <h4><Sparkles size={15} aria-hidden />{t("AI 推荐理由", "AI rationale")}</h4>
        <p>{strategy.reason}</p>
        {strategy.amazonBrief && strategy.tier && <p>{{
          A: t("优先准备主图和核心卖点，核实后重点推广。", "Prioritize the main image and verified benefits for promotion."),
          B: t("先小批量测试，跟踪点击和转化后再扩大投放。", "Test a small batch and check clicks and conversion before scaling."),
          C: t("先观察需求变化，补充竞品证据后再决定是否推广。", "Monitor demand and collect more evidence before promoting."),
        }[strategy.tier]}</p>}
      </section>
      {editable && !strategy.amazonBrief ? <fieldset className={css.fields}>
        <legend>{t("调整上品方案", "Adjust strategy")}</legend>
        <label>{t("推荐平台", "Platform")}
          <select value={edited.channel} onChange={e => setEdited({ ...edited, channel: e.target.value })}>
            {channelOptions(edited.channel).map(channel => <option key={channel} value={channel}>{channelLabel(channel, t)}</option>)}
          </select>
        </label>
        <label>{t("文案语种", "Copy language")}
          <select value={edited.language} onChange={e => setEdited({ ...edited, language: e.target.value as Language })}>
            {(["ja", "th", "vi", "en"] as const).map(lang =>
              <option key={lang} value={lang}>{languageLabel(lang, t)}</option>)}
          </select>
        </label>
        <label>{t("建议售价", "Price")}
          <input required value={edited.price} onChange={e => setEdited({ ...edited, price: e.target.value })}/>
        </label>
        <label>{t("优惠方案", "Offer")}
          <input required value={edited.offer} onChange={e => setEdited({ ...edited, offer: e.target.value })}/>
        </label>
        <label className={css.full}>{t("核心卖点", "Key selling point")}
          <textarea required rows={3} value={edited.point} onChange={e => setEdited({ ...edited, point: e.target.value })}/>
        </label>
      </fieldset> : <dl className={css.fields}>
        <div><dt>{t("平台", "Platform")}</dt><dd>{channelLabel(strategy.channel, t)}</dd></div>
        <div><dt>{t("文案语种", "Language")}</dt><dd>{languageLabel(strategy.language, t)}</dd></div>
        <div><dt>{t("建议售价", "Price")}</dt><dd>{strategy.price}</dd></div>
        <div><dt>{t("优惠方案", "Offer")}</dt><dd>{strategy.offer}</dd></div>
        {editable ? <div className={css.full}><dt><label htmlFor="amazon-point">{t("核心卖点", "Key selling point")}</label></dt>
          <dd><textarea id="amazon-point" required rows={3} value={edited.point}
            onChange={e => setEdited({ ...edited, point: e.target.value })}/></dd></div>
          : <div className={css.full}><dt>{t("核心卖点", "Selling point")}</dt><dd>{strategy.point}</dd></div>}
      </dl>}
      {strategy.amazonBrief && strategy.stage === "pending" && <p>{t(
        "请核对规格、价格和卖点。确认后进入制作上架，再选择模型生成 Listing。",
        "Check the variant, price and selling point. After confirmation, choose a model in production to draft the listing.")}</p>}
      {listing && <section className={css.listing}>
        <h4>{t("已确认的 Amazon Listing", "Confirmed Amazon listing")}</h4>
        <dl className={css.fields}>
          <div className={css.full}><dt>{t("商品标题", "Product title")}</dt>
            <dd lang={strategy.language}>{listing.title}</dd></div>
          <div className={css.full}><dt>{t("五点描述", "Five bullet points")}</dt>
            <dd lang={strategy.language}><ol>{listing.bullets.map((point, i) => <li key={i}>{point}</li>)}</ol></dd></div>
          <div className={css.full}><dt>{t("商品描述", "Product description")}</dt>
            <dd lang={strategy.language}>{listing.description}</dd></div>
          <div className={css.full}><dt>{t("图片建议", "Image direction")}</dt>
            <dd lang={strategy.language}>{listing.images}</dd></div>
          <div className={css.full}><dt>{t("视频建议", "Video direction")}</dt>
            <dd lang={strategy.language}>{listing.video}</dd></div>
        </dl>
      </section>}
      {assets.length > 0 && <section className={css.related}>
        <h4>{t("关联素材", "Linked assets")} · {assets.length}</h4>
        {assets.map(a => <button key={a.id} type="button" onClick={() => w.viewAsset(a.id)}>
          {a.poster ? <img src={a.poster} alt="" /> : <Image size={20} aria-hidden />}
          <span>{a.title}</span>
          <ArrowUpRight size={15} aria-hidden />
        </button>)}
      </section>}
      {strategy.stage === "making" && !strategy.amazonBrief && <p>{t(
        "文案审核通过后可继续制作。审核入库一张图片或一条视频后，即可模拟上架。",
        "Use approved copy to create an image or video. Approve the visual to enable listing.")}</p>}
    </div>
  </Drawer>;
}

export function Listings({ w, filter, strategyId, close, stages = allStages, batch }: {
  w: Workspace; filter?: Stage; strategyId?: string; close(): void; stages?: Stage[]; batch?: string[];
}) {
  const { t } = w;
  const [stage, setStage] = useState<Stage | "batch" | undefined>(batch ? "batch" : filter);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<string>();
  useEffect(() => { setStage(batch ? "batch" : filter); }, [filter, batch]);
  const selected = w.strategies.find(item => item.id === (strategyId ?? selection));
  const selectedProduct = w.products.find(p => p.id === selected?.productId);
  const search = query.trim().toLowerCase();
  const items = w.strategies.flatMap(s => {
    if (!stages.includes(s.stage)) return [];
    const p = w.products.find(product => product.id === s.productId);
    if (!p || ![p.name, ...channelAliases(s.channel), s.market, s.sku ?? "", s.spec ?? ""].some(value => value.toLowerCase().includes(search))) return [];
    return [{ strategy: s, product: p }];
  });
  const recent = items.filter(({ strategy }) => batch?.includes(strategy.id));
  const visible = stage === "batch" ? recent : items.filter(({ strategy }) => !stage || strategy.stage === stage);
  return <section className={css.page} aria-label={t("商品上架", "Product listings")}>
    <div className={css.toolbar}>
      <div className={css.filters} role="group" aria-label={t("上架状态", "Listing status")}>
        {batch && <button type="button" aria-pressed={stage === "batch"} onClick={() => setStage("batch")}>
          {t("本次选品", "Current picks")}<span>{recent.length}</span>
        </button>}
        {[undefined, ...stages].map(value => <button type="button" key={value ?? "all"} aria-pressed={stage === value}
          onClick={() => setStage(value)}>
          {value ? stageLabel(value, t) : t("全部", "All")}
          <span>{items.filter(item => !value || item.strategy.stage === value).length}</span>
        </button>)}
      </div>
      <SearchBox value={query} change={setQuery} label={t("搜索商品、市场或平台", "Product, market or platform")} />
    </div>
    {visible.length > 0 ? <div className={css.table}>
      <div className={css.tableHead} aria-hidden>
        <span>{t("商品 / 库存", "Product / stock")}</span>
        <span>{t("市场 / 平台", "Market / platform")}</span>
        <span>{t("核心卖点", "Selling point")}</span>
        <span>{t("建议售价 / 优惠", "Price / offer")}</span>
        <span>{t("状态", "Status")}</span>
        <span>{t("操作", "Actions")}</span>
      </div>
      {visible.map(({ product: p, strategy: s }) => <div key={s.id} className={css.row}>
        <button type="button" className={css.identity} onClick={() => setSelection(s.id)}>
          <img src={p.imageUrl} alt="" loading="lazy" />
          <span><strong>{p.name}</strong>
            {s.tier && <small>{s.tier} · {tierLabel(s.tier, t)} · {s.spec}</small>}
            {(s.amazonListing || s.amazonBrief) && <small>{s.sku}{!s.tier && " · " + s.spec}</small>}
            <small>{t(`库存 ${s.stock ?? p.stock} 件`, `${s.stock ?? p.stock} in stock`)}</small>
          </span>
        </button>
        <div>{s.market}<small>{channelLabel(s.channel, t)}</small></div>
        <p className={css.point} title={s.point}>{s.point}</p>
        <div className={css.price}>{s.price}<small>{s.offer}</small></div>
        <StageBadge stage={s.stage} t={t} />
        <div className={css.actions}>
          <Action w={w} strategy={s}/>
          <button type="button" className={css.link} onClick={() => setSelection(s.id)}
            aria-label={t(`查看${p.name}上品策略详情`, `View strategy for ${p.name}`)}>
            {t("详情", "Details")}<ChevronRight size={14} aria-hidden />
          </button>
        </div>
      </div>)}
    </div> : <Empty title={t("暂无符合条件的商品", "No matching products")} t={t}
      reset={() => { setQuery(""); setStage(undefined); }} />}
    {selected && selectedProduct && <StrategyDetails key={selected.id} strategy={selected}
      product={selectedProduct} w={w} close={() => { setSelection(undefined); if (strategyId) close(); }} />}
  </section>;
}
