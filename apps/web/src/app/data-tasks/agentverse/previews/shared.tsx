import { useState, type ReactNode } from "react";
import css from "./preview.module.css";

export type Translate = (zh: string, en: string) => string;
export type Tabs = [string, ReactNode][];

export function Facts({ entries, prominent = false }: {
  entries: [string, ReactNode][];
  prominent?: boolean;
}) {
  return (
    <dl className={prominent ? css.stats : css.facts}>
      {entries.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

type Row = {
  name: string;
  description: string;
  leading?: ReactNode;
  trailing?: ReactNode;
};

export function Explorer({ t, label, rows, children, gallery = false }: {
  t: Translate;
  label: string;
  rows: Row[];
  children: (index: number) => ReactNode;
  gallery?: boolean;
}) {
  const [selected, setSelected] = useState(0);
  const [query, setQuery] = useState("");
  const matches = rows.map((_, i) => i).filter(i =>
    [rows[i].name, rows[i].description].join(" ").toLowerCase().includes(query.trim().toLowerCase())
  );
  const active = matches.includes(selected) ? selected : matches[0];
  return (
    <div className={gallery ? css.gallery : css.explorer}>
      <div className={css.master}>
        <label className={css.filter}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 20 20" fill="none"
            stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <circle cx="8.5" cy="8.5" r="6" /><path d="m13 13 5 5" />
          </svg>
          <input type="search" placeholder={label} aria-label={label}
            value={query} onChange={e => setQuery(e.target.value)} />
          <span>{matches.length}</span>
        </label>
        <div className={css.list}>
          {matches.map(i => {
            const row = rows[i];
            return (
              <button type="button" key={i} aria-pressed={active === i}
                onClick={() => setSelected(i)}>
                {row.leading}
                <span className={css.rowText}>
                  <strong>{row.name}</strong><small>{row.description}</small>
                </span>
                {row.trailing}
              </button>
            );
          })}
        </div>
      </div>
      <div className={css.detail} key={active ?? "none"}>
        {active == null ? (
          <div className={css.empty}>
            <p>{t("未找到匹配的示例", "No matching samples")}</p>
            <button type="button" onClick={() => setQuery("")}>{t("清空筛选", "Clear filter")}</button>
          </div>
        ) : children(active)}
      </div>
    </div>
  );
}

export function Timeline({ events }: { events: string[] }) {
  return <ol className={css.timeline}>{events.map(text => <li key={text}>{text}</li>)}</ol>;
}

export function Bars({ values, label, from, to }: {
  values: number[];
  label: string;
  from: string;
  to: string;
}) {
  const peak = Math.max(...values);
  return (
    <figure className={css.chart}>
      <figcaption>{label}<span>{peak.toLocaleString("en-US")}</span></figcaption>
      <div className={css.bars} role="img" aria-label={label + " · " + values.join(", ")}>
        {values.map((n, i) => (
          <span key={i} title={n.toLocaleString("en-US")} data-peak={n === peak}
            style={{ height: (n / peak * 100) + "%" }} />
        ))}
      </div>
      <div className={css.axis}><span>{from}</span><span>{to}</span></div>
    </figure>
  );
}
