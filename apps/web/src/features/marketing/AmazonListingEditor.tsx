import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, FileText, Images, NotebookText, Sparkles, Video } from "lucide-react";
import type { AmazonListing, AmazonPick, AmazonSample, AmazonSite, AmazonSku, GeneratedListing, ListingMode } from "./amazonTypes";
import { amazonMoney, listingInput, reviewSource } from "./amazonListing";
import { requestAmazonListing } from "./amazonListingClient";
import { amazonPayPrice } from "./amazonMatch";
import type { Translate } from "./types";
import css from "./amazonListing.module.css";

type Props = {
  pick: AmazonPick;
  sku: AmazonSku;
  site: AmazonSite;
  mode: ListingMode;
  samples: AmazonSample[];
  t: Translate;
  onBack(): void;
  onConfirm(listing: AmazonListing): void;
};

type ProductionProps = Omit<Props, "mode">;

function currentVariant({ pick, sku }: ProductionProps) {
  return sku.eligible && pick.skus.find(item => item.sku === sku.sku && item.spec === sku.spec && item.eligible);
}

function unavailable({ t, onBack }: ProductionProps) {
  return <section className={css.editor}>
    <p role="alert">{t("当前规格无法生成上架方案，请返回核对商品和规格。",
      "This variant is unavailable. Go back and check the product and variant.")}</p>
    <button type="button" className={css.secondary} onClick={onBack}>{t("返回", "Back")}</button>
  </section>;
}

function scopeText({ market }: ReturnType<typeof listingInput>, t: Translate) {
  const count = (key: "bullets" | "positive" | "negative") =>
    market.reduce((total, row) => total + row[key].length, 0);
  return t(`本次参考 ${market.length} 款竞品 · 卖点 ${count("bullets")} · 好评 ${count("positive")} · 差评 ${count("negative")}`,
    `${market.length} styles · ${count("bullets")} claims · ${count("positive")} positive · ${count("negative")} negative`);
}

export function AmazonListingProduction(props: ProductionProps) {
  const { pick, site } = props;
  const sku = currentVariant(props);
  if (!sku) return unavailable(props);
  // Opening a different product or variant always requires a fresh click to generate.
  const identity = JSON.stringify([site, pick.product.id, sku.sku, sku.spec]);
  return <ProductionSetup key={identity} {...props} sku={sku} />;
}

function ProductionSetup(props: ProductionProps) {
  const { pick, sku, samples, site, t, onBack } = props;
  const [mode, setMode] = useState<ListingMode>("standard");
  const tier = mode === "standard-qwen" ? "standard" : mode;
  const [editing, setEditing] = useState(false);
  if (editing) return <AmazonListingEditor {...props} mode={mode} onBack={() => setEditing(false)} />;
  const input = listingInput(pick, sku, samples, site, mode, t("zh", "en") === "zh" ? "zh" : "en");
  return <section className={css.editor}>
    <header className={css.heading}>
      <button type="button" className={css.back} aria-label={t("返回制作列表", "Back to production")} onClick={onBack}>
        <ArrowLeft size={17} />
      </button>
      <h2>{t("制作 Amazon Listing", "Create Amazon listing")}</h2>
      <span className={css.model}>{t("策略已确认", "Strategy confirmed")}</span>
    </header>
    <div className={css.setup}>
      <ProductSummary {...props} />
      <section className={css.settings}>
        <h3><NotebookText size={17} />{t("核心卖点", "Key selling point")}</h3>
        <p>{input.product.sellingPoint}</p>
        <p className={css.references}>{scopeText(input, t)}</p>
        <label className={css.mode}>{t("Listing 生成模式", "Listing mode")}
          <select aria-label={t("Listing 生成模式", "Listing mode")} value={tier}
            onChange={e => setMode(e.target.value as ListingMode)}>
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
        {mode === "advanced" && <p className={css.source}>{t("豆包 Seed 2.1 Lite 按量计费，试用额度以火山方舟账户为准。", "Doubao Seed 2.1 Lite is metered. Trial credits depend on your Volcengine Ark account.")}</p>}
        {mode === "fast" && <p className={css.source}>{t("DeepSeek 按 API 规则计费。", "DeepSeek API pricing applies.")}</p>}
        <p className={css.source}>{t("点击生成后将本品资料、相关竞品标题、卖点和评价摘录发送给所选模型。成本与库存仅留在本机。",
          "Generating sends product details, competitor titles, claims and review excerpts to the selected model. Cost and stock stay local.")}</p>
        <button type="button" className={css.confirm} onClick={() => setEditing(true)}>
          <Sparkles size={16} />{t("生成 Listing", "Generate listing")}
        </button>
      </section>
    </div>
  </section>;
}

