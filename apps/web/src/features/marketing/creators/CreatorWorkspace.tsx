"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Images, RotateCcw, ChartColumn } from "lucide-react";
import { Drawer as Modal, Preview } from "../MediaPreview";
import { CreatorPanel, Drawer, useProductPanel } from "./CreatorPanel";
import type { Translate } from "../types";
import { rankCreators } from "./campaign";
import { alignPairs, initialBundle, rankBundle, recommendBundle } from "./bundles";
import { BundleHero, BundlePicker } from "./BundlePicker";
import { Discovery } from "./Discovery";
import { library, type Item } from "./library";
import { Outreach } from "./Outreach";
import { Report } from "./Report";
import { money, type Context } from "./shared";
import { configure, initial, restore, type Campaign, type Catalog } from "./workflow";
import css from "./creators.module.css";

function ProductDrawer({ ctx, catalog, close }: { ctx: Context; catalog: Catalog; close: () => void }) {
  const { t, state, save } = ctx;
  const [item, change] = useState(state.item);
  const [id, choose] = useState(ctx.asset.id);
  const { assets, product } = catalog[item];
  const current = assets.find(a => a.id === id) ?? assets[0];
  const editable = state.stage === "pick";
  return <Drawer t={t} title={editable ? t("商品与素材", "Products & assets") : t("拍摄参考", "Reference image")} close={close}
    actions={editable && <button className={css.primary} onClick={() => {
      save(item === state.item ? { ...state, assetId: current.id } : configure(state, state.budget, state.goal, item, current.id));
      close();
    }}>{t("使用所选素材", "Use reference")}</button>}>
    <div className={css.stack}>
      {editable && <div className={css.segment}>{(["wagon", "throw"] as const).map(key =>
        <button key={key} aria-pressed={item === key} onClick={() => { change(key); choose(catalog[key].assets[0].id); }}>{catalog[key].product.name}</button>)}</div>}
      <h2>{product.name} · {money(catalog[item].price, 2)}</h2><p>{product.sellingPoint}</p>
      <Preview asset={current} t={t} />
      {editable && <div className={css.tabs}>{assets.map(a =>
        <button key={a.id} aria-pressed={current.id === a.id} onClick={() => choose(a.id)}>{a.title}</button>)}</div>}
      {state.item !== item && <p>{t("切换商品后将从第一轮重新推荐。", "Changing products starts a new campaign.")}</p>}
    </div>
  </Drawer>;
}

type Mode = "bundle" | "single";
type Props = { scopeKey: string; locale: "en" | "zh-CN"; defaultMode?: Mode; toolbar?: HTMLElement | null };

export function CreatorWorkspace(props: Props) {
  return <WorkspaceModes key={props.scopeKey} {...props} />;
}

function WorkspaceModes({ scopeKey, locale, toolbar, defaultMode = "bundle" }: Props) {
  const preference = "agentverse:marketing:creators:mode:" + scopeKey;
  const [mode, change] = useState<Mode>(() => {
    try {
      const saved = localStorage.getItem(preference);
      if (saved === "bundle" || saved === "single") return saved;
    } catch { /* use an in-memory session */ }
    return defaultMode;
  });
  function switchMode(next: Mode) {
    change(next);
    try { localStorage.setItem(preference, next); } catch { /* session only */ }
  }
  const root = useRef<HTMLDivElement>(null);
  const t = useMemo<Translate>(() => (zh, en) => locale === "en" ? en : zh, [locale]);
  return <CreatorPanel key={mode} t={t} toolbar={toolbar} scrollRef={root}>
    <Session scopeKey={scopeKey} locale={locale} mode={mode} switchMode={switchMode} root={root} t={t} />
  </CreatorPanel>;
}

