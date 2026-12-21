import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, CircleAlert, ExternalLink, FileUp, PackageSearch, PlugZap, RefreshCw } from "lucide-react";
import { createClientId } from "../../workbench/workspace-state";
import { AmazonListingEditor } from "./AmazonListingEditor";
import { amazonMoney } from "./amazonListing";
import { analyzeAmazon, amazonPayPrice } from "./amazonMatch";
import { exampleSamples, importLimit, parseAmazonImport } from "./amazonImport";
import type { AmazonBatch, AmazonListing, AmazonPick, AmazonSample, AmazonSite, AmazonSku } from "./amazonTypes";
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
  return <div className={css.source}>
    <span>{sample.title}</span>
    <small>{sample.url ? <a href={sample.url} target="_blank" rel="noreferrer">{sample.asin} <ExternalLink size={12}/></a> : sample.asin}
      {sample.price !== undefined && " · " + amazonMoney(sample.site, sample.price)}
      {sample.rating !== undefined && " · ★ " + sample.rating}
      {sample.reviewCount !== undefined && " · " + sample.reviewCount + t(" 条评价", " reviews")}
      {sample.capturedAt && " · " + new Date(sample.capturedAt).toLocaleDateString()}
    </small>
  </div>;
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
  const batch = useMemo<AmazonBatch>(() => session.batch ?? {
    samples: exampleSamples("US"), demo: true, limit: 10,
    settings: { site: "US", minMargin: 15, minProfit: 3 },
  }, [session.batch]);
  const [starting, setStarting] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [ignored, setIgnored] = useState<string[]>([]);
  const [site, setSite] = useState(batch.settings.site);
  const [limit, setLimit] = useState(batch.limit);
  const [margin, setMargin] = useState(String(batch.settings.minMargin ?? ""));
  const [profit, setProfit] = useState(String(batch.settings.minProfit ?? ""));
  const [error, setError] = useState("");
  const [group, setGroup] = useState<Group>();
  const [editing, setEditing] = useState<{ pick: AmazonPick; sku: AmazonSku }>();
  const input = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLElement>(null);
  const analysis = useMemo(() => analyzeAmazon(batch.samples, products, batch.settings, t), [batch, products, t]);

  function resetSite(next: AmazonSite) {
    if (next !== site) setProfit(defaultProfit(next));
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
  const demo = () => {
    setPreview({ samples: exampleSamples(site), rejected: 0, merged: 0, demo: true });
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
    <AmazonListingEditor {...editing} site={batch.settings.site} t={t} onBack={() => setEditing(undefined)} onConfirm={confirm}/>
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
      <p className={css.muted}>{t("竞品仅作为需求依据。价格、成本和库存均来自本机测试商品，数据保存在当前浏览器。", "Competitors are evidence only. Offers and stock use local test data. Saved in this browser.")}</p>
    </>}
    {preview && <form className={css.panel} onSubmit={e => {
      e.preventDefault();
      if (!selected.length) return;
      session.save({ samples: selected, demo: preview.demo, limit, settings: { site,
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
      <label className={css.check}><input type="checkbox" checked={!ignored.length} onChange={e => setIgnored(e.target.checked ? [] : available.map(row => row.asin))}/>
        {t("全选", "Select all")}</label>
      <div className={css.samples}>{available.map(row => <div key={row.asin} className={css.sampleRow}>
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
    {!starting && !preview && <Results t={t} batch={batch} {...analysis} group={group} setGroup={setGroup} edit={(pick, sku) => setEditing({ pick, sku })}
      revise={() => {
        setSite(batch.settings.site);
        setProfit(String(batch.settings.minProfit ?? ""));
        setMargin(String(batch.settings.minMargin ?? ""));
        setLimit(batch.limit);
        setIgnored([]);
        setPreview({ samples: batch.samples, demo: batch.demo, merged: 0, rejected: 0 });
      }}/>}
  </section>;
}

function Results({ t, batch, themes, picks, group, setGroup, edit, revise }: {
  t: Translate; batch: AmazonBatch; group?: Group; setGroup(value: Group): void;
  edit(pick: AmazonPick, sku: AmazonSku): void; revise(): void;
} & ReturnType<typeof analyzeAmazon>) {
  const { samples, settings, demo, limit } = batch;
  const tabs: [Group, string][] = [
    ["new", t("潜力新品", "New products")], ["live", t("在售优化", "Live listings")],
    ["backup", t("潜力备选", "Alternatives")], ["cost", t("待补成本", "Cost needed")],
    ["excluded", t("暂不推荐", "On hold")]
  ];
  const groups = tabs.map(([id, label]) => ({ id, label, items: picks.filter(p => p.group === id) }));
  const active = groups.find(g => g.id === group) ?? groups.find(g => g.items.length) ?? groups[0];
  const count = (key: "positive" | "negative" | "bullets") => samples.filter(s => s[key].length > 0).length;
  const incomplete = count("bullets") < samples.length || count("positive") < samples.length || count("negative") < samples.length;
  return <>
    <div className={css.market}>
      <div className={css.row}>
        <div className={css.inline}>
          <span className={css.tag}>{demo ? t("模拟竞品", "Example data") : t("插件导入", "Imported")} · {settings.site === "US" ? t("美国站", "US") : t("日本站", "Japan")} · {samples.length} {t("款", "items")}</span>
          <span className={css.muted}>{t("本机测试商品 · 利润为模拟试算", "Local test catalog · Simulated profit")}</span>
        </div>
        <button type="button" className={css.link} onClick={revise}>{t("调整样本与门槛", "Edit samples & thresholds")}</button>
      </div>
      <details>
        <summary><strong>{t("市场需求", "Market needs")} Top 10</strong>
          {themes.length > 0 && " · " + themes.slice(0, 3).map(theme => theme.name).join(t("、", ", "))}
          {incomplete && <em> · {t("资料不全，仅按已有内容分析", "Partial evidence only")}</em>}
        </summary>
        <div className={css.themes}>{themes.map((theme, i) =>
          <span key={theme.name}><b>{i + 1}</b> {theme.name} <small>{theme.mentions}/{samples.length}</small></span>)}
          {!themes.length && <p>{t("暂未识别具体卖点，可补充详情页。", "No clear themes. Add product details.")}</p>}
        </div>
        <p>{t("详情卖点", "Details")} {count("bullets")} · {t("好评", "Praise")} {count("positive")} · {t("差评", "Issues")} {count("negative")} {t("款", "items")}</p>
        <p className={css.muted}>{t("同一商品每个主题只计一次。以下是有相关内容的商品数，缺失不计为负面反馈。", "Unique products per topic. Missing evidence does not imply a negative review.")}</p>
        {themes.map(theme => <details key={theme.name} className={css.themeLine}>
          <summary>{theme.name} · {t("标题与卖点", "Claims")} {theme.claims} · {t("好评", "Praise")} {theme.positive} · {t("差评", "Issues")} {theme.negative}</summary>
          <Evidence samples={samples.filter(s => theme.asins.includes(s.asin))} t={t}/>
        </details>)}
        <details className={css.themeLine}><summary>{t("全部竞品原文", "All source text")}</summary><Evidence samples={samples} t={t}/></details>
      </details>
    </div>
    <div className={css.inline}>
      <h3>{t("自家商品推荐", "Catalog matches")} · Top {limit}</h3>
      <div className={css.tabs} role="group" aria-label={t("推荐分组", "Recommendation groups")}>
      {groups.filter(g => g.id === "new" || g.id === "live" || g.items.length).map(g =>
        <button type="button" key={g.id} aria-pressed={active.id === g.id} onClick={() => setGroup(g.id)}>
          {g.label} <span>{Math.min(limit, g.items.length)}</span>
        </button>)}
      </div>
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
  const reviewed = related.filter(s => s.positive.length || s.negative.length).length;
  const evidence = !reviewed ? t("暂无评价原文", "No review text")
    : t(`${reviewed} 款含评价原文`, `${reviewed} with review text`);
  const prices = related.flatMap(s => s.price == null ? [] : [s.price]).sort((a,b) => a - b);
  const mid = Math.floor(prices.length / 2);
  const scale = site === "US" ? 100 : 1;
  const median = prices.length % 2 ? prices[mid]
    : Math.round((Math.round(prices[mid - 1] * scale) + Math.round(prices[mid] * scale)) / 2) / scale;
  const paid = amazonPayPrice(sku.price, sku.discount, site);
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
        <span className={css.basis}>{evidence}{prices.length > 0 && t(" · 竞品标价中位数 ", " · Median price ") + cash(median)}</span>
      </summary>
      {breakdown && <p>{t("用途匹配", "Use")} {breakdown.use}/45 · {t("同类样本占比", "Share")} {breakdown.share}/15 · {t("需求匹配", "Demand fit")} {breakdown.demand}/30 · {t("差异化", "Differentiation")} {breakdown.advantage}/10</p>}
      {related.length === 1 && <p>{t("只有一款同类样本，需求匹配分减半。", "Only one matching item, demand points halved.")}</p>}
      <p>{t("自家依据", "Catalog evidence")} · {product.sellingPoint}</p>
      {prices.length > 0 && <p>{t("同类竞品标价中位数", "Median comparable price")} {cash(median)}
        {" · "}{t("有报价的样本 ", "Priced samples ")}{prices.length}/{related.length}</p>}
      {pick.advantages.length > 0 && <p>{t("差异化优势", "Differentiators")} · {pick.advantages.join(" / ")}</p>}
      {sku.cost !== undefined && <p>{t("折后价", "Offer")} {cash(paid)} − {t("模拟成本", "Cost")} {cash(sku.cost)} = {cash(sku.profit!)}</p>}
      <Evidence samples={related} t={t}/>
    </details>
  </article>;
}
