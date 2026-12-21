import { useState } from "react";
import { ArrowLeft, ArrowRight, FileText, Images, NotebookText, Video } from "lucide-react";
import type { AmazonListing, AmazonPick, AmazonSite, AmazonSku } from "./amazonTypes";
import { amazonMoney, makeAmazonListing } from "./amazonListing";
import { amazonPayPrice } from "./amazonMatch";
import type { Translate } from "./types";
import css from "./amazonListing.module.css";

type Props = {
  pick: AmazonPick;
  sku: AmazonSku;
  site: AmazonSite;
  t: Translate;
  onBack(): void;
  onConfirm(listing: AmazonListing): void;
};

export function AmazonListingEditor(props: Props) {
  const { pick, site, sku, t, onBack } = props;
  const draft = makeAmazonListing(pick.product.id, sku.spec, site);
  const current = pick.skus.find(item => item.sku === sku.sku && item.spec === sku.spec);
  if (!draft || !current?.eligible || !sku.eligible) {
    return <section className={css.editor}>
      <p role="alert">{t("当前规格无法生成上架方案，请返回核对商品和规格。",
        "This variant is unavailable. Go back and check the product and variant.")}</p>
      <button type="button" className={css.secondary} onClick={onBack}>{t("返回选品", "Back to selection")}</button>
    </section>;
  }
  // A different site or variant must never inherit the previous editor's copy.
  const identity = JSON.stringify([site, pick.product.id, current.sku, current.spec]);
  return <ListingForm key={identity} {...props} sku={current} initial={draft} />;
}

function ListingForm({ pick, sku, site, t, onBack, onConfirm, initial }: Props & { initial: AmazonListing }) {
  const [draft, setDraft] = useState(initial);
  const [leaving, setLeaving] = useState(false);
  const jp = site === "JP";
  const language = jp ? "ja" : "en";
  const siteLabel = jp ? t("亚马逊日本站", "Amazon Japan") : t("亚马逊美国站", "Amazon US");
  const money = (amount: number) => amazonMoney(site, amount);
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const valid = [draft.title, ...draft.bullets, draft.description, draft.images, draft.video].every(value => value.trim());
  const salePrice = amazonPayPrice(sku.price, sku.discount, site);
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
        <button type="button" className={css.back} aria-label={t("返回选品", "Back to selection")}
          onClick={() => changed ? setLeaving(true) : onBack()}><ArrowLeft size={17} /></button>
        <h2>{t("Amazon Listing 上架方案", "Amazon listing plan")}</h2>
        <span className={css.badge}>{jp ? t("日文", "Japanese") : t("英文", "English")}</span>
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
      <section className={css.summary}>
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
      </section>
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
        <h3><NotebookText size={16} />{t("选品依据", "Selection evidence")}</h3>
        <p>{pick.reason}</p>
        {sku.reason && sku.reason !== pick.reason && <p>{sku.reason}</p>}
      </section>
    </div>
  </section>;
}
