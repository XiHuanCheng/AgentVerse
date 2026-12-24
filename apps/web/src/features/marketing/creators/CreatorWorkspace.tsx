"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Images, RotateCcw, ChartColumn } from "lucide-react";
import { Drawer, Preview } from "../MediaPreview";
import type { Translate } from "../types";
import { rankCreators } from "./campaign";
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

export function CreatorWorkspace({ scopeKey, locale }: { scopeKey: string; locale: "en" | "zh-CN" }) {
  const key = "agentverse:marketing:creators:v1:" + scopeKey;
  const t = useMemo<Translate>(() => (zh, en) => locale === "en" ? en : zh, [locale]);
  const catalog = useMemo(() => library(scopeKey, t), [scopeKey, t]);
  const [state, set] = useState<Campaign>(() => restore(key));
  const [example, showExample] = useState(false);
  const [unsaved, mark] = useState(false);
  const [drawer, open] = useState<"product" | "reset">();
  const root = useRef<HTMLDivElement>(null);
  const { budget, goal, item, stage, round } = state;
  const offer = catalog[item];
  const asset = offer.assets.find(a => a.id === state.assetId) ?? offer.assets[0];
  const ranked = rankCreators(budget, goal, item);
  const selected = state.ids.map(id => ranked.find(c => c.id === id)!);
  const ctx = { locale, state, t, offer, asset, selected, save: set };
  const step = example || stage === "review" ? 2 : stage === "pick" ? 0 : 1;
  const close = () => open(undefined);

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
      mark(false);
    } catch {
      mark(true);
    }
  }, [key, state]);
  useEffect(() => { if (root.current) root.current.scrollTop = 0; }, [stage, example]);

  return <div className={css.root} ref={root}>
    <div className={css.canvas}>
      <div className={css.top}>
        <ol>{[t("筛选达人", "Discover"), t("建联与履约", "Outreach & delivery"), t("复盘与再投", "Review & renew")].map((title, i) =>
          <li key={title} aria-current={step === i ? "step" : undefined} data-done={i < step}>
            <span>{i < step ? <Check size={14} /> : i + 1}</span>{title}{i < 2 && <ChevronRight size={15} />}
          </li>)}</ol>
        <div className={css.row}>
          <span className={css.badge}>{t("模拟数据", "Simulation")}</span>
          {stage === "pick" && !example && <button className={css.ai} onClick={() => showExample(true)}>
            <ChartColumn size={15} />{t("查看复盘示例", "Example report")}
          </button>}
          {!example && <button className={css.link} onClick={() => open("reset")}><RotateCcw size={14} />{t("重置", "Reset")}</button>}
        </div>
      </div>
      {unsaved && <p className={css.warning} role="status">{t("浏览器存储不可用，进度仅保留至本次页面关闭。", "Storage unavailable. Progress will be lost when you leave.")}</p>}
      {!example && <section className={css.banner}>
        <button className={css.hero} onClick={() => open("product")}>
          <img alt={asset.title} src={asset.url} />
          <span>
            <small>{t("TikTok 美区", "TikTok US")}　/　{t("第 " + round + " 轮", "Round " + round)}</small>
            <strong>{offer.product.name} <b>{money(offer.price, 2)}</b></strong>
            <span className={css.link}><Images size={14} />{stage === "pick" ? t("商品与素材", "Product & assets") : asset.title}<ChevronRight size={14} /></span>
          </span>
        </button>
        <div className={css.controls}>
          <div><small>{t("投放目标", "Objective")}</small>
            {step === 0 ? <div className={css.segment}>{(["orders", "reach"] as const).map(g =>
              <button key={g} aria-pressed={g === goal} onClick={() => set(configure(state, budget, g, item, asset.id))}>
                {g === "orders" ? t("成交优先", "Orders") : t("曝光优先", "Reach")}
              </button>)}</div> : <b>{goal === "orders" ? t("成交优先", "Orders") : t("曝光优先", "Reach")}</b>}
          </div>
          <label><small>{t("固定费预算", "Fixed fees")} (USD)</small>
            {step === 0 ? <span className={css.input}>$<input type="number" min="0" max="999999" inputMode="numeric" value={budget || ""}
              placeholder="0" aria-label={t("合作预算", "Budget")}
              onChange={e => set(configure(state, Math.min(999999, Math.max(0, Math.floor(Number(e.target.value) || 0))), goal, item, asset.id))} /></span>
              : <b>{money(budget)}</b>}
          </label>
        </div>
      </section>}
      {example ? <Report ctx={ctx} example onBack={() => showExample(false)} /> : step === 0 ? <Discovery ctx={ctx} ranked={ranked} /> : step === 1 ? <Outreach ctx={ctx} key={stage + locale} /> : <Report ctx={ctx} key={locale} />}
      <footer>{t("演示环境 · 达人、回复和业绩均为虚构，不发送消息、不实际发布或扣费。", "Demo only · Fictional creators and results. No messages, posts or charges.")}</footer>
    </div>
    {drawer === "product" && <ProductDrawer ctx={ctx} catalog={catalog} close={close} />}
    {drawer === "reset" && <Drawer title={t("重置达人演示", "Reset demo")} t={t} close={close} actions={
      <button className={css.primary} onClick={() => { set(initial()); close(); }}>{t("确认重置", "Confirm reset")}</button>}>
      <p>{t("将清除本账号的达人活动和草稿，恢复为首轮 $2,000 推车案例。内容营销工作台的任务与素材会保留。", "Clear this account’s demo progress and drafts and restore the $2,000 wagon example. Studio assets and tasks are preserved.")}</p>
    </Drawer>}
  </div>;
}
