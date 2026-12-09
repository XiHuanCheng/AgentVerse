import {
  SHOP_REVIEW_METRIC_LABELS,
  type ShopReviewAnalysis,
  type ShopReviewSourceSummary
} from "./shop-review-data.js";

export type ShopReviewReportInput = {
  storeName: string;
  sources: ShopReviewSourceSummary[];
  analysis: ShopReviewAnalysis;
  action: { target: string; action: string; owner: string; dueDate: string; metric: string; replacementCreative?: string };
  demoRevision?: number;
};

type Metric = ShopReviewAnalysis["metrics"][number];
type Period = ShopReviewAnalysis["baseline"];

const sourceLabels = { shop: "店铺报表", product: "商品报表", note: "笔记报表" } as const;
const signals = { decline: "触发下滑预警", normal: "未触发下滑预警", insufficient: "比较基数不足" } as const;
const amount = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const signedAmount = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2, signDisplay: "exceptZero" });

const escapeHtml = (value: string) => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");

const periodLabel = ({ startDate, endDate }: Period) => `${escapeHtml(startDate)} 至 ${escapeHtml(endDate)}`;
const metricValue = (value: number | null, unit: string) => value === null
  ? "暂无数据"
  : `${amount.format(value)}${escapeHtml(unit)}`;

function metricChange({ baseline, current, changePercent, unit }: Metric): string {
  if (baseline === null || current === null) return "暂无可比数据";
  if (unit === "%") return `${signedAmount.format(current - baseline)} 个百分点`;
  return changePercent === null ? "暂无可比数据" : `${signedAmount.format(changePercent)}%`;
}

function metricTable(metrics: Metric[], title: string): string {
  if (!metrics.length) return "";
  const rows = metrics.map((metric) => `<tr>
    <th scope="row">${escapeHtml(metric.label)}<small>${sourceLabels[metric.source]}</small></th>
    <td>${metricValue(metric.baseline, metric.unit)}</td>
    <td>${metricValue(metric.current, metric.unit)}</td>
    <td>${metricChange(metric)}</td>
  </tr>`).join("");
  return `<section class="card">
    <h2>${title}</h2>
    <div class="table-scroll"><table>
      <thead><tr><th scope="col">指标与来源</th><th scope="col">基准周</th><th scope="col">对比周</th><th scope="col">变化</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    ${metrics.some((metric) => metric.unit === "%") ? '<p class="caption">比率变化按百分点显示，其余指标按相对变化显示。</p>' : ""}
  </section>`;
}

function salesChart(analysis: ShopReviewAnalysis, primaryLabel: string): string {
  const weekValues = ({ startDate, endDate }: Period) => analysis.daily
    .filter(({ date }) => date >= startDate && date <= endDate)
    .sort((first, second) => first.date.localeCompare(second.date))
    .map(({ value }) => value);
  const baseline = weekValues(analysis.baseline);
  const comparison = weekValues(analysis.comparison);
  if (baseline.length !== 7 || comparison.length !== 7) return "";

  const axisDays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const bounds = { left: 84, right: 567, top: 16, bottom: 134 };
  const maximum = Math.max(1, ...baseline, ...comparison);
  const x = (day: number) => bounds.left + day * (bounds.right - bounds.left) / 6;
  const y = (value: number) => bounds.bottom - value / maximum * (bounds.bottom - bounds.top);
  const plot = (values: number[], name: "baseline" | "comparison") => `<g class="${name}">
    <polyline points="${values.map((value, day) => `${x(day)},${y(value)}`).join(" ")}" />
    ${values.map((value, day) => `<circle cx="${x(day)}" cy="${y(value)}" r="3.5" />`).join("")}
  </g>`;

  return `<section class="card">
    <div class="section-heading"><h2>${escapeHtml(primaryLabel)}逐日趋势</h2>
      <p class="legend"><span>基准周</span><span>对比周</span></p>
    </div>
    <svg class="chart" viewBox="0 0 592 163" role="img" aria-label="店铺报表的两周逐日趋势">
      ${[maximum, maximum / 2, 0].map((value) => `<line x1="${bounds.left}" x2="${bounds.right}" y1="${y(value)}" y2="${y(value)}" />
        <text x="${bounds.left - 10}" y="${y(value) + 4}" text-anchor="end">${amount.format(value)}</text>`).join("")}
      ${axisDays.map((label, day) => `<text x="${x(day)}" y="155" text-anchor="middle">${label}</text>`).join("")}
      ${plot(baseline, "baseline")}${plot(comparison, "comparison")}
    </svg>
  </section>`;
}

function productTable(analysis: ShopReviewAnalysis): string {
  if (!analysis.products.length) return "";
  const rows = analysis.products.map(({ sku, name, baseline, current, delta }) => `<tr>
    <th scope="row">${escapeHtml(name)}<small>${escapeHtml(sku)}</small></th>
    <td>${amount.format(baseline)}</td><td>${amount.format(current)}</td><td>${signedAmount.format(delta)}</td>
  </tr>`).join("");
  return `<section class="card">
    <h2>商品下滑贡献</h2>
    <p class="caption">来源为商品报表，使用${SHOP_REVIEW_METRIC_LABELS[analysis.primaryMetric]}定位变动。</p>
    <div class="table-scroll"><table>
      <thead><tr><th scope="col">商品</th><th scope="col">基准周</th><th scope="col">对比周</th><th scope="col">变化量</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </section>`;
}