export function AmazonListingEditor(props: Props) {
  const { pick, site } = props;
  const current = currentVariant(props);
  if (!current) return unavailable(props);
  // A different site or variant must never inherit the previous editor's copy.
  const identity = JSON.stringify([site, pick.product.id, current.sku, current.spec, props.mode]);
  return <GenerateDraft key={identity} {...props} sku={current} />;
}

function GenerateDraft(props: Props) {
  const { pick, sku, samples, site, mode, t, onBack } = props;
  const [input] = useState(() => listingInput(pick, sku, samples, site, mode, t("zh", "en") === "zh" ? "zh" : "en"));
  const [attempt, retry] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<GeneratedListing>();
  const scope = scopeText(input, t);
  useEffect(() => {
    const request = new AbortController();
    let active = true;
    const timer = setTimeout(() => request.abort(), mode === "fast" ? 125_000 : 185_000);
    // Defer past React's development-only effect cleanup to avoid duplicate paid requests.
    queueMicrotask(async () => {
      if (!active) return;
      try {
        const next = await requestAmazonListing(input, request.signal);
        if (active) setResult(next);
      } catch (cause) {
        if (active) setError(!request.signal.aborted && cause instanceof Error ? cause.message : "timeout");
      } finally {
        clearTimeout(timer);
      }
    });
    return () => { active = false; clearTimeout(timer); request.abort(); };
  }, [input, attempt, mode]);

  if (result) return <ListingForm {...props} result={result} scope={scope} />;
  const provider = {
    advanced: t("豆包 Seed 2.1 Lite", "Doubao Seed 2.1 Lite"),
    standard: t("智谱免费版", "GLM Free"),
    "standard-qwen": t("百炼千问", "Qwen"),
    fast: "DeepSeek"
  }[mode];
  return <section className={css.editor}>
    <div className={css.pending} aria-busy={!error}>
      <h3><FileText size={18} />{pick.product.name} · {sku.spec} · {provider}</h3>
      <p>{scope}</p>
      {error ? <p role="alert">{error === "timeout" ? t("生成超时，请重试。", "Request timed out. Please retry.") : error}</p>
        : <><progress aria-label={t("生成中", "Generating")} />
          <p role="status">{t("正在比对买家反馈和本品资料，撰写 Listing…", "Comparing reviews with product facts and drafting your listing…")}</p></>}
      <div className={css.actions}>
        <button type="button" className={css.secondary} onClick={onBack}>{t("返回制作设置", "Back to setup")}</button>
        {error && <button type="button" className={css.confirm} onClick={() => { setError(""); retry(n => n + 1); }}>{t("重新生成", "Retry")}</button>}
      </div>
    </div>
  </section>;
}

function ProductSummary({ pick, sku, site, t }: Pick<Props, "pick" | "sku" | "site" | "t">) {
  const jp = site === "JP";
  const siteLabel = jp ? t("亚马逊日本站", "Amazon Japan") : t("亚马逊美国站", "Amazon US");
  const money = (amount: number) => amazonMoney(site, amount);
  const salePrice = amazonPayPrice(sku.price, sku.discount, site);
  return <section className={css.summary}>
    <div className={css.item}>
      <img src={pick.product.imageUrl} alt={pick.product.name} />
      <div>
        <p className={css.market}>{siteLabel} · {jp ? "JPY" : "USD"}</p>
        <h3>{pick.product.name}</h3>
        <p>{sku.spec} · {t("库存", "Stock")} {sku.stock}</p>
        <p>SKU {sku.sku}</p>
      </div>
    </div>
    <dl className={css.prices}>
      <div><dt>{t("原价", "List price")}</dt><dd>{money(sku.price)}</dd></div>
      <div><dt>{t("优惠", "Discount")}</dt><dd>{sku.discount ? t(`减 ${sku.discount}%`, `${sku.discount}% off`) : t("无优惠", "None")}</dd></div>
      <div><dt>{t("预计成交价", "Sale price")}</dt><dd>{money(salePrice)}</dd></div>
      <div><dt>{t("单件利润", "Profit per unit")}</dt>
        <dd>{sku.profit == null ? "—" : money(sku.profit)}{sku.margin != null && <small> · {sku.margin.toFixed(1)}%</small>}</dd>
      </div>
    </dl>
    <p className={css.source}>{t("商品、价格与库存来自本机模拟商品库。", "Product data, prices and stock come from the local demo catalog.")}</p>
  </section>;
}

