import { useEffect, useId, useState } from "react";
import { ChevronRight, CircleCheck, Sparkles, TriangleAlert } from "lucide-react";
import { channelAliases, channelLabel } from "./data";
import { Drawer, Empty, SearchBox } from "./MediaPreview";
import type { Alert, Product, Strategy, Translate, Workspace } from "./types";
import css from "./business.module.css";

function statusLabel(alert: Alert, t: Translate) {
  return {
    open: t("待处理", "Open"), fixing: t("整改中", "In progress"), resolved: t("已处理", "Resolved"),
  }[alert.status];
}

function Severity({ alert, t }: { alert: Alert; t: Translate }) {
  return <span className={css.badge} data-state={alert.level}>
    <TriangleAlert size={13} aria-hidden />
    {alert.level === "high" ? t("高风险", "High") : t("中风险", "Medium")}
  </span>;
}

function Trend({ alert, t, detailed = false }: { alert: Alert; t: Translate; detailed?: boolean }) {
  const gradient = useId();
  const { values, metric, unit } = alert;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const points = values.map((v, i) => ({
    x: 20 + i * 300 / (values.length - 1),
    y: max === min ? 58 : 88 - (v - min) * 60 / (max - min),
    label: v + unit,
  }));
  const path = points.map(p => p.x + "," + p.y).join(" ");
  const last = points[points.length - 1];
  return <figure className={css.trend} data-expanded={detailed}
    data-state={alert.status === "resolved" ? "listed" : alert.level}>
    <figcaption>
      <span>{metric} · {t(`近 ${values.length} 日`, `Last ${values.length} days`)}</span>
      <strong>{last.label}</strong>
    </figcaption>
    <svg role="img" aria-label={metric + " " + points.map(p => p.label).join(", ")}
      viewBox={detailed ? "0 0 340 122" : "12 17 316 82"} preserveAspectRatio={detailed ? "xMidYMid meet" : "none"}>
      <defs>
        <linearGradient id={gradient} x2="0%" y2="100%">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".18"/>
          <stop offset="100%" stopColor="currentColor" stopOpacity=".015"/>
        </linearGradient>
      </defs>
      {detailed && [28, 58, 88].map(y =>
        <line key={y} x1="20" y1={y} x2="320" y2={y} stroke="#e6e8ed" strokeDasharray="3 4"/>)}
      <polygon points={`20,98 ${path} 320,98`} fill={`url(#${gradient})`}/>
      <polyline points={path} vectorEffect="non-scaling-stroke" fill="none" stroke="currentColor"
        strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"/>
      {detailed && points.map((p, i) => {
        const days = points.length - i - 1;
        return <g key={i} textAnchor="middle" fontSize="10.5">
          <circle cx={p.x} cy={p.y} r="3" fill="currentColor"/>
          <text x={p.x} y={p.y - 10} fill="#303842">{p.label}</text>
          <text x={p.x} y="116" fill="#717883">{days ? t(`${days}天前`, `−${days}d`) : t("今天", "Today")}</text>
        </g>;
      })}
    </svg>
  </figure>;
}

type Incident = { alert: Alert; strategy: Strategy; product: Product };

function AlertDetails({ item, w, close }: { item: Incident; w: Workspace; close(): void }) {
  const { alert, product, strategy } = item;
  const { t } = w;
  return <Drawer title={t("预警详情", "Alert details")} t={t} close={close}
    actions={alert.status !== "resolved" && <>
      {alert.type !== "compliance" && <button type="button" className={css.secondary} onClick={() => {
        close();
        w.resolve(alert.id);
      }}>{t("标记已处理", "Mark resolved")}</button>}
      <button type="button" className={css.primary} onClick={() => w.fix(alert.id)}>
        {alert.status === "fixing" ? t("继续整改", "Continue revision") : t("采纳整改建议", "Apply suggestion")}
      </button>
    </>}>
    <div className={css.details}>
      <div className={css.identity}>
        <img src={product.imageUrl} alt="" />
        <div><h3>{product.name}</h3><p>{strategy.market} · {channelLabel(strategy.channel, t)}</p></div>
        <Severity alert={alert} t={t} />
      </div>
      <h3>{alert.title}</h3>
      <Trend alert={alert} t={t} detailed />
      <section className={css.advice}>
        <h4><Sparkles size={15} aria-hidden />{t("Agent 整改建议", "Agent recommendation")}</h4>
        <p>{alert.advice}</p>
      </section>
      {alert.type === "compliance" && alert.status !== "resolved" && <p>{t(
        "商品已模拟下架。整改文案审核通过并重新模拟上架后，预警将自动关闭。",
        "This listing is paused. Approve the revised copy and simulate relisting to resolve this alert."
      )}</p>}
      <dl className={css.fields}>
        <div><dt>{t("处理状态", "Status")}</dt><dd>{statusLabel(alert, t)}</dd></div>
        <div><dt>{t("当前库存", "Current stock")}</dt><dd>{product.stock}</dd></div>
        <div className={css.full}><dt>{t("原上品卖点", "Original selling point")}</dt><dd>{strategy.point}</dd></div>
      </dl>
    </div>
  </Drawer>;
}