function evidenceSources(sources: ShopReviewSourceSummary[]): string {
  const entries = sources.map((source) => {
    const metrics = source.metrics.map((metric) => SHOP_REVIEW_METRIC_LABELS[metric]).join("、");
    const missing = source.missingMetrics.map((metric) => SHOP_REVIEW_METRIC_LABELS[metric]).join("、");
    return `<div class="source">
      <dt>${sourceLabels[source.kind]}<span>${escapeHtml(source.filename)}${source.sheet ? ` · ${escapeHtml(source.sheet)}` : ""}</span></dt>
      <dd>${periodLabel(source)} · ${amount.format(source.rowCount)} 行${metrics ? ` · ${escapeHtml(metrics)}` : ""}</dd>
      ${missing ? `<dd>未提供${escapeHtml(missing)}</dd>` : ""}
    </div>`;
  }).join("");
  return `<section class="card"><h2>数据来源与口径</h2>
    <p class="caption">采用北京时间的完整自然周，每周从周一至周日。</p>
    ${sources.some((source) => source.kind === "shop" && (source.metrics.includes("visitors") || source.metrics.includes("payingBuyers")))
      ? '<p class="caption">访客数和支付买家数按日累计，同一用户跨日出现会重复计数。支付转化率用同期累计支付买家数除以累计访客数。</p>' : ""}
    ${sources.some((source) => source.kind === "note") ? '<p class="caption">笔记互动按各周导入的笔记范围汇总。对比前请核对覆盖的笔记范围。</p>' : ""}
    <dl class="sources">${entries}</dl>
  </section>`;
}

