import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, CircleAlert, ExternalLink, FileUp, Library, PackageSearch, PlugZap, RefreshCw } from "lucide-react";
import { createClientId } from "../../workbench/workspace-state";
import { AmazonSelectionProgress } from "./AmazonSelectionProgress";
import { AmazonCollections, ArchiveNotice, receiveArchive, useAmazonArchive } from "./AmazonCollections";
import { amazonMoney, listingSamples } from "./amazonListing";
import { amazonCatalog } from "./amazonCatalog";
import { analyzeAmazon, amazonPayPrice, amazonPriceSummary } from "./amazonMatch";
import { exampleSamples, importLimit, parseAmazonImport } from "./amazonImport";
import { hasForeignPrice, normalizeAmazonPrices } from "./amazonPricing";
import type { AmazonBatch, AmazonPick, AmazonSample, AmazonSite, AmazonSku, AmazonView } from "./amazonTypes";
import { tierLabel, type Tier } from "./selection";
import type { Product, Strategy, Translate } from "./types";
import css from "./amazonSelection.module.css";

export interface AmazonSession {
  batch?: AmazonBatch;
  view?: AmazonView;
  remember?(view: AmazonView): void;
  save(batch?: AmazonBatch): void;
  confirm(strategy: Strategy): void;
}

type Preview = ReturnType<typeof parseAmazonImport> & { demo: boolean; fromLibrary?: boolean };
type Group = AmazonPick["group"];
const tiers: Tier[] = ["A", "B", "C"];

function suggestedTier(pick: AmazonPick): Tier {
  const styles = pick.families?.length ?? pick.asins.length;
  if (styles < 2 || !pick.matches.length || pick.group === "backup") return "C";
  if (pick.score >= 65 && pick.matches.length >= 2) return "A";
  return pick.score >= 65 || (pick.score >= 60 && pick.matches.length >= 2) ? "B" : "C";
}

type Review = {
  view: AmazonView;
  remember(view: AmazonView): void;
  propose(pick: AmazonPick, sku: AmazonSku, tier?: Tier): void;
  strategies?: Strategy[];
  open?(item: Strategy): void;
};
type Props = {
  t: Translate; products: Product[]; session: AmazonSession;
  resume?: boolean; strategies?: Strategy[]; open?(item: Strategy): void;
  back(): void;
};

function Source({ sample, t }: { sample: AmazonSample; t: Translate }) {
  const foreign = hasForeignPrice(sample);
  return <div className={css.source}>
    <span>{sample.title}</span>
    <small>{sample.url ? <a href={sample.url} target="_blank" rel="noreferrer">{sample.asin} <ExternalLink size={12}/></a> : sample.asin}
      {foreign && <span className={css.quote}>
        {" · "}{amazonMoney(sample.currency === "USD" ? "US" : "JP", sample.sourcePrice!)}
        {sample.price == null ? t("（未参与比价）", " (excluded from comparison)") : " ≈ " + amazonMoney(sample.site, sample.price)}
      </span>}
      {!foreign && sample.price != null && " · " + amazonMoney(sample.site, sample.price)}
      {sample.rating !== undefined && " · ★ " + sample.rating}
      {sample.reviewCount !== undefined && " · " + sample.reviewCount + t(" 条评价", " reviews")}
      {sample.capturedAt && " · " + new Date(sample.capturedAt).toLocaleDateString()}
    </small>
  </div>;
}

function countStyles(samples: AmazonSample[], families: string[][] | undefined, matches: (sample: AmazonSample) => boolean) {
  const hits = new Set(samples.filter(matches).map(sample => sample.asin));
  return families?.filter(ids => ids.some(id => hits.has(id))).length ?? hits.size;
}

function styleCount(asins: number, styles: number, t: Translate) {
  return (asins > styles ? asins + " ASIN → " : "") + styles + t(" 款", " styles");
}

