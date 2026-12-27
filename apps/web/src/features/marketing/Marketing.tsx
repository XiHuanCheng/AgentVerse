"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createClientId } from "../../workbench/workspace-state";
import { ArrowLeft, CheckCircle2, Server, X } from "lucide-react";
import { ListingFlow, type ListingStep } from "./ListingFlow";
import { Assets } from "./Assets";
import { PosterWorkspace } from "./PosterWorkspace";
import { Studio } from "./Studio";
import { Tasks } from "./Tasks";
import { Alerts } from "./Alerts";
import { Overview } from "./Overview";
import { currentBoard, makeDraft, readyForVideo } from "./draft";
import { channelLabel } from "./data";
import * as demo from "./service";
import type { Draft, Stage, Status, Tab, Translate, Workspace } from "./types";
import css from "./marketing.module.css";

export type Route =
  | { tab: "tasks"; id?: string; filter?: Status | "active" }
  | { tab: "listings"; id?: string; filter?: Stage; step?: ListingStep; batch?: string[]; analyze?: boolean; productionId?: string }
  | { tab: "alerts"; id?: string; filter?: "active" }
  | { tab: "overview" | "studio" | "assets"; id?: string };

export function Marketing({ scopeKey, locale }: { scopeKey: string; locale: "zh-CN" | "en" }) {
  const t = useMemo<Translate>(() => (zh, en) => locale === "en" ? en : zh, [locale]);
  const key = demo.storageKey(scopeKey);
  const modeKey = "agentverse:marketing:posters:" + scopeKey;
  const [posters, setPosters] = useState(() => {
    try { return sessionStorage.getItem(modeKey) === "open"; } catch { return false; }
  });
  const [posterDraft, setPosterDraft] = useState<Draft>();
  function switchMode(open: boolean, draft?: Draft) {
    setPosterDraft(draft);
    setPosters(open);
    try {
      if (open) sessionStorage.setItem(modeKey, "open");
      else sessionStorage.removeItem(modeKey);
    } catch { /* Navigation still works without tab storage. */ }
  }
  const [state, update] = useState(() => demo.loadDemo(key, t));
  const [unavailable, setUnavailable] = useState(false);
  const [route, go] = useState<Route>({ tab: "overview" });
  const submitting = useRef(false);
  const step = route.tab === "listings" ? route.step ?? "pick" : undefined;
  const confirmReset = useRef<HTMLDialogElement>(null);
  const [notice, notify] = useState("");
  const [now, setNow] = useState(Date.now);
  const id = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const data = useMemo(() => demo.present(state, t), [state, t]);
  const { products, strategies, alerts } = data;
  const tasks = data.tasks.map(task => ({ ...task, ...demo.progress(task, now) }));
  const active = tasks.filter(task => task.status === "queued" || task.status === "running").length;
  const pending = alerts.filter(a => a.status !== "resolved").length;

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch { setUnavailable(true); }
  }, [state, key]);
  useEffect(() => {
    if (!active || posters) return;
    const timer = window.setInterval(() => setNow(Date.now()), 400);
    return () => window.clearInterval(timer);
  }, [active, posters]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => notify(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => { if (viewport.current) viewport.current.scrollTop = 0; }, [route.tab, step, posters,
    route.tab === "listings" && route.productionId]);
  useEffect(() => { submitting.current = false; }, [route]);

  function create(input: Partial<Draft>) {
    const product = products.find(p => p.id === input.productId) ?? products[0];
    const draft = makeDraft(product, input, t);
    if (draft.kind === "video") {
      draft.boardId = currentBoard(draft) ? createClientId("board") : undefined;
      draft.shots = draft.shots.map(shot => ({ ...shot, reviewed: false }));
    }
    update(s => ({ ...s, draft }));
    go({ tab: "studio" });
  }
  function followUp(alertId: string, resolve: boolean) {
    const alert = alerts.find(a => a.id === alertId)!;
    const strategy = strategies.find(s => s.id === alert.strategyId)!;
    update(s => demo.followUp(s, strategy, alert, resolve));
    if (resolve) {
      notify(t("预警已处理", "Alert resolved"));
      return;
    }
    const kind = alert.type === "compliance" || alert.type === "stock" ? "copy" : alert.type === "conversion" ? "video" : "image";
    create({ productId: strategy.productId, channel: strategy.channel, language: strategy.language, kind,
      strategyId: strategy.id, alertId, prompt: alert.advice + " " + strategy.point });
  }
  function run(draft: Draft, redoId?: string, regeneratedFrom?: string) {
    if (submitting.current) return;
    if (draft.kind === "video" && !readyForVideo(draft)) {
      create({ ...draft, redoId });
      notify(t("请先生成并审核分镜", "Generate and review the shots first"));
      return;
    }
    submitting.current = true;
    const taskId = redoId ?? createClientId("marketing");
    const time = Date.now();
    setNow(time);
    update(s => demo.enqueue(s, draft, taskId, time, regeneratedFrom));
    go({ tab: "tasks", id: taskId });
  }
  const w: Workspace = {
    ...data, t, tasks, favorites: state.favorites, draft: state.draft ?? makeDraft(products[0], { kind: "copy" }, t),
    feedback: state.feedback,
    rate: (key, vote) => update(s => demo.rate(s, key, vote)),
    setDraft: draft => update(s => ({ ...s, draft })),
    create,
    submit: draft => run(draft, draft.redoId),
    viewAsset: assetId => go({ tab: "assets", id: assetId }),
    favorite: assetId => update(s => ({ ...s, favorites: s.favorites.includes(assetId)
      ? s.favorites.filter(item => item !== assetId) : [...s.favorites, assetId] })),
    review(taskId) {
      const time = Date.now();
      update(s => demo.approve(s, taskId, time));
      notify(t("审核通过，已保存到素材库", "Approved and saved to the library"));
    },
    redo(taskId) {
      const job = tasks.find(task => task.id === taskId);
      if (!job || job.retries >= 3) return;
      if (job.status === "failed") return create({ ...job.draft, redoId: taskId });
      const plan = demo.regeneration(state, taskId, true, Date.now());
      if (plan?.mode === "edit") create(plan.draft);
    },
    regenerate(taskId, edit) {
      const plan = demo.regeneration(state, taskId, edit, Date.now());
      if (!plan) return;
      if (plan.mode === "active") {
        go({ tab: "tasks", id: plan.id });
        notify(t("已打开正在生成的任务", "Opened the generation in progress"));
      } else if (plan.mode === "edit") {
        if (plan.draft.redoId) w.redo(taskId);
        else create(plan.draft);
      } else {
        run(plan.draft, plan.draft.redoId, plan.draft.redoId ? undefined : taskId);
      }
    },
    retry: taskId => run(tasks.find(job => job.id === taskId)!.draft, taskId),
    accept(strategy) {
      if (strategy.amazonBrief && !strategy.amazonListing) {
        if (strategy.stage === "pending") update(s => demo.accept(s, strategy));
        go({ tab: "listings", step: "production", productionId: strategy.id });
        return;
      }
      update(s => {
        const next = demo.accept(s, strategy);
        if (!strategy.amazonBrief || !strategy.amazonListing) return next;
        return { ...next, amazonPlans: next.amazonPlans?.map(item => item.id !== strategy.id ? item
          : { ...item, amazonListing: strategy.amazonListing, amazonBrief: undefined }) };
      });
      const { productId, language, channel, point, offer, market } = strategy;
      const name = products.find(p => p.id === productId)!.name;
      const copy = strategy.assetIds.map(id => data.assets.find(asset => asset.id === id && asset.kind === "copy")).find(Boolean);
      if (strategy.amazonListing) {
        const listing = strategy.amazonListing;
        if (state.draft?.strategyId === strategy.id && (!copy || state.draft.kind !== "copy")) {
          go({ tab: "studio" });
          return;
        }
        create({ strategyId: strategy.id, productId, language, channel, sellingPoint: point, spec: strategy.spec,
          kind: copy ? "image" : "copy", copyText: copy?.copy ?? [listing.title, ...listing.bullets, listing.description].join("\n\n"),
          amazonEdits: copy?.draft?.amazonEdits,
          prompt: copy ? listing.images : [listing.title, point].join(" · ") });
        return;
      }
      if (strategy.stage === "making" && state.draft?.strategyId === strategy.id && state.draft.kind === "video") {
        go({ tab: "studio" });
        return;
      }
      create({ strategyId: strategy.id, productId, language, channel, sellingPoint: point, spec: strategy.spec,
        kind: copy ? "image" : "copy", copyText: copy?.copy,
        prompt: t(`为${market}市场的 ${channelLabel(channel, t)} 制作${name}${copy ? "商品图" : "本地化文案"}，突出${point}。活动方案为${offer}，结合真实家居使用场景。`,
          `Create ${copy ? "a product image" : "localized copy"} for ${name} on ${channelLabel(channel, t)} in ${market}. Highlight ${point}. Offer: ${offer}. Use natural light.`) });
    },
    reject: strategyId => update(s => demo.reject(s, strategyId)),
    publish(strategyId) {
      update(s => demo.publish(s, strategyId));
      notify(t("已模拟上架，可前往监控预警查看表现", "Listing simulated. Check monitoring for performance."));
    },
    fix: alertId => followUp(alertId, false), resolve: alertId => followUp(alertId, true),
  };
  const tabs: [Tab, string, number?][] = [
    ["overview", t("运营总览", "Overview")], ["assets", t("素材库", "Assets")], ["studio", t("创作中心", "Studio")],
    ["tasks", t("生成任务", "Tasks"), active], ["listings", t("商品上架", "Listings")], ["alerts", t("监控预警", "Alerts"), pending],
  ];
  function close() { go(current => ({ ...current, id: undefined })); }
  if (posters) return <section className={css.workspace}>
    <header className={css.bar}>
      <button type="button" className={css.modeLink} onClick={() => switchMode(false)}>
        <ArrowLeft size={15}/>{t("返回本地演示", "Back to local demo")}
      </button>
    </header>
    <div className={css.viewport} ref={viewport}>
      <div className={css.content}>
        <PosterWorkspace scopeKey={scopeKey} products={products} t={t} initial={posterDraft}/>
      </div>
    </div>
  </section>;
  return <section className={css.workspace}>
    <header className={css.bar}>
      <nav role="tablist" aria-label={t("内容营销", "Marketing")}>
        {tabs.map(([value, label, count], index) => <button key={value} id={id + value} type="button"
          role="tab" aria-controls={id} aria-selected={route.tab === value} tabIndex={route.tab === value ? 0 : -1}
          onClick={() => go({ tab: value })}
          onKeyDown={event => {
            const target = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length,
              Home: 0, End: tabs.length - 1 }[event.key];
            if (target === undefined) return;
            event.preventDefault();
            const tab = tabs[target][0];
            go({ tab });
            document.getElementById(id + tab)?.focus();
          }}>
          {label}{count !== undefined && <span data-alert={value === "alerts"}>{count}</span>}
        </button>)}
      </nav>
      <button type="button" className={css.modeLink} onClick={() => switchMode(true)}>
        <Server size={15}/>{t("海报任务", "Poster jobs")}
      </button>
    </header>
    {unavailable && <div role="alert">{t("本地存储不可用，刷新后可能丢失进度。", "Local storage unavailable. Changes may be lost.")}</div>}
    <div className={css.viewport} ref={viewport} role="tabpanel" tabIndex={0} id={id} aria-labelledby={id + route.tab}>
      <div className={css.content}>
        {route.tab === "overview" && <>
          <Overview w={w} go={go} />
          <button className={css.resetLink} type="button" aria-haspopup="dialog"
            onClick={() => confirmReset.current?.showModal()}>{t("重置工作台", "Reset workspace")}</button>
          <dialog ref={confirmReset} className={css.reset} aria-label={t("重置工作台", "Reset workspace")}>
            <form method="dialog">
              <h2>{t("重置内容营销工作台？", "Reset the marketing workspace?")}</h2>
              <p>{t("这会清除当前账号在本机的选品、策略、草稿、任务、收藏和评价，恢复初始数据。此操作无法撤销。",
                "This clears this account’s local selections, strategies, drafts, tasks, favorites and feedback, restoring the initial data. This cannot be undone.")}</p>
              <button type="submit">{t("取消", "Cancel")}</button>
              <button type="submit" onClick={() => {
                const time = Date.now();
                setNow(time);
                update(demo.seed(time, t));
                notify("");
                go({ tab: "overview" });
                if (viewport.current) viewport.current.scrollTop = 0;
              }}>{t("确认重置", "Confirm reset")}</button>
            </form>
          </dialog>
        </>}
        {route.tab === "assets" && <Assets w={w} assetId={route.id} close={close} />}
        {route.tab === "studio" && <Studio w={w} onPoster={draft => switchMode(true, draft)}/>}
        {route.tab === "tasks" && <Tasks w={w} taskId={route.id} filter={route.filter} close={close} />}
        {route.tab === "listings" && <ListingFlow w={w} route={route} go={go} close={close}
          amazon={{ batch: state.amazonBatch, view: state.amazonView,
            remember: amazonView => update(s => ({ ...s, amazonView })),
            save: amazonBatch => update(s => ({ ...s, amazonBatch, amazonView: undefined })),
            confirm: strategy => {
              update(s => ({ ...s, amazonPlans: [strategy, ...(s.amazonPlans ?? [])],
                amazonView: { ...s.amazonView, adopted: { ...s.amazonView?.adopted, [strategy.sku!]: strategy.id } } }));
              go({ tab: "listings", step: "strategy", id: strategy.id, batch: [strategy.id] });
            } }} />}
        {route.tab === "alerts" && <Alerts w={w} alertId={route.id} filter={route.filter} close={close} />}
      </div>
    </div>
    {notice && <div role="status" className={css.toast}><CheckCircle2 size={16}/>{notice}
      <button type="button" aria-label={t("关闭提示", "Dismiss")} onClick={() => notify("")}><X size={14}/></button>
    </div>}
  </section>;
}