function actionCard(action: ShopReviewReportInput["action"]): string {
  const fields = [
    { label: "行动对象", value: action.target },
    { label: "替换素材", value: action.replacementCreative ?? "" },
    { label: "观察指标", value: action.metric },
    { label: "负责人", value: action.owner },
    { label: "截止日期", value: action.dueDate }
  ];
  return `<section class="card next-action">
    <h2>建议行动</h2>
    <p>${escapeHtml(action.action)}</p>
    <dl class="action-fields">${fields.filter(({ value }) => value.trim()).map(({ label, value }) => `
      <div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
    <p class="caption">${action.replacementCreative ? "确认本版后，可由 Agent 更新模拟投流计划。" : "此处记录报告生成时的建议，最终确认内容以对话中的行动卡为准。"}</p>
  </section>`;
}

/** Reopen a saved report in the current layout without regenerating its snapshot. */
export function withShopReviewActionLayout<T extends { html: string }>(report: T): T {
  const { html } = report;
  const findings = /<section class="card findings">[\s\S]*?<\/section>/u.exec(html);
  const action = /\n[ \t]*<section class="card next-action">[\s\S]*?<\/section>/u.exec(html);
  if (!findings || !action) return report;

  const afterFindings = findings.index + findings[0].length;
  if (action.index <= afterFindings || !html.slice(afterFindings, action.index).trim()) return report;

  return {
    ...report,
    html: html.slice(0, afterFindings) + action[0]
      + html.slice(afterFindings, action.index) + html.slice(action.index + action[0].length)
  };
}

export function renderShopReviewReport({ storeName, sources, analysis, action, demoRevision }: ShopReviewReportInput): string {
  const shopMetrics = analysis.metrics.filter((metric) => metric.source === "shop");
  const primaryLabel = SHOP_REVIEW_METRIC_LABELS[analysis.primaryMetric];
  const featured = [analysis.primaryMetric, "visitors", "conversion"].flatMap((key) => {
    const metric = shopMetrics.find((item) => item.key === key);
    return metric?.current != null ? [metric] : [];
  });

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>${escapeHtml(storeName)} · 店铺经营复盘报告</title>
  <style>${reportStyles}</style>
</head>
<body>
  <main>
    <header class="hero">
      <p class="store">${escapeHtml(storeName)} · 小红书店铺${demoRevision === undefined ? "" : ` · 模拟数据 · 第 ${demoRevision} 版`}</p>
      <h1>店铺经营复盘报告</h1>
      <dl class="periods">
        <div><dt>基准周</dt><dd>${periodLabel(analysis.baseline)}</dd></div>
        <div><dt>对比周</dt><dd>${periodLabel(analysis.comparison)}</dd></div>
      </dl>
    </header>
    ${featured.length ? `<section class="indicators" aria-label="对比周店铺指标">
      ${featured.map((metric) => `<div class="card indicator"><p>${escapeHtml(metric.label)}</p>
        <strong>${metricValue(metric.current, metric.unit)}</strong><small>${metricChange(metric)} · 店铺报表</small></div>`).join("")}
    </section>` : ""}
    <section class="card findings">
      <div class="section-heading"><h2>复盘结论</h2><span class="badge ${analysis.signal === "decline" ? "alert" : ""}">${signals[analysis.signal]}</span></div>
      <p class="summary">${escapeHtml(analysis.summary)}</p>
      <p>${escapeHtml(analysis.diagnosis)}</p>
      ${analysis.missingEvidence.length ? `<h3>待补证据</h3><ul>${analysis.missingEvidence.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
    </section>
    ${actionCard(action)}
    ${salesChart(analysis, primaryLabel)}
    ${metricTable(shopMetrics, "店铺经营指标对比")}
    ${productTable(analysis)}
    ${metricTable(analysis.metrics.filter((metric) => metric.source === "note"), "笔记互动指标对比")}
    ${evidenceSources(sources)}
  </main>
</body>
</html>`;
}

const reportStyles = `
  :root { color-scheme: light; color: #182634; background: #f1f4f6; font: 15px/1.6 "Microsoft YaHei", "PingFang SC", system-ui, sans-serif;
    --deep: #142b3f; --accent: #16756c; --muted: #465b69; --line: #d9e2e9; }
  * { box-sizing: border-box; }
  body, h1, h2, h3, p, dl, dd { margin: 0; }
  main { max-width: 980px; margin: auto; padding: clamp(14px, 4vw, 40px); }
  h1 { font-size: clamp(26px, 5vw, 42px); line-height: 1.15; }
  h2 { font-size: 18px; line-height: 1.35; margin-bottom: 10px; }
  h3 { margin-top: 14px; font-size: 14px; }
  .hero { padding: clamp(20px, 5vw, 40px); border-radius: 16px; color: #fff; background: linear-gradient(125deg, #172c43, #14545a); }
  .store { color: #d1f0e8; margin-bottom: 8px; overflow-wrap: anywhere; }
  .periods { display: flex; flex-wrap: wrap; gap: 10px 26px; margin-top: 20px; }
  .periods dt { color: #bddbdc; font-size: 12px; }
  .periods dd { font-variant-numeric: tabular-nums; }
  .card { margin-top: 13px; border: 1px solid var(--line); border-radius: 13px; background: #fff; padding: clamp(13px, 3vw, 24px); }
  .indicators { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr)); gap: 9px; }
  .indicator { padding: 13px; }
  .indicator strong { display: block; color: var(--deep); font-size: clamp(21px, 4vw, 32px); font-variant-numeric: tabular-nums; }
  .indicator p, small, .caption, .legend { color: var(--muted); font-size: 12px; }
  .caption { margin-top: 8px; }
  .findings { border-left: 4px solid #b58843; background: #fffcf4; }
  .section-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 10px; }
  .badge { background: #e3f5ee; color: #145a4f; padding: 3px 8px; border-radius: 999px; font-size: 12px; }
  .badge.alert { background: #fcebd5; color: #853d16; }
  .summary { font-weight: 600; margin-bottom: 7px; }
  ul { margin: 3px 0 0; padding-inline-start: 20px; }
  .chart { display: block; width: 100%; max-height: 240px; margin-top: 5px; }
  .chart text { fill: var(--muted); font-size: 14px; }
  .chart line { stroke: var(--line); }
  .chart polyline { fill: none; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
  .baseline polyline { stroke: #627888; stroke-dasharray: 6 4; }
  .baseline circle { fill: #627888; }
  .comparison polyline { stroke: var(--accent); }
  .comparison circle { fill: var(--accent); }
  .legend { display: flex; gap: 12px; }
  .legend span::before { display: inline-block; width: 16px; content: ""; border-top: 2px dashed #627888; margin: 0 5px 3px 0; }
  .legend span + span::before { border-top-style: solid; border-top-color: var(--accent); }
  .table-scroll { overflow: auto; }
  table { width: 100%; border-collapse: collapse; text-align: left; font-variant-numeric: tabular-nums; }
  th, td { border-bottom: 1px solid var(--line); padding: 8px 6px; font-size: 13px; }
  td, thead th { white-space: nowrap; }
  thead th { font-weight: 500; color: var(--muted); }
  th small { display: block; font-weight: 400; }
  .next-action { background: #f4fbf8; border-color: #cbe5dc; }
  .action-fields { display: flex; flex-wrap: wrap; gap: 8px 18px; margin-top: 12px; }
  .action-fields div { flex: 1 1 100px; }
  .action-fields dt { font-size: 12px; color: var(--muted); }
  .sources dt { font-weight: 600; }
  .sources dt span { font-weight: 400; margin-inline-start: 8px; }
  .sources dd { color: var(--muted); font-size: 12px; }
  .source, .action-fields dd, .summary { overflow-wrap: anywhere; }
  .source { margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--line); }
  @media print {
    :root { background: #fff; }
    main { padding: 0; }
    .hero { background: #edf4f5; color: var(--deep); }
    .hero dt, .store { color: var(--muted); }
    .card { break-inside: avoid; }
  }
`;