function MergedStyles({ families, t }: { families?: string[][]; t: Translate }) {
  const merged = families?.filter(ids => ids.length > 1);
  if (!merged?.length) return null;
  return <details className={css.merged}>
    <summary>{t("查看同款归并", "View grouped variants")} · {merged.length} {t("组", "groups")}</summary>
    <p>{t("根据标题、评分和评价数识别疑似同款。每组只计一款，原始记录保留在下方。", "Variants are estimated from titles, ratings and review counts. Each group counts once. Source records are preserved below.")}</p>
    {merged.map(ids => <div key={ids[0]}>{ids.join(" + ")} → {t("1 款", "1 style")}</div>)}
  </details>;
}

function Evidence({ samples, t }: { samples: AmazonSample[]; t: Translate }) {
  return <div className={css.evidence}>
    {samples.map(row => <details key={row.asin}>
      <summary>{row.asin} · {row.title}</summary>
      <Source sample={row} t={t}/>
      {(["bullets", "positive", "negative"] as const).map((key, i) => row[key].length > 0 &&
        <div key={key}><strong>{[t("卖点", "Features"), t("好评", "Praise"), t("差评", "Issues")][i]}</strong>
          {row[key].map(line => <p key={line}>{line}</p>)}
        </div>)}
    </details>)}
  </div>;
}

function defaultProfit(site: AmazonSite) { return site === "US" ? "3" : "300"; }
function places(site: AmazonSite) { return site === "US" ? "0.01" : "1"; }

