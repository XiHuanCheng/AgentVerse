import { ArrowRight, BadgeCheck, ChevronRight, CircleAlert, Layers, Loader, PackageOpen, PackageSearch, Sparkles, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { channelLabel } from "./data";
import type { Workspace } from "./types";
import type { Route } from "./Marketing";
import css from "./marketing.module.css";

export function Overview({ w, go }: { w: Workspace; go(route: Route): void }) {
  const { t, tasks, strategies, alerts, products } = w;
  const waiting = strategies.filter(s => s.stage === "pending");
  const active = tasks.filter(j => j.status === "running" || j.status === "queued");
  const review = tasks.filter(j => j.status === "review");
  const open = alerts.filter(a => a.status !== "resolved");
  const product = (id: string) => products.find(p => p.id === id)!;
  const stats: [string, number, LucideIcon, Route][] = [
    [t("待审核上品", "Pending listings"), waiting.length, PackageOpen, { tab: "listings", step: "strategy", filter: "pending" }],
    [t("生成中任务", "In production"), active.length, Loader, { tab: "tasks", filter: "active" }],
    [t("待审核素材", "For review"), review.length, BadgeCheck, { tab: "tasks", filter: "review" }],
    [t("异常预警", "Active alerts"), open.length, TriangleAlert, { tab: "alerts", filter: "active" }],
  ];
  const labels = { queued: t("排队中", "Queued"), running: t("生成中", "Generating"), review: t("待审核", "Review"),
    done: t("已完成", "Done"), failed: t("生成失败", "Failed") };
  function more(tab: "tasks" | "alerts" | "listings") {
    return <button className={css.more} type="button" onClick={() => go(tab === "listings" ? { tab, step: "strategy" } : { tab })}>
      {t("查看全部", "View all")}<ChevronRight size={14}/></button>;
  }
  return <div className={css.overview}>
    <div className={css.stats}>
      {stats.map(([label, count, Icon, target]) => <button key={label} type="button" aria-label={label + " " + count} onClick={() => go(target)}>
        <span><Icon size={20} strokeWidth={1.8}/></span>
        <div>{label}<strong>{count}</strong></div>
        <ChevronRight size={16}/>
      </button>)}
    </div>
    <section>
      <header className={css.heading}><h2><Sparkles size={18}/>{t("今日上品策略", "Today’s recommendations")}</h2>
        <div className={css.headingActions}>
          <button className={css.pick} type="button" onClick={() => go({ tab: "listings", analyze: true })}>
            <PackageSearch size={15}/>{t("AI 选品", "AI product selection")}
          </button>
          {more("listings")}
        </div>
      </header>
      <div className={css.featured}>
        {waiting.slice(0, 3).map(s => {
          const p = product(s.productId);
          return <article key={s.id} className={css.feature}>
            <button type="button" className={css.photo} onClick={() => go({ tab: "listings", step: "strategy", id: s.id })}
              aria-label={t("查看策略", "Strategy for ") + p.name}>
              <img alt={p.name} src={p.imageUrl}/><span>{s.market} · {channelLabel(s.channel, t)}</span>
            </button>
            <div>
              <h3>{s.tier && s.tier + " · "}{p.name}{s.spec && " · " + s.spec}</h3>
              <p>{s.reason}</p>
              <footer><span>{s.price} · {t("库存 ", "Stock ")}{s.stock ?? p.stock}</span>
                {s.amazonBrief ? <button type="button" onClick={() => go({ tab: "listings", step: "strategy", id: s.id })}>
                  {t("审核上品策略", "Review strategy")}<ArrowRight size={14}/></button>
                  : <button type="button" onClick={() => w.accept(s)}>{t("采纳并制作", "Accept & create")}<ArrowRight size={14}/></button>}
              </footer>
            </div>
          </article>;
        })}
      </div>
      {!waiting.length && <p className={css.clear}>{t("今日策略已全部审核。", "All recommendations reviewed.")}</p>}
    </section>
    <div className={css.activity}>
      <section>
        <header className={css.heading}><h2><Layers size={17}/>{t("最近生成任务", "Recent tasks")}</h2>{more("tasks")}</header>
        {tasks.slice(0,4).map(job => <button type="button" className={css.row} key={job.id} onClick={() => go({ tab:"tasks", id:job.id })}>
          <img alt="" src={product(job.draft.productId).imageUrl} />
          <div><strong>{job.title}</strong><small>{channelLabel(job.draft.channel, t)}</small></div>
          {job.status === "running" && <progress value={job.progress} max={100} />}
          <span data-status={job.status}>{labels[job.status]}{job.status === "running" && " " + job.progress + "%"}</span>
          <ChevronRight size={14}/>
        </button>)}
      </section>
      <section>
        <header className={css.heading}><h2><CircleAlert size={17}/>{t("待处理预警", "Alerts to review")}</h2>{more("alerts")}</header>
        {open.slice(0,4).map(a => {
          const s = strategies.find(s => s.id === a.strategyId)!;
          return <button type="button" className={css.row} key={a.id} onClick={() => go({tab:"alerts", id:a.id})}>
            <i data-level={a.level}/><div><strong>{a.title}</strong><small>{product(s.productId).name} · {channelLabel(s.channel, t)}</small></div>
            <span data-status={a.level}>{a.level === "high" ? t("高风险", "High") : t("中风险", "Medium")}</span><ChevronRight size={14}/>
          </button>;
        })}
        {!open.length && <p className={css.clear}>{t("当前没有待处理预警", "No active alerts")}</p>}
      </section>
    </div>
  </div>;
}
