type MockReportMetrics = {
  sales: number;
  views: number;
  likes: number;
  shares: number;
};

export type XhsMockReportSnapshot = {
  storeName: string;
  baselineLabel: string;
  comparisonLabel: string;
  products: ReadonlyArray<{
    productName: string;
    previous: MockReportMetrics;
    current: MockReportMetrics;
    signal: "flagged" | "normal" | "insufficient";
  }>;
  diagnosis: string;
  rulesLabel?: string;
  dailySales?: {
    previous: readonly number[];
    current: readonly number[];
  };
  strategy: {
    productName: string;
    previousNote: string;
    nextNote: string;
  };
};

const integer = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });

const escapeHtml = (value: string): string => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");

const rate = (count: number, views: number): number | null => views > 0 ? count / views : null;
const formatRate = (value: number | null): string => value === null ? "暂无数据" : percent.format(value);

const sumMetrics = (metrics: readonly MockReportMetrics[]): MockReportMetrics => metrics.reduce(
  (total, entry) => ({
    sales: total.sales + entry.sales,
    views: total.views + entry.views,
    likes: total.likes + entry.likes,
    shares: total.shares + entry.shares
  }),
  { sales: 0, views: 0, likes: 0, shares: 0 }
);

const rateChange = (previous: number | null, current: number | null): string => {
  if (previous === null || current === null) return "暂无可比数据";
  const difference = Number(((current - previous) * 100).toFixed(2));
  if (difference === 0) return "与前周持平";
  return `较前周${difference < 0 ? "下降" : "上升"} ${Math.abs(difference)} 个百分点`;
};

const salesChange = (previous: number, current: number): string => {
  if (previous === 0) return "前周销量为 0";
  if (previous === current) return "与前周持平";
  const difference = (current - previous) / previous;
  return `较前周${difference < 0 ? "下降" : "上升"} ${percent.format(Math.abs(difference))}`;
};

const metricCard = (label: string, value: string, change: string): string => `
  <div class="metric">
    <div class="metric-label">${label}</div>
    <strong>${value}</strong>
    <div class="muted">${change}</div>
  </div>`;

const chart = (
  labels: readonly string[],
  series: ReadonlyArray<{ values: readonly number[]; className: string }>
): string => {
  const left = 45;
  const right = 560;
  const top = 16;
  const bottom = 134;
  const maximum = Math.max(10, Math.ceil(Math.max(...series.flatMap(({ values }) => values)) / 10) * 10);
  const x = (index: number) => left + index * (right - left) / (labels.length - 1);
  const y = (value: number) => bottom - value * (bottom - top) / maximum;
  const grid = [0, maximum / 2, maximum].map((value) => `
    <line class="gridline" x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}" />
    <text x="${left - 9}" y="${y(value) + 4}" text-anchor="end">${integer.format(value)}</text>`).join("");
  const horizontalLabels = labels.map((label, index) => `
    <text x="${x(index)}" y="160" text-anchor="middle">${label}</text>`).join("");
  const lines = series.map(({ values, className }) => `
    <g class="${className}">
      <polyline points="${values.map((value, index) => `${x(index)},${y(value)}`).join(" ")}" />
      ${values.map((value, index) => `<circle cx="${x(index)}" cy="${y(value)}" r="3.5" />`).join("")}
    </g>`).join("");

  return `<svg class="chart" viewBox="0 0 596 170" role="img" aria-label="销量趋势，单位为件">
    ${grid}${horizontalLabels}${lines}
  </svg>`;
};

const signalLabels = { flagged: "触发预警", normal: "正常", insufficient: "样本不足" } as const;