export function AmazonSelection({ t, products: baseProducts, session, back, resume, strategies, open }: Props) {
  const products = useMemo(() => amazonCatalog(baseProducts, t), [baseProducts, t]);
  // An unsaved example lets a first-time visitor try a real decision. Only
  // explicitly confirmed batches ever replace the last analysis in storage.
  const rawBatch = useMemo<AmazonBatch>(() => session.batch ?? {
    samples: exampleSamples("US"), demo: true, limit: 10,
    settings: { site: "US", minMargin: 15, minProfit: 3 },
  }, [session.batch]);
  const batch = useMemo(() => ({
    ...rawBatch, samples: normalizeAmazonPrices(rawBatch.samples, rawBatch.settings.usdJpy),
  }), [rawBatch]);
  const [starting, setStarting] = useState(false);
  const [receiverId] = useState(() => createClientId("amazon"));
  const [library, setLibrary] = useState(false);
  const archive = useAmazonArchive();
  const { save: saveCollection } = archive;
  const [preview, setPreview] = useState<Preview>();
  const [ignored, setIgnored] = useState<string[]>([]);
  const [site, setSite] = useState(batch.settings.site);
  const [limit, setLimit] = useState(batch.limit);
  const [margin, setMargin] = useState(String(batch.settings.minMargin ?? ""));
  const [profit, setProfit] = useState(String(batch.settings.minProfit ?? ""));
  const [rate, setRate] = useState("");
  const [scanning, setScanning] = useState(!resume);
  const finishScan = useCallback(() => setScanning(false), []);
  const [error, setError] = useState("");
  const [localView, setLocalView] = useState<AmazonView>({});
  const view = session.view ?? localView;
  const remember = session.remember ?? setLocalView;
  const input = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLElement>(null);
  const analysis = useMemo(() => analyzeAmazon(batch.samples, products, batch.settings, t), [batch, products, t]);

  function resetSite(next: AmazonSite) {
    if (next !== site) setProfit(defaultProfit(next));
    setRate("");
    setSite(next);
    setIgnored([]);
  }
  function showImport(result: ReturnType<typeof parseAmazonImport>, fromLibrary: boolean) {
    finishScan();
    setLibrary(false);
    setPreview({ ...result, demo: false, fromLibrary });
    resetSite(result.samples[0].site);
    setError("");
    if (!fromLibrary) void saveCollection(result.samples);
    return result.samples.length;
  }
  const invalid = t("无法导入，请使用插件导出的 JSON 文件（最多 100 款、2 MB）。", "Use a collector JSON file with up to 100 items and 2 MB.");
  async function read(file?: File) {
    if (!file) return;
    if (file.size > importLimit) return setError(invalid);
    try { showImport(parseAmazonImport(JSON.parse((await file.text()).replace(/^\uFEFF/, ""))), false); }
    catch { setError(invalid); }
  }
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== location.origin) return;
      if (event.data?.type === "datafoundry:amazon-archive") {
        void receiveArchive(event.data, saveCollection);
        return;
      }
      if (event.data?.type !== "datafoundry:amazon-selection") return;
      try {
        if (new Blob([JSON.stringify(event.data.payload)]).size > importLimit) throw new Error("LIMIT");
        const count = showImport(parseAmazonImport(event.data.payload), false);
        window.postMessage({ type: "DATAFOUNDRY_AMAZON_RECEIVED", count }, location.origin);
      } catch { setError(invalid); }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [invalid, site, saveCollection, finishScan]);
  useEffect(() => {
    if (top.current) top.current.closest<HTMLElement>('[role="tabpanel"]')?.scrollTo?.(0, 0);
  }, [scanning, preview, batch, starting, library]);

  function propose(pick: AmazonPick, sku: AmazonSku, tier?: Tier) {
    const destination = batch.settings.site;
    const jp = destination === "JP";
    const salePrice = amazonMoney(destination, amazonPayPrice(sku.price, sku.discount, destination));
    const { product } = pick;
    if (!sku.eligible || !pick.skus.includes(sku)) return;
    session.confirm({
      id: createClientId("amazon-" + destination + "-" + sku.sku),
      productId: product.id, spec: sku.spec, sku: sku.sku, stock: sku.stock, tier,
      language: jp ? "ja" : "en", market: jp ? t("日本", "Japan") : t("美国", "US"), channel: "Amazon",
      price: amazonMoney(destination, sku.price),
      offer: sku.discount ? t("优惠 ", "Discount ") + sku.discount + "% · " + salePrice : t("原价", "Regular price"),
      point: product.sellingPoint, reason: pick.reason, stage: "pending", assetIds: [],
      amazonBrief: { pick, sku, site: destination, samples: listingSamples(pick, batch.samples, destination) },
    });
  }

  const available = preview?.samples.filter(s => s.site === site) ?? [];
  const selected = available.filter(s => !ignored.includes(s.asin));
  const foreignCount = selected.filter(hasForeignPrice).length;
  const usdJpy = foreignCount && Number.isFinite(Number(rate)) && Number(rate) > 0 ? Number(rate) : undefined;
  const demo = () => {
    setPreview({ samples: exampleSamples(site), rejected: 0, merged: 0, demo: true });
    setRate("");
    setIgnored([]);
    setError("");
  };
  const chooseFile = <button type="button" className={css.primary} onClick={() => input.current?.click()}>
    <FileUp size={16}/>{t("导入采集文件", "Import collector file")}</button>;
  const siteSelect = <label>{t("站点", "Market")}<select value={site}
    onChange={e => {
      const next = e.target.value as AmazonSite;
      resetSite(next);
      if (preview?.demo) setPreview({ ...preview, samples: exampleSamples(next) });
    }}>
    {(["US", "JP"] as const).map(s => <option key={s} value={s} disabled={preview && !preview.demo && !preview.samples.some(x => x.site === s)}>
      {s === "US" ? t("美国站", "US") : t("日本站", "Japan")}
    </option>)}
  </select></label>;

  return <section ref={top} className={css.page} data-amazon-selection-receiver="v1" data-amazon-archive-receiver={receiverId}>
    <header className={css.row}>
      <div className={css.inline}>
        <button type="button" aria-label={library ? t("返回选品", "Back to selection") : t("返回运营总览", "Back to overview")}
          onClick={library ? () => setLibrary(false) : back}><ArrowLeft size={19}/></button>
        <h2>{library ? t("亚马逊竞品库", "Amazon competitor library") : t("亚马逊 AI 选品", "Amazon product selection")}</h2>
      </div>
      <div className={css.inline}>
        {library ? chooseFile : <>
          {!preview && <button type="button" className={css.secondary} onClick={() => { finishScan(); setStarting(!starting); setError(""); }}>
            <RefreshCw size={15}/>{starting ? session.batch ? t("返回上次分析", "Last results") : t("返回示例推荐", "Example results") : t("新建分析", "New analysis")}</button>}
          <button type="button" className={css.secondary} onClick={() => { finishScan(); setLibrary(true); setError(""); archive.dismiss(); }}>
            <Library size={16}/>{t("竞品库", "Competitor library")}</button>
          {!starting && !preview && chooseFile}
        </>}
      </div>
    </header>
    <input hidden ref={input} type="file" accept=".json,application/json" aria-label={t("采集 JSON", "Collector JSON")}
      onChange={e => { void read(e.target.files?.[0]); e.target.value = ""; }}/>
    {error && <p role="alert" className={css.warning}><CircleAlert size={16}/>{error}</p>}
    <ArchiveNotice t={t} archive={archive}/>
    {library ? <AmazonCollections t={t} archive={archive}
      local={rawBatch.demo || rawBatch.fromLibrary ? undefined : rawBatch.samples}
      reuse={result => showImport(result, true)}/> : <>
    {starting && !preview && <>
      <div className={css.intro}>
        <div className={css.intake}>
          <span className={css.tag}><PlugZap size={15}/> Chrome {t("采集助手", "collector")}</span>
          <h3>{t("从真实竞品中寻找选品机会", "Discover opportunities from Amazon")}</h3>
          <p>{t("用插件将商品发送到本页，或导入采集文件。有效竞品会自动保存到竞品库，下次可直接选用。", "Send items from the extension or import an exported file. Valid items are saved to your competitor library for reuse.")}</p>
          <div className={css.inline}>{chooseFile}
            <details className={css.help}><summary>{t("如何安装插件", "Install extension")}</summary>
              <p>{t("打开 chrome://extensions 开启开发者模式，选择「加载已解压的扩展程序」，加载项目中的 extensions/amazon-selection。直传仅支持本机网页，请只打开一个选品页。", "In chrome://extensions enable developer mode and load extensions/amazon-selection as an unpacked extension. Direct transfer requires a single local selection page.")}</p>
            </details>
          </div>
        </div>
        <aside className={css.demo}>
          <div className={css.photos}>{products.filter(p => ["entry","bath","oak"].includes(p.id)).map(p => <img key={p.id} src={p.imageUrl} alt={p.name}/>)}</div>
          <h3>{t("先试一批家居样本", "Explore home goods")}</h3>
          <p>{t("6 款模拟竞品 · 本机测试商品库", "6 example listings · Local test catalog")}</p>
          <div className={css.inline}>{siteSelect}<button type="button" onClick={demo} className={css.secondary}>
            {t("预览示例", "Preview examples")}<ArrowRight size={15}/></button></div>
        </aside>
      </div>
      <p className={css.muted}>{t("本品售价、成本和库存使用本机测试数据。选品在浏览器内完成，确认上品策略后再进入制作。", "Prices, costs and stock use local test data. Matching runs in your browser. Confirm a strategy before production.")}</p>
    </>}
    {preview && <form className={css.panel} onSubmit={e => {
      e.preventDefault();
      if (!selected.length) return;
      session.save({ samples: selected, demo: preview.demo, fromLibrary: preview.fromLibrary, limit, settings: { site, usdJpy,
        minProfit: profit ? Number(profit) : undefined, minMargin: margin ? Number(margin) : undefined } });
      setStarting(false);
      setScanning(true);
      setPreview(undefined);
      setLocalView({});
      setError("");
    }}>
      <div className={css.row}>
        <h3>{preview.demo ? t("模拟竞品预览", "Sample preview") : preview.fromLibrary
          ? t("竞品库预览", "Library preview") : t("采集预览", "Import preview")} · {selected.length}/{available.length}</h3>
        <div className={css.inline}>{siteSelect}{chooseFile}</div>
      </div>
      <p className={css.muted}>{t("仅分析当前站点勾选项。利润门槛为本机试算，留空可关闭。", "Only selected items in this market are analyzed. Leave a local profit floor blank to disable it.")}</p>
      {(preview.rejected > 0 || preview.merged > 0) && <p className={css.warning}>{t("合并重复项 ", "Merged ")}{preview.merged} · {t("忽略无效项 ", "Skipped invalid ")}{preview.rejected}</p>}
      {foreignCount > 0 && <div className={css.exchange}>
        <label>1 USD = <input type="number" aria-label={t("美元兑日元汇率", "USD to JPY exchange rate")}
          inputMode="decimal" min="0.000001" step="any" placeholder={t("手动填写", "Enter rate")}
          value={rate} onChange={e => setRate(e.target.value)}/> JPY</label>
        <small>{foreignCount} {t("条外币报价。留空时仅排除外币价格，保留卖点与评价。", "foreign quotes. Leave blank to skip their prices but keep features and reviews.")}</small>
      </div>}
      <label className={css.check}><input type="checkbox" checked={!ignored.length} onChange={e => setIgnored(e.target.checked ? [] : available.map(row => row.asin))}/>
        {t("全选", "Select all")}</label>
      <div className={css.samples}>{normalizeAmazonPrices(available, usdJpy).map(row => <div key={row.asin} className={css.sampleRow}>
        <input type="checkbox" aria-label={row.asin} checked={!ignored.includes(row.asin)}
          onChange={e => setIgnored(e.target.checked ? ignored.filter(a => a !== row.asin) : [...ignored, row.asin])}/>
        <Source sample={row} t={t}/>
        <small>{t("卖点 ", "Features ")}{row.bullets.length} · {t("好评 ", "Praise ")}{row.positive.length} · {t("差评 ", "Issues ")}{row.negative.length}</small>
      </div>)}</div>
      <div className={css.controls}>
        <label>{t("最低利润率 %", "Min. margin %")}<input type="number" min={0} max={100} step="0.01" value={margin} onChange={e => setMargin(e.target.value)}/></label>
        <label>{t("最低单件利润", "Min. profit")} {site === "US" ? "$" : "¥"}<input type="number" min={0} max={1e8} step={places(site)} value={profit} onChange={e => setProfit(e.target.value)}/></label>
        <label>{t("每榜上限", "Per list")}<select value={limit} onChange={e => setLimit(e.target.value === "10" ? 10 : 20)}><option value="10">Top 10</option><option value="20">Top 20</option></select></label>
        <button type="button" className={css.secondary} onClick={() => {
          setPreview(undefined); setError(""); setIgnored([]);
          setSite(batch.settings.site); setProfit(String(batch.settings.minProfit ?? "")); setMargin(String(batch.settings.minMargin ?? "")); setLimit(batch.limit);
        }}>{t("取消", "Cancel")}</button>
        <button type="submit" disabled={!selected.length} className={css.primary}><PackageSearch size={17}/>{t("确认并分析", "Analyze selection")}</button>
      </div>
    </form>}
    {!starting && !preview && (scanning
      ? <AmazonSelectionProgress t={t} batch={batch} picks={analysis.picks} finish={finishScan}/>
      : <Results t={t} batch={batch} {...analysis} review={{ view, remember, propose, strategies, open }}
      revise={() => {
        setSite(batch.settings.site);
        setProfit(String(batch.settings.minProfit ?? ""));
        setMargin(String(batch.settings.minMargin ?? ""));
        setLimit(batch.limit);
        setIgnored([]);
        setRate(String(rawBatch.settings.usdJpy ?? ""));
        setPreview({ samples: rawBatch.samples, demo: rawBatch.demo, fromLibrary: rawBatch.fromLibrary, merged: 0, rejected: 0 });
      }}/>)}
    </>}
  </section>;
}

