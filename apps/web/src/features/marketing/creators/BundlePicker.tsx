import { useRef, useState, type PointerEvent } from "react";
import { ArrowLeftRight, Check, ChevronRight, GripVertical, MousePointer2, Search, Sparkles } from "lucide-react";
import { Drawer } from "./CreatorPanel";
import { skuKeys, type Pair, type Sku } from "./bundles";
import { ModelPicker } from "./ModelPicker";
import { recommendProducts, type ProductPlan } from "./productAgent";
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
      <span className={css.link}><Sparkles size={14} />{state.stage === "pick" ? t("Agent 选品 · 手动调整", "Agent picks · Edit manually") : t("查看商品分配", "View allocation")}<ChevronRight size={14} /></span>
    </span>
  </button>;
}

type Gesture = { id: number; sku: Sku; x: number; y: number; moved: boolean };
type Drag = { from: Sku; over?: Sku; x: number; y: number };

function targetAt(e: PointerEvent<HTMLButtonElement>) {
  const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("button[data-sku]");
  return target && e.currentTarget.closest("dialog")?.contains(target) ? target.dataset.sku as Sku : undefined;
}

export function BundlePicker({ ctx, close }: { ctx: Context; close: () => void }) {
  const { state, t, catalog, selected, save } = ctx;
  const original = state.pairs!;
  const editable = state.stage === "pick" && selected.length === 3;
  const decision = state.ids.join(",");
  const [automatic] = useState(() => editable ? recommendProducts(selected, catalog, state.goal, t) : undefined);
  const [plan, setPlan] = useState<ProductPlan | undefined>(() => state.productDecision === decision ? undefined : automatic);
  const [pairs, update] = useState(() => plan?.pairs ?? original);
  const [review, preview] = useState(false);
  const [from, select] = useState<Sku>();
  const [query, search] = useState("");
  const [category, filter] = useState("");
  const [drag, setDrag] = useState<Drag>();
  const gesture = useRef<Gesture>(null);
  const ignoreClick = useRef(false);
  const manual = editable && !plan && !review;
  const model = !!plan && plan !== automatic;
  const changed = pairs.filter((pair, i) => pair.some((key, j) => original[i][j] !== key)).length;
  const name = (sku: Sku) => catalog[sku].product.name;
  const matches = skuKeys.filter(sku => (!category || catalog[sku].product.category === category) &&
    name(sku).toLowerCase().includes(query.trim().toLowerCase()));

  function clearFilters() {
    search("");
    filter("");
  }
  function changeMode(next?: ProductPlan) {
    setPlan(next);
    if (next) update(next.pairs);
    select(undefined);
    clearFilters();
  }
  function swap(a: Sku, b: Sku) {
    const replace = (key: Sku) => key === a ? b : key === b ? a : key;
    setPlan(undefined);
    update(pairs.map(([x, y]): Pair => [replace(x), replace(y)]));
    select(undefined);
    clearFilters();
  }

  // WebView2 can intercept HTML drag events. Keep pointer ownership on the original
  // button, then hit-test the destination under the pointer, including its children.
  function begin(e: PointerEvent<HTMLButtonElement>, sku: Sku) {
    if (e.button !== 0 || gesture.current) return;
    ignoreClick.current = false;
    gesture.current = { id: e.pointerId, sku, x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return;
    g.moved = true;
    ignoreClick.current = true;
    const over = targetAt(e);
    setDrag({ from: g.sku, over: over === g.sku ? undefined : over, x: e.clientX, y: e.clientY });
  }
  function end(e: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    setDrag(undefined);
    if (g.moved && !cancelled) {
      const over = targetAt(e);
      if (over && over !== g.sku) swap(g.sku, over);
    }
  }

  function card(sku: Sku, index: number) {
    const { product, price } = catalog[sku];
    const content = <>
      <img draggable={false} src={product.imageUrl} alt="" />
      <span><strong>{product.name}</strong>
        <small>{index ? t("搭配", "Companion") : t("主推", "Lead")} · {money(price, 2)}</small>
        <small>{t("库存 ", "Stock ")}{product.stock}</small>
      </span>
    </>;
    if (!editable || review) return <div key={index} className={styles.product} title={product.sellingPoint}>{content}</div>;
    return <button key={index} type="button" className={styles.product} data-sku={sku}
      title={product.sellingPoint} aria-label={product.name} aria-pressed={(drag?.from ?? from) === sku}
      data-drop={drag?.over === sku} data-dim={!drag && !from && !matches.includes(sku)}
      onPointerDown={e => begin(e, sku)} onPointerMove={move} onPointerUp={e => end(e)}
      onPointerCancel={e => end(e, true)} onLostPointerCapture={e => end(e, true)}
      onClick={e => {
        if (ignoreClick.current && e.detail) { ignoreClick.current = false; return; }
        if (from) swap(from, sku);
        else { setPlan(undefined); select(sku); clearFilters(); }
      }}>
      {content}<GripVertical size={18} aria-hidden />
    </button>;
  }

  return <Drawer title={review ? t("核对商品分配", "Review allocation") : t("商品库与分配", "Products & allocation")} close={close} t={t}
    actions={editable && <>
      <button type="button" className={styles.cancel} onClick={close}>{t("取消", "Cancel")}</button>
      {review ? <>
        <button type="button" className={styles.back} onClick={() => { preview(false); if (model) changeMode(); }}>
          {t("返回编辑", "Back to editing")}
        </button>
        <button type="button" className={css.primary} onClick={() => { save({ ...state, pairs, productDecision: decision }); close(); }}>
          <Check size={16} />{t("确认分配", "Confirm allocation")}
        </button>
      </> : <button type="button" className={css.primary} disabled={!!from || !!drag} onClick={() => preview(true)}>
        {t("核对分配", "Review allocation")}<ChevronRight size={16} />
      </button>}
    </>}>
    <div className={styles.picker}>
      {!editable ? <p>{state.stage === "pick" ? t("选满 3 位达人后可以分配商品。", "Select three creators to allocate products.") : t("已生成邀约，本轮分配已锁定。", "Assignments lock after drafting invitations.")}</p>
        : review ? <div className={styles.hint} role="status">{t("6 款商品各分配一次，" + changed + " 位达人的商品有变化。确认后生效。",
          "Six unique products. Changes for " + changed + " creators. Confirm to apply.")}</div> : <>
          <div className={css.segment + " " + styles.modes}>
            <button type="button" aria-pressed={!!plan} onClick={() => changeMode(automatic)}><Sparkles size={15} />{t("Agent 智能选品", "Agent picks")}</button>
            <button type="button" aria-pressed={!plan} onClick={() => changeMode()}><MousePointer2 size={15} />{t("手动选品", "Manual selection")}</button>
          </div>
          {plan ? <div className={styles.source}>
            <small>{model ? t("工作区模型推荐 · 规则评分", "Model picks · Rule scores") : t("按场景与目标匹配 · 可直接拖动换品", "Scene and goal match · Drag to swap")}</small>
            <ModelPicker ctx={ctx} onResult={result => { if (!gesture.current) changeMode(result); }} />
          </div> : <>
            <div className={styles.filters}>
              <label className={css.search}><Search size={15} />
                <input type="search" aria-label={t("搜索商品名", "Search products")} placeholder={t("搜索商品名", "Search products")}
                  value={query} onChange={e => search(e.target.value)} />
              </label>
              <select aria-label={t("品类", "Category")} value={category} onChange={e => filter(e.target.value)}>
                <option value="">{t("全部品类", "All categories")}</option>
                <option value="home">{t("家居", "Home")}</option>
                <option value="furniture">{t("家具", "Furniture")}</option>
              </select>
              <button type="button" className={css.link} onClick={clearFilters}>{t("清空", "Clear")}</button>
            </div>
            <small className={styles.guide} role="status">{from
              ? t("已选「" + name(from) + "」，点另一款交换，再点原商品取消。", "Choose another product to swap with " + name(from) + ", or select it again to cancel.")
              : query || category ? t("匹配 " + matches.length + " 款，其他商品仍可接收拖放。", matches.length + " matches. Drop onto any product.")
              : t("拖动商品或依次点选两款交换。左侧主推，右侧搭配。", "Drag a product or select two to swap. Lead left, companion right.")}</small>
          </>}
        </>}
      {pairs.map((pair, i) => {
        const rowChanged = pair.some((sku, j) => sku !== original[i][j]);
        return <section key={i} className={styles.creator}>
          <div className={css.between}>
            {selected[i] ? <Identity row={selected[i]} t={t} /> : <h2>{t("待选达人", "Open spot")}</h2>}
            {review ? <span className={rowChanged ? styles.changed : css.muted}>{rowChanged ? t("已调整", "Changed") : t("保持原分配", "Unchanged")}</span> :
              plan ? <b className={styles.score}>{t("匹配 ", "Fit ")}{plan.scores[i]}/100</b> :
                manual && <button type="button" className={css.link} aria-label={selected[i].name + t(" 互换主次", " swap roles")}
                  onClick={() => swap(pair[0], pair[1])}><ArrowLeftRight size={14} />{t("互换主次", "Swap roles")}</button>}
          </div>
          {review && rowChanged && <small>{t("调整前", "Before")}　{original[i].map(name).join(" + ")}</small>}
          <div className={styles.pair}>{pair.map(card)}</div>
          {plan && !review && <p>{plan.reasons[i]}</p>}
        </section>;
      })}
      <small>{t("价格与库存均为模拟数据。", "Prices and stock are simulated.")}</small>
      {drag && <span className={styles.ghost} style={{ left: drag.x, top: drag.y }}>{name(drag.from)}</span>}
    </div>
  </Drawer>;
}
