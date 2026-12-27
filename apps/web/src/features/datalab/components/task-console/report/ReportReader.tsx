"use client";

import { useId, useMemo, useRef, useState } from "react";
import type { EvidenceSelection } from "@datafoundry/contracts";
import {
  ArrowUp, CalendarDays, ChartNoAxesColumn, ChevronDown, Download, FileDown, List,
  ListChecks, Quote, Target,
} from "lucide-react";
import { useLocale } from "../../../../../i18n/locale-context";
import { triggerBlobDownload } from "../../../artifact-actions";
import { ActionMenu } from "../ActionMenu";
import { SelectableText } from "../evidence-selection";
import { ReportBody } from "./ReportBody";
import { readReport } from "./report-model";
import { exportHtmlReport } from "./report-export";
import { reportCss } from "./report-styles";

const labels = {
  "zh-CN": {
    toc: "目录", overview: "报告概览", source: "下载原文件", demo: "演练数据", vs: "对比",
    prev: "上期", focus: "优先行动", orders: "单", steps: "查看具体改法", chart: "各素材订单变化",
    comparison: "上期 → 本期", change: "增减", scope: "分析范围与周期", top: "回到顶部", points: " 个百分点",
  },
  en: {
    toc: "Contents", overview: "Overview", source: "Download original", demo: "Demo data", vs: "vs.",
    prev: "Prior", focus: "Priority", orders: " orders", steps: "View steps", chart: "Orders by creative",
    comparison: "Prior → Current", change: "Change", scope: "Scope and dates", top: "Back to top", points: " pp",
  },
};

type Copy = typeof labels.en;
type Report = ReturnType<typeof readReport>;

function Cover({ report, copy }: { report: Report; copy: Copy }) {
  const { headline, brand, period, metrics } = report;
  const short = (date: string) => date.slice(5).replace("-", ".");
  return (
    <header className="dlr-cover">
      <div className="dlr-hero">
        {report.photo && <img className="dlr-photo" src="/marketing/bath.webp" alt="" />}
        <div className="dlr-hero-text">
          <div className="dlr-byline">
            <ChartNoAxesColumn size={16} strokeWidth={3} /> {brand}
            {report.demo && <span>{copy.demo}</span>}
          </div>
          <h1>{headline}</h1>
          {period && <p>
            <CalendarDays size={13} />
            <span>{period[2].slice(0, 4)}.{short(period[2])} – {short(period[3])}</span>
            <span>{copy.vs} {period[0].slice(0, 4) !== period[2].slice(0, 4) && period[0].slice(0, 4) + "."}{short(period[0])} – {short(period[1])}</span>
          </p>}
        </div>
      </div>
      {metrics.length > 0 && <dl className="dlr-metrics">
        {metrics.map(({ label, current, previous, direction, change, percentage }, index) => (
          <div key={index}>
            <dt>{label}</dt>
            <dd className={current.length > 8 ? "dlr-wide" : ""}>{current}</dd>
            <dd className="dlr-delta" data-dir={direction}>
              {direction < 0 ? "↓ " : direction > 0 ? "↑ " : ""}
              {Math.abs(change).toLocaleString("en-US", { maximumFractionDigits: 6 })}
              {percentage && copy.points}
            </dd>
            <dd>{copy.prev} {previous}</dd>
          </div>
        ))}
      </dl>}
    </header>
  );
}

function Highlights({ report, copy }: { report: Report; copy: Copy }) {
  const { action, match, changes } = report;
  const maximum = changes.reduce((max, row) => Math.max(max, Math.abs(row.delta)), 1);
  return (
    <>
      {action && <section className="dlr-focus">
        <div className="dlr-tag"><Target size={16} /> {copy.focus}</div>
        <h2>{action.headline}</h2>
        {match && <p>{match.previous}{copy.orders} → {match.current}{copy.orders}
          <strong data-dir={Math.sign(match.delta)}>{match.delta > 0 ? "+" : ""}{match.delta}{copy.orders}</strong>
        </p>}
        {action.steps && <details>
          <summary><ListChecks size={16} />{copy.steps}<ChevronDown size={14} /></summary>
          <ReportBody nodes={[action.steps]} />
        </details>}
      </section>}
      {changes.length > 0 && <figure className="dlr-chart">
        <figcaption>{copy.chart}</figcaption>
        <div className="dlr-series dlr-legend"><span /><span>{copy.comparison}</span><span /><span>{copy.change}</span></div>
        {changes.map(({ name, delta, current, previous }, index) => (
          <div key={index} className="dlr-series" data-dir={Math.sign(delta)}>
            <span title={name}>{name}</span>
            <span>{previous} → {current}</span>
            <div aria-hidden="true"><i style={{ width: Math.abs(delta) / maximum * 100 + "%" }} /></div>
            <b>{delta > 0 ? "+" : ""}{delta}</b>
          </div>
        ))}
      </figure>}
    </>
  );
}