function Results({ t, batch, themes, picks, families, review, revise }: {
  t: Translate; batch: AmazonBatch; review: Review; revise(): void;
} & ReturnType<typeof analyzeAmazon>) {
  const { view, remember } = review;
  const [filter, setFilter] = useState<Tier>();
  const { samples, settings, demo, limit } = batch;
  const tabs: [Group, string][] = [
    ["new", t("潜力新品", "New products")], ["live", t("在售优化", "Live listings")],
    ["backup", t("潜力备选", "Alternatives")], ["cost", t("待补成本", "Cost needed")],
    ["excluded", t("暂不推荐", "On hold")]
  ];
  const groups = tabs.map(([id, label]) => ({ id, label, items: picks.filter(p => p.group === id) }));
  const active = groups.find(g => g.id === view.group) ?? groups.find(g => g.items.length) ?? groups[0];
  const tiered = active.id === "new" || active.id === "live";
  const ranked = active.items.slice(0, limit).map((pick, index) => {
    const sku = pick.skus.find(s => s.sku === view.variants?.[pick.product.id]) ?? pick.skus[0];
    const adopted = review.strategies?.find(item => item.id === view.adopted?.[sku.sku] && item.stage !== "rejected");
    const tier = tiered ? adopted?.tier ?? view.tiers?.[pick.product.id] ?? suggestedTier(pick) : undefined;
    return { pick, index, sku, tier, adopted };
  });
  const styles = families?.length ?? samples.length;
  const count = (key: "positive" | "negative" | "bullets") => countStyles(samples, families, row => row[key].length > 0);
  const incomplete = count("bullets") < styles || count("positive") < styles || count("negative") < styles;
  const foreignCount = samples.filter(hasForeignPrice).length;
  return <>
    <div className={css.market}>
      <div className={css.row}>
        <div className={css.inline}>
          <span className={css.tag}>{demo ? t("模拟竞品", "Example data") : batch.fromLibrary
            ? t("竞品库", "Competitor library") : t("插件导入", "Imported")} · {settings.site === "US" ? t("美国站", "US") : t("日本站", "Japan")} · {styleCount(samples.length, styles, t)}</span>
          <span className={css.muted}>{t("本机测试商品 · 利润为模拟试算", "Local test catalog · Simulated profit")}</span>
        </div>
        <button type="button" className={css.link} onClick={revise}>{t("调整样本与门槛", "Edit samples & thresholds")}</button>
      </div>
      {foreignCount > 0 && <small>
        {settings.usdJpy ? t("手动汇率 ", "Manual rate ") + "1 USD = " + settings.usdJpy + " JPY"
          : foreignCount + t(" 条外币报价未参与比价，可在「调整样本与门槛」填写汇率", " foreign prices excluded. Set a rate in Edit samples & thresholds")}
        {" · "}{t("竞品比价仅供参考，不影响本品利润", "Comparison only. Does not affect your profit.")}
      </small>}
      <details>
        <summary><strong>{t("市场需求", "Market needs")} Top 10</strong>
          {themes.length > 0 && " · " + themes.slice(0, 3).map(theme => theme.name).join(t("、", ", "))}
          {incomplete && <em> · {t("资料不全，仅按已有内容分析", "Partial evidence only")}</em>}
        </summary>
        <div className={css.themes}>{themes.map((theme, i) =>
          <span key={theme.name}><b>{i + 1}</b> {theme.name} <small>{theme.mentions}/{styles}</small></span>)}
          {!themes.length && <p>{t("暂未识别具体卖点，可补充详情页。", "No clear themes. Add product details.")}</p>}
        </div>
        <p>{t("详情卖点", "Details")} {count("bullets")} · {t("好评", "Praise")} {count("positive")} · {t("差评", "Issues")} {count("negative")} {t("款", "items")}</p>
        <p className={css.muted}>{t("同一款式每个主题只计一次。缺失评价不计为负面反馈。", "Each style counts once per topic. Missing evidence does not imply a negative review.")}</p>
        <MergedStyles families={families} t={t}/>
        {themes.map(theme => <details key={theme.name} className={css.themeLine}>
          <summary>{theme.name} · {t("标题与卖点", "Claims")} {theme.claims} · {t("好评", "Praise")} {theme.positive} · {t("差评", "Issues")} {theme.negative}</summary>
          <Evidence samples={samples.filter(s => theme.asins.includes(s.asin))} t={t}/>
        </details>)}
        <details className={css.themeLine}><summary>{t("全部竞品原文", "All source text")}</summary><Evidence samples={samples} t={t}/></details>
      </details>
    </div>
    <div className={css.ranking}>
      <h3>{t("自家商品推荐", "Catalog matches")} · Top {limit}</h3>
      <div className={css.tabs} role="group" aria-label={t("推荐分组", "Recommendation groups")}>
      {groups.filter(g => g.id === "new" || g.id === "live" || g.items.length).map(g =>
        <button type="button" key={g.id} aria-pressed={active.id === g.id} onClick={() => {
          setFilter(undefined);
          remember({ ...view, group: g.id });
        }}>
          {g.label} <span>{Math.min(limit, g.items.length)}</span>
        </button>)}
      </div>
    </div>
    <div className={css.list}>
      {tiered && ranked.length > 0 && <div className={css.tiers} role="group" aria-label={t("按层级筛选", "Filter by tier")}>
        <button type="button" aria-pressed={!filter} onClick={() => setFilter(undefined)}>{t("全部", "All")} {ranked.length}</button>
        {tiers.map(value => {
          const size = ranked.filter(item => item.tier === value).length;
          return <button type="button" key={value} disabled={!size} aria-pressed={filter === value}
            onClick={() => setFilter(value)}>{value} {tierLabel(value, t)} {size}</button>;
        })}
      </div>}
      {ranked.filter(item => !filter || item.tier === filter).map(item =>
        <Recommendation key={item.pick.product.id} t={t} {...item} batch={batch} review={review} clear={() => setFilter(undefined)}/>)}
      {!active.items.length && <p className={css.empty}>{picks.length
        ? t("本组暂无合适商品，可切换其他分组或调整筛选门槛。", "No matches in this group. Try another group or threshold.")
        : t("自家商品库没有对应款式。试试玄关地垫、浴室垫、边几等家居用品。", "No match in this catalog. Try doormats, bath mats or side tables.")}</p>}
    </div>
  </>;
}