function Session({ scopeKey, locale, mode, switchMode, root, t }: Props & {
  mode: Mode; switchMode: (next: Mode) => void; root: React.RefObject<HTMLDivElement | null>; t: Translate;
}) {
  const bundle = mode === "bundle";
  const key = (bundle ? "agentverse:marketing:creators:bundles:v1:" : "agentverse:marketing:creators:v1:") + scopeKey;
  const fresh = bundle ? initialBundle : initial;
  const catalog = useMemo(() => library(scopeKey, t), [scopeKey, t]);
  const [state, set] = useState<Campaign>(() => {
    const saved = restore(key, fresh);
    return !!saved.pairs === bundle ? saved : fresh();
  });
  const [example, showExample] = useState(false);
  const [unsaved, mark] = useState(false);
  const [reset, setReset] = useState(false);
  const { active, show, close, clear } = useProductPanel();
  const { budget, goal, item, stage, round } = state;
  const offer = catalog[item];
  const asset = offer.assets.find(a => a.id === state.assetId) ?? offer.assets[0];
  const ranked = bundle ? rankBundle(state) : rankCreators(budget, goal, item);
  const selected = state.ids.map(id => ranked.find(c => c.id === id)!);
  const ctx: Context = { locale, state, t, offer, asset, selected, catalog,
    save: next => set(alignPairs(state, next)), editPairs: show };
  const configureCampaign = (amount: number, objective: Campaign["goal"]) => set(bundle
    ? recommendBundle({ ...state, budget: amount, goal: objective })
    : configure(state, amount, objective, item, asset.id));
  const step = example || stage === "review" ? 2 : stage === "pick" ? 0 : 1;
  useEffect(() => clear?.(), [clear, stage, example, round]);

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
      mark(false);
    } catch {
      mark(true);
    }
  }, [key, state]);
  useEffect(() => { if (root.current) root.current.scrollTop = 0; }, [stage, example]);

  return <>
    <div className={css.canvas}>
      <div className={css.top}>
        <div className={css.segment}>
          <button aria-pressed={bundle} onClick={() => switchMode("bundle")}>{t("6 款均分", "Six products")}</button>
          <button aria-pressed={!bundle} onClick={() => switchMode("single")}>{t("单品活动", "Single product")}</button>
        </div>
        <ol>{[t("筛选达人", "Discover"), t("建联与履约", "Outreach & delivery"), t("复盘与再投", "Review & renew")].map((title, i) =>
          <li key={title} aria-current={step === i ? "step" : undefined} data-done={i < step}>
            <span>{i < step ? <Check size={14} /> : i + 1}</span>{title}{i < 2 && <ChevronRight size={15} />}
          </li>)}</ol>
        <div className={css.row}>
          <span className={css.badge}>{t("模拟数据", "Simulation")}</span>
          {stage === "pick" && !example && <button className={css.ai} onClick={() => showExample(true)}>
            <ChartColumn size={15} />{t("查看复盘示例", "Example report")}
          </button>}
          {!example && <button className={css.link} onClick={() => setReset(true)}><RotateCcw size={14} />{t("重置", "Reset")}</button>}
        </div>
      </div>
      {unsaved && <p className={css.warning} role="status">{t("浏览器存储不可用，进度仅保留至本次页面关闭。", "Storage unavailable. Progress will be lost when you leave.")}</p>}
      {!example && <section className={css.banner}>
        {bundle ? <BundleHero ctx={ctx} /> : <button className={css.hero} onClick={show}>
          <img alt={asset.title} src={asset.url} />
          <span>
            <small>{t("TikTok 美区", "TikTok US")}　/　{t("第 " + round + " 轮", "Round " + round)}</small>
            <strong>{offer.product.name} <b>{money(offer.price, 2)}</b></strong>
            <span className={css.link}><Images size={14} />{stage === "pick" ? t("商品与素材", "Product & assets") : asset.title}<ChevronRight size={14} /></span>
          </span>
        </button>}
        <div className={css.controls}>
          <div><small>{t("投放目标", "Objective")}</small>
            {step === 0 ? <div className={css.segment}>{(["orders", "reach"] as const).map(g =>
              <button key={g} aria-pressed={g === goal} onClick={() => configureCampaign(budget, g)}>
                {g === "orders" ? t("成交优先", "Orders") : t("曝光优先", "Reach")}
              </button>)}</div> : <b>{goal === "orders" ? t("成交优先", "Orders") : t("曝光优先", "Reach")}</b>}
          </div>
          <label><small>{t("固定费预算", "Fixed fees")} (USD)</small>
            {step === 0 ? <span className={css.input}>$<input type="number" min="0" max="999999" inputMode="numeric" value={budget || ""}
              placeholder="0" aria-label={t("合作预算", "Budget")}
              onChange={e => configureCampaign(Math.min(999999, Math.max(0, Math.floor(Number(e.target.value) || 0))), goal)} /></span>
              : <b>{money(budget)}</b>}
          </label>
        </div>
      </section>}
      {example ? <Report ctx={ctx} example onBack={() => showExample(false)} /> : step === 0 ? <Discovery ctx={ctx} ranked={ranked} /> : step === 1 ? <Outreach ctx={ctx} key={stage + locale} /> : <Report ctx={ctx} key={locale} />}
      <footer>{t("演示环境 · 达人、回复和业绩均为虚构，不发送消息、不实际发布或扣费。", "Demo only · Fictional creators and results. No messages, posts or charges.")}</footer>
    </div>
    {active && (bundle ? <BundlePicker key={[state.ids.join(), goal, budget, state.pairs?.flat().join()].join("/")} ctx={ctx} close={close} /> : <ProductDrawer ctx={ctx} catalog={catalog} close={close} />)}
    {reset && <Modal title={t("重置达人演示", "Reset demo")} t={t} close={() => setReset(false)} actions={
      <button className={css.primary} onClick={() => { set(fresh()); clear?.(); setReset(false); }}>{t("确认重置", "Confirm reset")}</button>}>
      <p>{bundle ? t("将重置本次均分活动和草稿，恢复首轮 $3,000 预算及默认分配。保留单品活动与工作台素材。", "Reset the six-product demo to its $3,000 budget and original pairs. Keep the single-product campaign and studio.") : t("将清除本账号的单品活动和草稿，恢复为首轮 $2,000 推车案例。内容营销工作台的任务与素材会保留。", "Clear this account’s demo progress and drafts and restore the $2,000 wagon example. Studio assets and tasks are preserved.")}</p>
    </Modal>}
  </>;
}