type ReaderProps = {
  source: string;
  filename: string;
  onReference: () => void;
  onSelection?: (selection: EvidenceSelection) => void;
  onDownloadSource?: () => void;
  referenceFlash: boolean;
  downloadError: string | null;
  downloadBusy: boolean;
};

export function ReportReader({
  source, filename, onReference, onSelection, onDownloadSource, referenceFlash, downloadError, downloadBusy,
}: ReaderProps) {
  const { locale, t } = useLocale();
  const copy = labels[locale];
  const articleRef = useRef<HTMLElement>(null);
  const id = "dlr-" + useId().replace(/[^a-z0-9_-]/ig, "");
  const report = useMemo(() => readReport(source, filename), [source, filename]);
  const [exporting, setExporting] = useState(false);
  const [failed, setFailed] = useState(false);
  const download = async () => {
    if (!articleRef.current || exporting) return;
    setExporting(true);
    setFailed(false);
    try {
      const file = await exportHtmlReport(articleRef.current, report.title, locale, reportCss);
      triggerBlobDownload(file, (filename.split(/[\\/]/).pop() || "report").replace(/\.(?:mdx?|markdown|html?)$/i, "") + ".html");
    } catch {
      setFailed(true);
    } finally {
      setExporting(false);
    }
  };
  const scrollTo = (target: string) => document.getElementById(target)?.scrollIntoView({ block: "start" });
  const menu = [{ key: id, label: copy.overview, onSelect: () => scrollTo(id) }];
  report.sections.forEach(({ heading }, i) => {
    if (heading) menu.push({ key: id + "-" + i, label: heading, onSelect: () => scrollTo(id + "-" + i) });
  });
  const article = (
    <article data-testid="html-report" className="dlr" id={id} ref={articleRef}>
      <Cover report={report} copy={copy} />
      <Highlights report={report} copy={copy} />
      {menu.length > 1 && <nav className="dlr-index" aria-label={copy.toc}>
        {menu.slice(1).map(item => <a key={item.key} href={"#" + item.key}>{item.label}</a>)}
      </nav>}
      <div className="dlr-body">
        {report.sections.map(({ heading, nodes }, index) => {
          if (!heading && !nodes.length) return null;
          const body = <ReportBody nodes={nodes} />;
          if (!index && report.period && report.sections.length > 1) {
            return <details className="dlr-scope" key={index}><summary>{copy.scope}<ChevronDown size={15} /></summary>{body}</details>;
          }
          return (
            <section id={id + "-" + index} key={index}>
              {heading && <h2>{heading}</h2>}
              {body}
            </section>
          );
        })}
      </div>
      <footer>DataLab <a href={"#" + id} onClick={e => { e.preventDefault(); scrollTo(id); }}>{copy.top}<ArrowUp size={13} /></a></footer>
    </article>
  );
  return (
    <div className="dlr-reader">
      <style>{reportCss}</style>
      <div className="dlr-tools">
        {menu.length > 1
          ? <ActionMenu items={menu} triggerClass="dlr-tool" triggerIcon={<List size={16} />} triggerLabel={copy.toc} ariaLabel={copy.toc} />
          : <span>{t("filePreview.report")}</span>}
        <div className="dlr-actions">
          <button type="button" className="dlr-tool" onClick={onReference} aria-label={t("console.referenceWhole")} title={t("console.referenceWholeHint")}>
            <Quote size={14} /><span>{t("console.referenceWhole")}</span>
          </button>
          <button type="button" className="dlr-tool dlr-download" onClick={download} disabled={exporting} aria-label={t("filePreview.downloadHtml")}>
            <Download size={14} />{t("filePreview.downloadHtml")}
          </button>
          {onDownloadSource && <button type="button" className="dlr-tool" onClick={onDownloadSource} disabled={downloadBusy} title={copy.source} aria-label={copy.source}>
            <FileDown size={16} />
          </button>}
        </div>
      </div>
      {(referenceFlash || downloadError || failed) && <div role="status" className="dlr-notice">
        {downloadError || (failed ? t("assets.downloadFailed") : t("console.referenced"))}
      </div>}
      <div className="dlr-scroll">
        {onSelection ? <SelectableText onReference={onSelection}>{article}</SelectableText> : article}
      </div>
    </div>
  );
}