function ListingForm({ pick, sku, site, samples, t, onBack, onConfirm, result, scope }: Props & { result: GeneratedListing; scope: string }) {
  const initial = result.listing;
  const [draft, setDraft] = useState(initial);
  const [leaving, setLeaving] = useState(false);
  const jp = site === "JP";
  const language = jp ? "ja" : "en";
  const tier = result.mode === "advanced" ? t("高级", "Advanced")
    : result.mode === "fast" ? t("快速", "Fast") : t("标准", "Standard");
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const valid = [draft.title, ...draft.bullets, draft.description, draft.images, draft.video].every(value => value.trim());
  function edit(changes: Partial<AmazonListing>) {
    setLeaving(false);
    setDraft(current => ({ ...current, ...changes }));
  }
  function field(key: Exclude<keyof AmazonListing, "bullets">, label: string, rows: number) {
    return <label className={css.field}>
      <span>{key === "images" && <Images size={15} />}{key === "video" && <Video size={15} />}{label}</span>
      <textarea required rows={rows} lang={language} value={draft[key]}
        aria-invalid={!draft[key].trim()} onChange={e => edit({ [key]: e.target.value })} />
    </label>;
  }
  function confirm() {
    if (!valid) return;
    onConfirm({
      title: draft.title.trim(), bullets: draft.bullets.map(line => line.trim()),
      description: draft.description.trim(), images: draft.images.trim(), video: draft.video.trim(),
    });
  }
  return <section className={css.editor} aria-label={t("亚马逊上架方案", "Amazon listing plan")}>
    <header className={css.head}>
      <div className={css.heading}>
        <button type="button" className={css.back} aria-label={t("返回制作设置", "Back to setup")}
          onClick={() => changed ? setLeaving(true) : onBack()}><ArrowLeft size={17} /></button>
        <h2>{t("Amazon Listing 上架方案", "Amazon listing plan")}</h2>
        <span className={css.badge}>{jp ? t("日文", "Japanese") : t("英文", "English")}</span>
        <span className={css.model}>{tier} · {result.model}</span>
      </div>
      {leaving ? <div className={css.actions}>
        <button type="button" className={css.secondary} onClick={() => setLeaving(false)}>{t("继续编辑", "Keep editing")}</button>
        <button type="button" className={css.discard} onClick={onBack}>{t("放弃修改并返回", "Discard changes and go back")}</button>
      </div> : <div className={css.actions}>
        {!valid && <span role="status">{t("请补齐标红的内容", "Complete the highlighted fields")}</span>}
        <button type="button" className={css.confirm} disabled={!valid} onClick={confirm}>
          {t("确认并交给创作中心", "Confirm and open Studio")}<ArrowRight size={15} />
        </button>
      </div>}
    </header>
    <div className={css.layout}>
      <ProductSummary pick={pick} sku={sku} site={site} t={t} />
      <section className={css.copy}>
        <h3><FileText size={17} />{t("商品文案", "Listing copy")}</h3>
        {field("title", t("商品标题", "Product title"), 1)}
        <fieldset className={css.points}>
          <legend>{t("五点描述", "Five bullet points")}</legend>
          {draft.bullets.map((line, index) => <label key={index}>
            <span aria-hidden="true">{index + 1}</span>
            <textarea rows={1} required aria-label={t(`第 ${index + 1} 条卖点`, `Bullet point ${index + 1}`)}
              aria-invalid={!line.trim()} lang={language} value={line}
              onChange={e => edit({ bullets: draft.bullets.map((value, i) => i === index ? e.target.value : value) })} />
          </label>)}
        </fieldset>
        {field("description", t("商品描述", "Product description"), 3)}
      </section>
      <section className={css.visuals}>
        {field("images", t("图片建议", "Image direction"), 3)}
        {field("video", t("视频建议", "Video direction"), 3)}
      </section>
      <section className={css.evidence}>
        <h3><NotebookText size={16} />{t("文案生成依据", "Why this draft")}</h3>
        <p className={css.scope}>{scope}</p>
        <p><strong>{t("卖点取舍", "Positioning")}</strong> {result.evidence.focus}</p>
        <p><strong>{t("买家反馈", "Buyer feedback")}</strong> {result.evidence.review}</p>
        {(result.sources?.positive || result.sources?.negative) && <details className={css.quotes}>
          <summary>{t("核对引用的评价原文", "Check original review excerpts")}</summary>
          {(["positive", "negative"] as const).map(key => {
            const quote = result.sources?.[key];
            if (!quote) return null;
            const source = reviewSource(samples, pick, site, key, quote);
            return <blockquote key={key}>
              <strong>{key === "positive" ? t("好评", "Positive") : t("差评", "Negative")}</strong>{source}
              <p>{quote}</p>
            </blockquote>;
          })}
        </details>}
        <p className={css.verify}><strong>{t("上架前核实", "Verify before publishing")}</strong> {result.evidence.verify}</p>
        <h3>{t("选品依据", "Selection evidence")}</h3>
        <p>{pick.reason}</p>
        {sku.reason && sku.reason !== pick.reason && <p>{sku.reason}</p>}
      </section>
    </div>
  </section>;
}
