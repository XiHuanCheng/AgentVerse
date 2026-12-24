import { useState } from "react";
import { ChevronRight, Images } from "lucide-react";
import { Drawer } from "../MediaPreview";
import { type Pair, type Sku } from "./bundles";
import { Identity, money, type Context } from "./shared";
import css from "./creators.module.css";
import styles from "./bundles.module.css";

export function BundleHero({ ctx }: { ctx: Context }) {
  const { t, state, catalog } = ctx;
  return <button className={css.hero} onClick={ctx.editPairs} aria-haspopup="dialog">
    <span className={styles.mosaic} aria-hidden>{state.pairs!.flat().map(key =>
      <img key={key} alt="" src={catalog[key].product.imageUrl} />)}</span>
    <span>
      <small>{t("TikTok 美区", "TikTok US")}　/　{t("第 " + state.round + " 轮", "Round " + state.round)}</small>
      <strong>{t("6 款商品 · 3 位达人", "6 products · 3 creators")}</strong>
      <span className={css.link}><Images size={14} />{t("每人 2 款 · 商品库与分配", "2 each · View allocation")}<ChevronRight size={14} /></span>
    </span>
  </button>;
}

export function BundlePicker({ ctx, close }: { ctx: Context; close: () => void }) {
  const { state, t, catalog, selected, save } = ctx;
  const [pairs, update] = useState(state.pairs!);
  const [from, select] = useState<Sku>();
  const editable = state.stage === "pick" && selected.length === 3;
  const choose = (sku: Sku) => {
    if (!from) return select(sku);
    const swap = (key: Sku) => key === from ? sku : key === sku ? from : key;
    update(pairs.map(([a, b]): Pair => [swap(a), swap(b)]));
    select(undefined);
  };
  return <Drawer title={t("商品库与分配", "Products & allocation")} close={close} t={t}
    actions={editable && <button className={css.primary} disabled={!!from}
      onClick={() => { save({ ...state, pairs }); close(); }}>{t("保存分配", "Save allocation")}</button>}>
    <div className={css.stack}>
      <p>{t("内容营销工作台商品库 5 款，另含演示推车 1 款。价格与库存为模拟数据。", "Five products from the studio catalog plus one sample wagon. Prices and inventory are simulated.")}</p>
      {editable ? <p className={styles.hint} role="status">{from
        ? t("已选「" + catalog[from].product.name + "」，点另一款交换，再点原商品取消。", "Select another product to swap with " + catalog[from].product.name + ", or tap again to cancel.")
        : t("每人两款，左侧主推，右侧搭配。依次点选两款即可互换。", "Lead on the left, companion on the right. Choose two products to swap them.")}</p>
        : <p>{state.stage === "pick" ? t("选满 3 位达人后可以调换商品。", "Select three creators to swap products.") : t("已生成邀约，本轮分配已锁定。", "Assignments lock after drafting invitations.")}</p>}
      {pairs.map((pair, i) => <section key={i}>
        {selected[i] ? <Identity row={selected[i]} t={t} /> : <h2>{t("待选达人", "Open spot")}</h2>}
        <div className={styles.pair}>{pair.map((key, index) => {
          const { product, price } = catalog[key];
          return <button key={index} type="button" aria-label={product.name} aria-pressed={from === key}
            disabled={!editable} onClick={() => choose(key)}>
            <img src={product.imageUrl} alt="" />
            <span>
              <small>{index ? t("搭配", "Companion") : t("主推", "Lead")} · {money(price, 2)}</small>
              <strong>{product.name}</strong>
              <small>{t("库存 ", "Stock ")}{product.stock}</small>
            </span>
            <span>{product.sellingPoint}</span>
          </button>;
        })}</div>
      </section>)}
    </div>
  </Drawer>;
}
