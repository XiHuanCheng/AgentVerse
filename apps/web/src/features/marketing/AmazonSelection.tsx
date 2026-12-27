import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, CircleAlert, ExternalLink, FileUp, PackageSearch, PlugZap, RefreshCw } from "lucide-react";
import { createClientId } from "../../workbench/workspace-state";
import { AmazonListingEditor } from "./AmazonListingEditor";
import { amazonMoney } from "./amazonListing";
import { analyzeAmazon, amazonPayPrice, amazonPriceSummary } from "./amazonMatch";
import { exampleSamples, importLimit, parseAmazonImport } from "./amazonImport";
import { hasForeignPrice, normalizeAmazonPrices } from "./amazonPricing";
import type { AmazonBatch, AmazonListing, AmazonPick, AmazonSample, AmazonSite, AmazonSku, ListingMode } from "./amazonTypes";
import type { Product, Strategy, Translate } from "./types";
import css from "./amazonSelection.module.css";

export interface AmazonSession {
  batch?: AmazonBatch;
  save(batch?: AmazonBatch): void;
  confirm(strategy: Strategy): void;
}

type Preview = ReturnType<typeof parseAmazonImport> & { demo: boolean };
type Group = AmazonPick["group"];
type Props = {
  t: Translate; products: Product[]; session: AmazonSession;
  legacy(): void; back(): void;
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

export function AmazonSelection({ t, products, session, legacy, back }: Props) {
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
  const [preview, setPreview] = useState<Preview>();
  const [ignored, setIgnored] = useState<string[]>([]);
  const [site, setSite] = useState(batch.settings.site);
  const [limit, setLimit] = useState(batch.limit);
  const [margin, setMargin] = useState(String(batch.settings.minMargin ?? ""));
  const [profit, setProfit] = useState(String(batch.settings.minProfit ?? ""));
  const [rate, setRate] = useState("");
  const [mode, setMode] = useState<ListingMode>("standard");
  const [error, setError] = useState("");
  const [group, setGroup] = useState<Group>();
  const [editing, setEditing] = useState<{ pick: AmazonPick; sku: AmazonSku }>();
  const input = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLElement>(null);
  const analysis = useMemo(() => analyzeAmazon(batch.samples, products, batch.settings, t), [batch, products, t]);

  function resetSite(next: AmazonSite) {
    if (next !== site) setProfit(defaultProfit(next));
    setRate("");
    setSite(next);
    setIgnored([]);
  }
  function load(data: unknown) {
    const result = parseAmazonImport(data);
    setPreview({ ...result, demo: false });
    resetSite(result.samples[0].site);
    setError("");
    return result.samples.length;
  }
  const invalid = t("无法导入，请使用插件导出的 JSON 文件（最多 100 款、2 MB）。", "Use a collector JSON file with up to 100 items and 2 MB.");
  async function read(file?: File) {
    if (!file) return;
    if (file.size > importLimit) return setError(invalid);
    try { load(JSON.parse((await file.text()).replace(/^\uFEFF/, ""))); }
    catch { setError(invalid); }
  }
  useEffect(() => {
    if (editing) return;
    const receive = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== location.origin || event.data?.type !== "datafoundry:amazon-selection") return;
      try {
        if (new Blob([JSON.stringify(event.data.payload)]).size > importLimit) throw new Error("LIMIT");
        const count = load(event.data.payload);
        window.postMessage({ type: "DATAFOUNDRY_AMAZON_RECEIVED", count }, location.origin);
      } catch { setError(invalid); }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [editing, invalid, site]);
  useEffect(() => {
    if (top.current) top.current.closest<HTMLElement>('[role="tabpanel"]')?.scrollTo?.(0, 0);
  }, [editing, preview, batch, starting]);

  function confirm(listing: AmazonListing) {
    if (!editing) return;
    const { pick, sku } = editing;
    const destination = batch.settings.site;
    const jp = destination === "JP";
    const salePrice = amazonMoney(destination, amazonPayPrice(sku.price, sku.discount, destination));
    const product = products.find(p => p.id === pick.product.id);
    if (!product || !sku.eligible || !pick.skus.some(row => row.sku === sku.sku)) return;
    session.confirm({
      id: createClientId("amazon-" + destination + "-" + sku.sku),
      productId: product.id, spec: sku.spec, sku: sku.sku, stock: sku.stock,
      language: jp ? "ja" : "en", market: jp ? t("日本", "Japan") : t("美国", "US"), channel: "Amazon",
      price: amazonMoney(destination, sku.price),
      offer: sku.discount ? t("优惠 ", "Discount ") + sku.discount + "% · " + salePrice : t("原价", "Regular price"),
      point: product.sellingPoint, reason: pick.reason, stage: "pending", assetIds: [], amazonListing: listing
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

  if (editing) return <section ref={top}>
    <AmazonListingEditor {...editing} site={batch.settings.site} samples={batch.samples} mode={mode}
      t={t} onBack={() => setEditing(undefined)} onConfirm={confirm}/>
  </section>;

  return <section ref={top} className={css.page} data-amazon-selection-receiver="v1">
    <header className={css.row}>
      <div className={css.inline}>
        <button type="button" aria-label={t("返回运营总览", "Back to overview")} onClick={back}><ArrowLeft size={19}/></button>
        <h2>{t("亚马逊 AI 选品", "Amazon product selection")}</h2>
      </div>
      <div className={css.inline}>
        <button type="button" className={css.secondary} onClick={legacy}>{t("多平台选品", "Other platforms")}</button>
        {!preview && <button type="button" className={css.secondary} onClick={() => { setStarting(!starting); setError(""); }}>
          <RefreshCw size={15}/>{starting ? session.batch ? t("返回上次分析", "Last results") : t("返回示例推荐", "Example results") : t("新建分析", "New analysis")}</button>}
        {!starting && !preview && chooseFile}
      </div>
    </header>
    <input hidden ref={input} type="file" accept=".json,application/json" aria-label={t("采集 JSON", "Collector JSON")}
      onChange={e => { void read(e.target.files?.[0]); e.target.value = ""; }}/>
    {error && <p role="alert" className={css.warning}><CircleAlert size={16}/>{error}</p>}
    {starting && !preview && <>
      <div className={css.intro}>
        <div className={css.intake}>
          <span className={css.tag}><PlugZap size={15}/> Chrome {t("采集助手", "collector")}</span>
          <h3>{t("从真实竞品中寻找选品机会", "Discover opportunities from Amazon")}</h3>
          <p>{t("用插件在亚马逊搜索页、榜单或详情页勾选商品，点击发送到本页。也可导入插件导出的 JSON。", "Select Amazon products in the extension and send them here, or import an exported JSON file.")}</p>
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
      <p className={css.muted}>{t("本品售价、成本和库存使用本机测试数据。选品在浏览器内完成，采纳后由所选模型生成 Listing。", "Your prices, costs and stock use local test data. Matching runs in this browser. Your chosen model writes the listing when you accept a pick.")}</p>
    </>}
    {preview && <form className={css.panel} onSubmit={e => {
      e.preventDefault();
      if (!selected.length) return;
      session.save({ samples: selected, demo: preview.demo, limit, settings: { site, usdJpy,
        minProfit: profit ? Number(profit) : undefined, minMargin: margin ? Number(margin) : undefined } });
      setStarting(false);
      setPreview(undefined);
      setGroup(undefined);
      setError("");
    }}>
      <div className={css.row}>
        <h3>{preview.demo ? t("模拟竞品预览", "Sample preview") : t("采集预览", "Import preview")} · {selected.length}/{available.length}</h3>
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
    {!starting && !preview && <Results t={t} batch={batch} {...analysis} group={group} setGroup={setGroup}
      mode={mode} setMode={setMode} edit={(pick, sku) => setEditing({ pick, sku })}
      revise={() => {
        setSite(batch.settings.site);
        setProfit(String(batch.settings.minProfit ?? ""));
        setMargin(String(batch.settings.minMargin ?? ""));
        setLimit(batch.limit);
        setIgnored([]);
        setRate(String(rawBatch.settings.usdJpy ?? ""));
        setPreview({ samples: rawBatch.samples, demo: rawBatch.demo, merged: 0, rejected: 0 });
      }}/>}
  </section>;
}

function Results({ t, batch, themes, picks, families, group, setGroup, mode, setMode, edit, revise }: {
  t: Translate; batch: AmazonBatch; group?: Group; setGroup(value: Group): void;
  mode: ListingMode; setMode(value: ListingMode): void;
  edit(pick: AmazonPick, sku: AmazonSku): void; revise(): void;
} & ReturnType<typeof analyzeAmazon>) {
  const { samples, settings, demo, limit } = batch;
  const tier = mode === "standard-qwen" ? "standard" : mode;
  const tabs: [Group, string][] = [
    ["new", t("潜力新品", "New products")], ["live", t("在售优化", "Live listings")],
    ["backup", t("潜力备选", "Alternatives")], ["cost", t("待补成本", "Cost needed")],
    ["excluded", t("暂不推荐", "On hold")]
  ];
  const groups = tabs.map(([id, label]) => ({ id, label, items: picks.filter(p => p.group === id) }));
  const active = groups.find(g => g.id === group) ?? groups.find(g => g.items.length) ?? groups[0];
  const styles = families?.length ?? samples.length;
  const count = (key: "positive" | "negative" | "bullets") => countStyles(samples, families, row => row[key].length > 0);
  const incomplete = count("bullets") < styles || count("positive") < styles || count("negative") < styles;
  const foreignCount = samples.filter(hasForeignPrice).length;
  return <>
    <div className={css.market}>
      <div className={css.row}>
        <div className={css.inline}>
          <span className={css.tag}>{demo ? t("模拟竞品", "Example data") : t("插件导入", "Imported")} · {settings.site === "US" ? t("美国站", "US") : t("日本站", "Japan")} · {styleCount(samples.length, styles, t)}</span>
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
    <div className={css.row}>
      <h3>{t("自家商品推荐", "Catalog matches")} · Top {limit}</h3>
      <div className={css.tabs} role="group" aria-label={t("推荐分组", "Recommendation groups")}>
      {groups.filter(g => g.id === "new" || g.id === "live" || g.items.length).map(g =>
        <button type="button" key={g.id} aria-pressed={active.id === g.id} onClick={() => setGroup(g.id)}>
          {g.label} <span>{Math.min(limit, g.items.length)}</span>
        </button>)}
      </div>
      <div className={css.inline}>
        <label className={css.mode}>{t("Listing 生成模式", "Listing mode")}
          <select aria-label={t("Listing 生成模式", "Listing mode")} value={tier} onChange={e => setMode(e.target.value as ListingMode)}>
            <option value="advanced">{t("高级 · 豆包", "Advanced · Doubao")}</option>
            <option value="standard">{t("标准", "Standard")}</option>
            <option value="fast">{t("快速 · DeepSeek", "Fast · DeepSeek")}</option>
          </select>
        </label>
        {tier === "standard" && <label className={css.mode}>{t("标准模型", "Standard model")}
          <select aria-label={t("标准模型", "Standard model")} value={mode} onChange={e => setMode(e.target.value as ListingMode)}>
            <option value="standard">{t("智谱 GLM-4.7-Flash · 免费", "GLM-4.7-Flash · Free")}</option>
            <option value="standard-qwen">{t("千问 Qwen3.7-Plus · 按量计费", "Qwen3.7-Plus · Metered")}</option>
          </select>
        </label>}
      </div>
      <small className={css.notice}>
        {mode === "advanced" && t("豆包 Seed 2.1 Lite 按量计费，试用额度以火山方舟账户为准。", "Doubao Seed 2.1 Lite is metered. Trial credits depend on your Volcengine Ark account. ")}
        {mode === "fast" && t("DeepSeek 按 API 规则计费。", "DeepSeek API pricing applies. ")}
        {t("采纳时将本品资料、相关竞品卖点与评价摘录发给所选模型，不发送成本或库存。", "Accepting a pick sends product details, relevant competitor features and review excerpts to the selected model. Cost and stock stay private.")}
      </small>
    </div>
    <div className={css.list}>
      {active.items.slice(0, limit).map((pick, index) =>
        <Recommendation key={pick.product.id} t={t} pick={pick} index={index} batch={batch} edit={edit}/>)}
      {!active.items.length && <p className={css.empty}>{picks.length
        ? t("本组暂无合适商品，可切换其他分组或调整筛选门槛。", "No matches in this group. Try another group or threshold.")
        : t("自家商品库没有对应款式。试试玄关地垫、浴室垫、边几等家居用品。", "No match in this catalog. Try doormats, bath mats or side tables.")}</p>}
    </div>
  </>;
}

function Recommendation({ t, pick, index, batch, edit }: {
  t: Translate; pick: AmazonPick; index: number; batch: AmazonBatch;
  edit(pick: AmazonPick, sku: AmazonSku): void;
}) {
  const [chosen, setChosen] = useState(pick.skus[0].sku);
  const [verified, setVerified] = useState(false);
  const { site } = batch.settings;
  const { product, skus, breakdown } = pick;
  const sku = skus.find(s => s.sku === chosen) ?? skus[0];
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
        <div className={css.inline}><h3>{product.name}</h3><span className={css.tag}>
          {!sku.eligible ? t("待核对规格", "Check variant") : pick.group === "live" && !sku.listed
            ? t("新增规格机会", "New variant") : pick.action}
        </span></div>
        <p>{pick.reason}</p>
        <div className={css.inline}>{skus.map(s =>
          <button type="button" key={s.sku} aria-pressed={sku.sku === s.sku} className={css.size} onClick={() => setChosen(s.sku)}>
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
        <button className={css.primary} type="button" disabled={!sku.eligible || (pick.group === "backup" && !verified)}
          onClick={() => edit(pick, sku)}>{t("采纳并制作", "Prepare listing")}<ArrowRight size={16}/></button>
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