export const renderXhsMockReport = (snapshot: XhsMockReportSnapshot): string => {
  const previous = sumMetrics(snapshot.products.map((product) => product.previous));
  const current = sumMetrics(snapshot.products.map((product) => product.current));
  const previousLikeRate = rate(previous.likes, previous.views);
  const currentLikeRate = rate(current.likes, current.views);
  const previousShareRate = rate(previous.shares, previous.views);
  const currentShareRate = rate(current.shares, current.views);
  const daily = snapshot.dailySales;
  const hasDailySales = daily?.previous.length === 7 && daily.current.length === 7;
  const salesTrend = hasDailySales
    ? chart(["周一", "周二", "周三", "周四", "周五", "周六", "周日"], [
      { values: daily.previous, className: "baseline" }, { values: daily.current, className: "observed" }
    ])
    : chart(["前周", "本周"], [{ values: [previous.sales, current.sales], className: "observed" }]);
  const rows = snapshot.products.map(({ productName, previous, current, signal }) => `
    <tr>
      <th scope="row">${escapeHtml(productName)}</th>
      <td>${integer.format(previous.sales)} → ${integer.format(current.sales)}</td>
      <td>${formatRate(rate(previous.likes, previous.views))} → ${formatRate(rate(current.likes, current.views))}</td>
      <td>${formatRate(rate(previous.shares, previous.views))} → ${formatRate(rate(current.shares, current.views))}</td>
      <td><span class="signal ${escapeHtml(signal)}">${signalLabels[signal]}</span></td>
    </tr>`).join("");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>${escapeHtml(snapshot.storeName)} · 店铺周度监控报告</title>
  <style>${reportStyles}</style>
</head>
<body>
  <main>
    <header class="hero">
      <p class="tag">模拟数据</p>
      <h1>店铺周度监控报告</h1>
      <p class="store">${escapeHtml(snapshot.storeName)}</p>
      <dl class="periods">
        <div><dt>前周</dt><dd>${escapeHtml(snapshot.baselineLabel)}</dd></div>
        <div><dt>本周</dt><dd>${escapeHtml(snapshot.comparisonLabel)}</dd></div>
      </dl>
    </header>
    <section class="metrics" aria-label="本周店铺指标">
      ${metricCard("已支付件数", integer.format(current.sales), salesChange(previous.sales, current.sales))}
      ${metricCard("点赞率", formatRate(currentLikeRate), rateChange(previousLikeRate, currentLikeRate))}
      ${metricCard("转发率", formatRate(currentShareRate), rateChange(previousShareRate, currentShareRate))}
    </section>
    <section class="section diagnosis">
      <h2>异常诊断</h2>
      <p>${escapeHtml(snapshot.diagnosis)}</p>
    </section>
    <section class="section">
      <div class="section-heading">
        <h2>店铺销量趋势</h2>
        ${hasDailySales ? '<p class="legend"><span>前周</span><span>本周</span></p>' : ""}
      </div>
      ${salesTrend}
    </section>
    <section class="section">
      <h2>逐商品对比</h2>
      <div class="table-scroll">
        <table>
          <thead><tr><th scope="col">商品</th><th scope="col">销量（件）</th><th scope="col">点赞率</th><th scope="col">转发率</th><th scope="col">监控结果</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="muted footnote">表格按前周至本周展示。点赞率和转发率使用对应期间的阅读量计算。</p>
      ${snapshot.rulesLabel ? `<p class="muted footnote">${escapeHtml(snapshot.rulesLabel)}</p>` : ""}
    </section>
    <section class="section strategy">
      <h2>下一步策略</h2>
      <p class="muted">${escapeHtml(snapshot.strategy.productName)} · 替换模拟投流素材</p>
      <dl class="changes">
        <div><dt>当前素材</dt><dd>${escapeHtml(snapshot.strategy.previousNote)}</dd></div>
        <div><dt>建议素材</dt><dd>${escapeHtml(snapshot.strategy.nextNote)}</dd></div>
      </dl>
      <p class="footnote">执行后回放下一周，对比这款商品的销量、点赞率和转发率。</p>
    </section>
  </main>
</body>
</html>`;
};

const reportStyles = `
  :root {
    color-scheme: light;
    font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif;
    color: #142823;
    background: #f0f4ef;
    font-size: 15px;
    line-height: 1.6;
    --deep: #103a31;
    --ink: #142823;
    --muted: #50645c;
    --accent: #197761;
    --line: #dbe5de;
  }
  * { box-sizing: border-box; }
  body { margin: 0; }
  main { max-width: 1040px; margin: auto; padding: clamp(16px, 4vw, 42px); }
  h1, h2, p, dl, dd { margin: 0; }
  h1 { font-size: clamp(26px, 5vw, 46px); line-height: 1.2; }
  h2 { font-size: 19px; line-height: 1.35; }
  .hero {
    padding: clamp(22px, 5vw, 44px);
    border-radius: 20px;
    color: #fff;
    background: linear-gradient(120deg, #103a31, #144b3e);
  }
  .tag {
    display: inline-block;
    margin-bottom: 12px;
    padding: 2px 10px;
    border: 1px solid #8fc6b0;
    border-radius: 999px;
    color: #d7f6e8;
    font-size: 12px;
  }
  .store { margin-top: 8px; color: #d7f6e8; font-size: 16px; }
  .periods { margin-top: 24px; display: flex; gap: 12px 28px; flex-wrap: wrap; }
  .periods div { display: flex; align-items: baseline; gap: 10px; }
  .periods dt { color: #b4dfd0; font-size: 12px; }
  .periods dd { font-variant-numeric: tabular-nums; }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 10px; margin-top: 14px; }
  .metric, .section { border: 1px solid var(--line); background: #fff; border-radius: 15px; }
  .metric { padding: 15px; }
  .metric-label { color: var(--muted); font-size: 13px; }
  .metric strong { display: block; color: var(--deep); font-size: clamp(22px, 4vw, 34px); font-variant-numeric: tabular-nums; }
  .muted { color: var(--muted); font-size: 13px; }
  .section { margin-top: 14px; padding: clamp(14px, 3vw, 24px); }
  .section h2 { margin-bottom: 10px; }
  .diagnosis { border-left: 4px solid #ad7126; background: #fffdf6; }
  .section-heading { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 0 12px; }
  .legend { display: flex; gap: 14px; font-size: 12px; color: var(--muted); }
  .legend span::before { content: ""; display: inline-block; width: 16px; border-top: 2px dashed #627d74; margin: 0 5px 3px 0; }
  .legend span + span::before { border-top-style: solid; border-top-color: var(--accent); }
  .chart { display: block; width: 100%; max-height: 250px; }
  .chart text { font-size: 14px; fill: var(--muted); }
  .gridline { stroke: var(--line); stroke-width: 1; }
  .chart polyline { fill: none; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
  .baseline polyline { stroke: #627d74; stroke-dasharray: 5 5; }
  .baseline circle { fill: #627d74; }
  .observed polyline { stroke: var(--accent); }
  .observed circle { fill: var(--accent); }
  .table-scroll { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; text-align: left; font-variant-numeric: tabular-nums; }
  th, td { padding: 10px 9px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  thead th { color: var(--muted); font-weight: 500; font-size: 13px; }
  tbody th { font-weight: 600; }
  .signal { padding: 3px 7px; font-size: 12px; border-radius: 6px; background: #eef3ef; color: var(--muted); }
  .flagged { color: #863c16; background: #ffeddd; }
  .normal { color: #125843; background: #e1f5e9; }
  .strategy { background: #f8fcfa; }
  .changes { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 10px; margin-top: 12px; }
  .changes div { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
  .changes div:last-child { background: #eaf7f0; border-color: #bfded0; }
  .changes dt { font-size: 12px; color: var(--muted); }
  .changes dd { overflow-wrap: anywhere; }
  .footnote { margin-top: 12px; color: var(--muted); font-size: 13px; }
  @media print {
    :root { background: #fff; }
    main { padding: 0; }
    .hero { color: var(--ink); background: #eef5ef; }
    .tag, .store, .periods dt { color: var(--deep); }
    .section { break-inside: avoid; }
  }
`;