function Recommendation({ t, pick, index, batch, review, sku, tier, adopted, clear }: {
  t: Translate; pick: AmazonPick; index: number; batch: AmazonBatch; review: Review;
  sku: AmazonSku; tier?: Tier; adopted?: Strategy; clear(): void;
}) {
  const { view, remember, propose, open } = review;
  const [verified, setVerified] = useState(false);
  const { site } = batch.settings;
  const { product, skus, breakdown } = pick;
  const cash = (n: number) => amazonMoney(site, n);
  const related = batch.samples.filter(s => pick.asins.includes(s.asin));
  const reviewed = countStyles(related, pick.families, row => row.positive.length + row.negative.length > 0);
  const evidence = !reviewed ? t("暂无评价原文", "No review text")
    : t(`${reviewed} 款含评价原文`, `${reviewed} with review text`);
  const { median, priced, total } = amazonPriceSummary(related, pick.families);
  const paid = amazonPayPrice(sku.price, sku.discount, site);
  const delta = median ? Math.round((paid - median) / median * 1000) / 10 : undefined;
  const difference = delta == null ? "" : delta === 0 ? t("到手价持平", "Same offer price")
    : (delta > 0 ? t("到手价高 ", "Offer higher by ") : t("到手价低 ", "Offer lower by ")) + Math.abs(delta).toFixed(1) + "%";
  return <article className={css.card}>
    <div className={css.product}>
      <div className={css.image}><img src={product.imageUrl} alt={product.name}/><b>#{index + 1}</b></div>
      <div className={css.info}>
        <div className={css.inline}><h3>{product.name}</h3>
          {tier && <select className={css.tier} data-tier={tier} aria-label={t("确认层级 ", "Confirm tier ") + sku.sku}
            value={tier} disabled={!!adopted || !sku.eligible} onChange={e => {
              clear();
              remember({ ...view, tiers: { ...view.tiers, [product.id]: e.target.value as Tier } });
            }}>
            {tiers.map(value => <option key={value} value={value}>{value} {tierLabel(value, t)}</option>)}
          </select>}
          <span className={css.tag}>
          {!sku.eligible ? t("待核对规格", "Check variant") : pick.group === "live" && !sku.listed
            ? t("新增规格机会", "New variant") : tier === "C" ? t("跟踪需求", "Monitor demand")
            : pick.group === "new" && tier === "A" ? t("优先上架", "Prioritize launch")
            : pick.group === "new" && tier === "B" ? t("小批试卖", "Small trial") : pick.action}
        </span></div>
        <p>{pick.reason}</p>
        <div className={css.inline}>{skus.map(s =>
          <button type="button" key={s.sku} aria-pressed={sku.sku === s.sku} className={css.size} onClick={() => {
            clear();
            remember({ ...view, variants: { ...view.variants, [product.id]: s.sku } });
          }}>
            {s.spec}{s.listed && t(" · 在售", " · Live")}{!s.eligible && (s.cost === undefined ? t(" · 待补成本", " · Need cost") : t(" · 未达标", " · Ineligible"))}
          </button>)}</div>
        <small>{sku.sku} · {t("库存 ", "Stock ")}{sku.stock} · {sku.reason}</small>
      </div>
      <div className={css.offer}>
        <strong>{cash(paid)} {sku.discount > 0 && <del>{cash(sku.price)}</del>}</strong>
        <small>{sku.profit == null ? t("利润待核实", "Profit unknown")
          : t("单件利润 ", "Unit profit ") + cash(sku.profit) + " · " + sku.margin?.toFixed(1) + "%"}</small>
        {pick.group === "backup" && <label className={css.check}>
          <input type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)}/>{t("我已核对用途", "Use verified")}</label>}
        {adopted && open ? <button className={css.secondary} type="button" onClick={() => open(adopted)}>
          {adopted.stage === "pending" ? t("查看上品策略", "Review strategy") : adopted.amazonBrief
            ? t("继续制作", "Continue") : t("查看制作详情", "View production")}<ArrowRight size={16}/></button>
          : <button className={css.primary} type="button" disabled={!sku.eligible || (pick.group === "backup" && !verified)}
            onClick={() => propose(pick, sku, tier)}>{t("采纳到上品策略", "Review strategy")}<ArrowRight size={16}/></button>}
      </div>
    </div>
    <details className={css.detail}>
      <summary><ChevronDown size={16}/>{t("查看评分与依据", "Score & evidence")} · {pick.score}/100
        <span className={css.basis}>
          {pick.families && styleCount(related.length, total, t) + " · "}{evidence}
          {median != null && t(" · 竞品标价中位数 ", " · Median price ") + cash(median) + " · " + difference}
        </span>
      </summary>
      {breakdown && <p>{t("用途匹配", "Use")} {breakdown.use}/45 · {t("同类样本占比", "Share")} {breakdown.share}/15 · {t("需求匹配", "Demand fit")} {breakdown.demand}/30 · {t("差异化", "Differentiation")} {breakdown.advantage}/10</p>}
      {tier && <p>{t("建议层级 ", "Suggested tier ")}{suggestedTier(pick)} · {t(
        "至少两款同类样本。65 分起，命中两项需求可主推，命中一项可测试。60–64 分且命中两项也可测试。其余先观察。",
        "With two comparable styles, 65+ points and two matching needs qualify for promotion. Test with 65+ and one match or 60+ and two matches. Otherwise watch.")}</p>}
      {total === 1 && <p>{t("只有一款同类样本，需求匹配分减半。", "Only one matching item, demand points halved.")}</p>}
      <p>{t("自家依据", "Catalog evidence")} · {product.sellingPoint}</p>
      {median != null && <div className={css.comparison}>
        <div>{t("本品到手价", "Your offer")} <b>{cash(paid)}</b></div>
        <div>{t("竞品标价中位数", "Median price")} <b>{cash(median)}</b> ({priced}/{total} {t("款可比", "styles priced")})</div>
        <b>{difference}</b>
        <small>{pick.families && t("同款先取中位价，再按款比较。", "One median price per style. ")}
          {t("比价仅供参考，不影响本品利润。", "Comparison only. Does not affect your profit.")}</small>
      </div>}
      {pick.advantages.length > 0 && <p>{t("差异化优势", "Differentiators")} · {pick.advantages.join(" / ")}</p>}
      {sku.cost !== undefined && <p>{t("折后价", "Offer")} {cash(paid)} − {t("模拟成本", "Cost")} {cash(sku.cost)} = {cash(sku.profit!)}</p>}
      <MergedStyles families={pick.families} t={t}/>
      <Evidence samples={related} t={t}/>
    </details>
  </article>;
}