export function Alerts({ w, alertId, filter, close }: {
  w: Workspace; alertId?: string; filter?: "active"; close(): void;
}) {
  const { t } = w;
  const [status, setStatus] = useState<"all" | "active" | "resolved">(filter ?? "all");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<string>();
  useEffect(() => { setStatus(filter ?? "all"); }, [filter]);
  const incidents: Incident[] = w.alerts.flatMap(alert => {
    const strategy = w.strategies.find(s => s.id === alert.strategyId);
    const product = w.products.find(p => p.id === strategy?.productId);
    return strategy && product ? [{ alert, strategy, product }] : [];
  });
  const selected = incidents.find(item => item.alert.id === (alertId ?? selection));
  const search = query.trim().toLowerCase();
  const matches = incidents.filter(({ product, strategy, alert }) =>
    [product.name, strategy.market, ...channelAliases(strategy.channel), alert.metric, alert.title].some(v => v.toLowerCase().includes(search)));
  const filtered = (value: typeof status) => matches.filter(({ alert }) =>
    value === "all" || (value === "resolved" ? alert.status === "resolved" : alert.status !== "resolved"));
  const visible = filtered(status);
  const labels = { all: t("全部预警", "All alerts"), active: t("待处理", "Active"), resolved: t("已处理", "Resolved") };
  return <section className={css.page} aria-label={t("监控预警", "Monitoring")}>
    <div className={css.toolbar}>
      <div className={css.filters} role="group" aria-label={t("处理状态", "Alert status")}>
        {(["all", "active", "resolved"] as const).map(value => <button key={value} type="button"
          aria-pressed={status === value} onClick={() => setStatus(value)}>
          {labels[value]}<span>{filtered(value).length}</span>
        </button>)}
      </div>
      <SearchBox value={query} change={setQuery} label={t("搜索商品、平台或指标", "Product, platform or metric")} />
    </div>
    {visible.length ? <div className={css.incidents}>
      {visible.map(({ alert, product, strategy }) => <article key={alert.id} className={css.incident}>
        <header>
          <Severity alert={alert} t={t} />
          <h3>{alert.title}</h3>
        </header>
        <div className={css.summary}>
          <div className={css.identity}>
            <img src={product.imageUrl} alt="" />
            <div><strong>{product.name}</strong><small>{strategy.market} · {channelLabel(strategy.channel, t)}</small></div>
          </div>
          <Trend alert={alert} t={t}/>
        </div>
        <p className={css.recommendation}><Sparkles size={14} aria-hidden />{alert.advice}</p>
        <footer>
          {alert.status === "resolved"
            ? <span className={css.badge} data-state="listed"><CircleCheck size={13} aria-hidden />{statusLabel(alert, t)}</span>
            : <span>{statusLabel(alert, t)}</span>}
          <button type="button" className={css.link} onClick={() => setSelection(alert.id)}
            aria-label={t(`查看预警详情，${product.name}，${alert.title}`, `View alert for ${product.name}, ${alert.title}`)}>
            {t("查看详情", "Details")}<ChevronRight size={14} aria-hidden />
          </button>
        </footer>
      </article>)}
    </div> : <Empty title={t("暂无符合条件的预警", "No matching alerts")} t={t}
      reset={() => { setQuery(""); setStatus("all"); }} />}
    {selected && <AlertDetails item={selected} w={w}
      close={() => { setSelection(undefined); if (alertId) close(); }} />}
  </section>;
}
