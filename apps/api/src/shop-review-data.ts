import { parseLocalDatasetCsv, readLocalDatasetXlsx } from "@datafoundry/data-gateway";

export type ShopReviewSourceKind = "shop" | "product" | "note";
type SalesMetric = "paidUnits" | "paidOrders";
type CountMetric = SalesMetric | "visitors" | "payingBuyers" | "views" | "likes" | "shares";
export type ShopReviewMetric = CountMetric | "conversion" | "likeRate" | "shareRate";
export type ShopReviewColumn = CountMetric | "date" | "storeName" | "sku" | "productName" | "noteId" | "noteTitle";
export type ShopReviewMapping = Partial<Record<ShopReviewColumn, string>>;

export type ShopReviewSourceSummary = {
  kind: ShopReviewSourceKind;
  filename: string;
  sheet?: string;
  storeName?: string;
  startDate: string;
  endDate: string;
  rowCount: number;
  metrics: ShopReviewMetric[];
  missingMetrics: ShopReviewMetric[];
};

export type ShopReviewRow = Partial<Record<CountMetric, number>> & {
  date: string;
  sku?: string;
  productName?: string;
  noteId?: string;
  noteTitle?: string;
};

export type ShopReviewSource = { summary: ShopReviewSourceSummary; rows: ShopReviewRow[] };

type Period = { startDate: string; endDate: string };
type MetricComparison = {
  key: ShopReviewMetric;
  label: string;
  unit: string;
  source: "shop" | "note";
  baseline: number | null;
  current: number | null;
  changePercent: number | null;
};

export type ShopReviewAnalysis = {
  baseline: Period;
  comparison: Period;
  primaryMetric: SalesMetric;
  signal: "decline" | "normal" | "insufficient";
  metrics: MetricComparison[];
  daily: { date: string; value: number }[];
  products: { sku: string; name: string; baseline: number; current: number; delta: number }[];
  summary: string;
  diagnosis: string;
  missingEvidence: string[];
  recommendation: { target: string; action: string; metric: string };
};

export class ShopReviewDataError extends Error {}

const SOURCE_LABELS: Record<ShopReviewSourceKind, string> = { shop: "店铺", product: "商品", note: "笔记" };

export const SHOP_REVIEW_METRIC_LABELS: Record<ShopReviewMetric, string> = {
  paidUnits: "支付件数",
  paidOrders: "支付订单数",
  visitors: "访客数",
  payingBuyers: "支付买家数",
  conversion: "支付转化率",
  views: "笔记阅读量",
  likes: "笔记点赞量",
  shares: "笔记分享量",
  likeRate: "笔记点赞率",
  shareRate: "笔记分享率"
};

const METRIC_UNITS: Record<ShopReviewMetric, string> = {
  paidUnits: "件",
  paidOrders: "单",
  visitors: "人次",
  payingBuyers: "人次",
  conversion: "%",
  views: "次",
  likes: "次",
  shares: "次",
  likeRate: "%",
  shareRate: "%"
};

const SALES_METRICS: SalesMetric[] = ["paidUnits", "paidOrders"];
const COUNTS_BY_KIND: Record<ShopReviewSourceKind, CountMetric[]> = {
  shop: [...SALES_METRICS, "visitors", "payingBuyers"],
  product: SALES_METRICS,
  note: ["views", "likes", "shares"]
};

const ALIASES: Record<ShopReviewColumn, string[]> = {
  date: ["日期", "统计日期", "数据日期", "统计时间", "时间", "date", "day", "统计日"],
  storeName: ["店铺名称", "店铺", "店名", "shopName", "storeName"],
  sku: ["SKU", "SKU ID", "规格ID", "商家编码", "商品编码", "商品编号", "商品ID"],
  productName: ["商品名称", "商品名", "商品标题", "productName"],
  noteId: ["笔记ID", "笔记编号", "noteId"],
  noteTitle: ["笔记标题", "笔记名称", "noteTitle"],
  paidUnits: ["支付件数", "已支付件数", "支付商品件数", "成交件数", "paidUnits"],
  paidOrders: ["支付订单数", "支付单数", "成交订单数", "支付订单量", "paidOrders"],
  visitors: ["访客数", "店铺访客数", "访问人数", "店铺访问人数", "访客UV", "visitors"],
  payingBuyers: ["支付买家数", "支付买家人数", "支付人数", "成交买家数", "payingBuyers"],
  views: ["阅读量", "笔记阅读量", "阅读数", "笔记阅读数", "观看次数", "views"],
  likes: ["点赞量", "点赞数", "笔记点赞数", "笔记点赞量", "likes"],
  shares: ["分享量", "分享数", "转发量", "转发数", "笔记分享量", "shares"]
};

const MAX_ROWS = 50_000;
const DAY_MS = 86_400_000;
const SALES_ALERT_PERCENT = -10;
const DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
});

const text = (value: unknown): string => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
const normalizeHeader = (value: unknown): string => text(value).normalize("NFKC").toLowerCase()
  .replace(/\((?:人|次|件|单|人次|uv)\)$/iu, "").replace(/[\s_-]/gu, "");
const dateString = (value: Date): string => value.toISOString().slice(0, 10);
const fromDateString = (value: string): Date => new Date(`${value}T00:00:00Z`);
const shiftDay = (date: string, days: number): string => dateString(new Date(fromDateString(date).getTime() + days * DAY_MS));

function decodeCsv(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le", { fatal: true }).decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder("utf-16be", { fatal: true }).decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("gb18030", { fatal: true }).decode(buffer);
  }
}

function readDate(value: unknown): string | undefined {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? dateString(value) : undefined;
  const str = text(value).normalize("NFKC");
  const parts = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/u.exec(str) ?? /^(\d{4})(\d{2})(\d{2})$/u.exec(str);
  if (!parts) return undefined;
  const iso = `${parts[1]}-${parts[2]!.padStart(2, "0")}-${parts[3]!.padStart(2, "0")}`;
  const date = fromDateString(iso);
  return Number.isFinite(date.getTime()) && dateString(date) === iso ? iso : undefined;
}

function readCount(value: unknown, label: string, rowNumber: number): number | undefined {
  const str = text(value).normalize("NFKC");
  if (value == null || /^(?:|—|–|-{1,2}|n\/a|无数据)$/iu.test(str)) return undefined;
  const number = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.0+)?$/u.test(str) ? Number(str.replaceAll(",", "")) : NaN;
  if (!Number.isSafeInteger(number)) throw new ShopReviewDataError(`第 ${rowNumber} 行的「${label}」需要是非负整数。`);
  return number;
}

type ColumnIndexes = Partial<Record<ShopReviewColumn, number>>;

function findColumns(headers: unknown[], columns: ShopReviewColumn[], mapping?: ShopReviewMapping): ColumnIndexes {
  const names = headers.map(normalizeHeader);
  const indexes: ColumnIndexes = {};
  for (const column of columns) {
    const explicit = mapping?.[column];
    if (explicit !== undefined && typeof explicit !== "string") throw new ShopReviewDataError("列映射必须使用报表中的列名。");
    if (explicit === "") continue;
    const aliases = explicit !== undefined ? [normalizeHeader(explicit)] : ALIASES[column].map(normalizeHeader);
    const index = aliases.map((alias) => names.indexOf(alias)).find((value) => value >= 0);
    if (index !== undefined) indexes[column] = index;
  }
  return indexes;
}

function headerRow(table: unknown[][], kind: ShopReviewSourceKind, columns: ShopReviewColumn[], mapping?: ShopReviewMapping) {
  const options = table.slice(0, 20).map((headers, row) => ({ headers, row, indexes: findColumns(headers, columns, mapping) }));
  const available = options.filter(({ indexes }) => indexes.date !== undefined && COUNTS_BY_KIND[kind].some((key) => indexes[key] !== undefined));
  const chosen = available.sort((a, b) => Object.keys(b.indexes).length - Object.keys(a.indexes).length)[0];
  if (!chosen) {
    const needed = kind === "note" ? "阅读量、点赞量或分享量" : "支付件数或支付订单数";
    throw new ShopReviewDataError(`「${SOURCE_LABELS[kind]}报表」需要日级日期列以及${needed}列。`);
  }
  if (kind === "product" && chosen.indexes.sku === undefined) {
    throw new ShopReviewDataError("商品报表需要商品 ID、SKU 或商家编码，以区分同名商品。");
  }
  const selected = Object.values(chosen.indexes);
  if (new Set(selected).size !== selected.length || selected.some((index) => {
    const headers = chosen.headers.map(normalizeHeader);
    return headers.indexOf(headers[index]!) !== headers.lastIndexOf(headers[index]!);
  })) throw new ShopReviewDataError("报表有重复列名或多个指标映射到同一列。请使用唯一的列名和映射。");
  const unmapped = columns.find((key) => mapping?.[key] && chosen.indexes[key] === undefined);
  if (unmapped) throw new ShopReviewDataError(`报表中找不到映射列「${mapping?.[unmapped]}」。`);
  return chosen;
}

export async function parseShopReviewSource(input: {
  kind: ShopReviewSourceKind;
  filename: string;
  buffer: Buffer;
  sheet?: string;
  mapping?: ShopReviewMapping;
}): Promise<ShopReviewSource> {
  const { kind, buffer, sheet, mapping } = input;
  const filename = input.filename.replaceAll("\\", "/").split("/").at(-1)?.slice(0, 255) ?? "";
  if (!/\.(csv|xlsx)$/iu.test(filename)) throw new ShopReviewDataError("请选择 CSV 或 XLSX 报表。");
  const isCsv = /\.csv$/iu.test(filename);
  let table: unknown[][];
  try {
    table = isCsv ? parseLocalDatasetCsv(decodeCsv(buffer), MAX_ROWS + 21, true) : await readLocalDatasetXlsx(buffer, sheet);
  } catch {
    throw new ShopReviewDataError(`无法读取「${filename}」。请确认文件内容和工作表是否正确。`);
  }
  const countColumns = COUNTS_BY_KIND[kind];
  const identityColumns: ShopReviewColumn[] = kind === "product" ? ["sku", "productName"] : kind === "note" ? ["noteId", "noteTitle"] : [];
  const header = headerRow(table, kind, ["date", "storeName", ...identityColumns, ...countColumns], mapping);
  const rows: ShopReviewRow[] = [];
  const stores = new Set<string>();
  const keys = new Set<string>();
  const present = new Set<CountMetric>();
  const totalRow = /^(?:合计|总计|汇总|小计|全部|全店)(?:[:：])?$/u;
  for (let index = header.row + 1; index < table.length; index += 1) {
    const cells = table[index]!;
    if (cells.every((cell) => cell == null || cell === "" || (typeof cell === "string" && cell.trim() === ""))) continue;
    const cell = (key: ShopReviewColumn): unknown => cells[header.indexes[key] ?? -1];
    const dateCell = cell("date");
    if (totalRow.test(text(dateCell))) continue;
    const date = readDate(dateCell);
    if (!date) throw new ShopReviewDataError(`第 ${index + 1} 行的日期无效，请导入逐日报表。`);

    const row: ShopReviewRow = { date };
    for (const key of countColumns) {
      const count = readCount(cell(key), SHOP_REVIEW_METRIC_LABELS[key], index + 1);
      if (count === undefined) continue;
      row[key] = count;
      present.add(key);
    }
    const store = text(cell("storeName"));
    if (store) stores.add(store);
    if (stores.size > 1) throw new ShopReviewDataError("同一份复盘只能导入单店报表，请先按店铺拆分。");
    if (kind === "product") {
      const sku = text(cell("sku"));
      if (!sku) throw new ShopReviewDataError(`第 ${index + 1} 行缺少商品 ID、SKU 或商家编码。`);
      row.sku = sku;
      const productName = text(cell("productName"));
      if (productName) row.productName = productName;
    }
    if (kind === "note") {
      const noteId = text(cell("noteId"));
      const noteTitle = text(cell("noteTitle"));
      if (noteId) row.noteId = noteId;
      if (noteTitle) row.noteTitle = noteTitle;
    }
    const key = JSON.stringify([date, row.sku ?? row.noteId ?? row.noteTitle ?? ""]);
    if (keys.has(key)) throw new ShopReviewDataError(`第 ${index + 1} 行与前面的记录重复，请使用唯一的每日记录。`);
    keys.add(key);
    rows.push(row);
    if (rows.length > MAX_ROWS) throw new ShopReviewDataError(`一份报表最多可导入 ${MAX_ROWS.toLocaleString("zh-CN")} 行。`);
  }
  if (isCsv && table.length >= MAX_ROWS + 21) {
    throw new ShopReviewDataError("CSV 行数超出单次导入范围，请按复盘日期拆分后重试。");
  }
  if (!rows.length || !present.size || (kind !== "note" && !SALES_METRICS.some((key) => present.has(key)))) {
    throw new ShopReviewDataError(`「${SOURCE_LABELS[kind]}报表」缺少可用的逐日指标值。`);
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const storeName = stores.values().next().value;
  return {
    summary: {
      kind, filename, ...(sheet && !isCsv ? { sheet } : {}), ...(storeName ? { storeName } : {}),
      startDate: rows[0]!.date, endDate: rows.at(-1)!.date, rowCount: rows.length,
      metrics: countColumns.filter((key) => present.has(key)), missingMetrics: countColumns.filter((key) => !present.has(key))
    },
    rows
  };
}

export function validateShopReviewSources(sources: ShopReviewSource[]): void {
  if (sources.filter(({ summary }) => summary.kind === "shop").length !== 1 ||
      new Set(sources.map(({ summary }) => summary.kind)).size !== sources.length) {
    throw new ShopReviewDataError("请导入一份店铺报表，商品和笔记报表各可补充一份。");
  }
  const stores = new Set(sources.flatMap(({ summary }) => summary.storeName ? [summary.storeName] : []));
  if (stores.size > 1) throw new ShopReviewDataError("报表中的店铺名称不同，请为一次复盘选择同一家店铺的数据。");
}

function getPeriods(shop: ShopReviewSource, asOf: Date) {
  const today = DATE_FORMATTER.format(asOf);
  const rowsByDay = new Map(shop.rows.map((row) => [row.date, row]));
  for (let index = shop.rows.length - 1; index >= 0; index -= 1) {
    const endDate = shop.rows[index]!.date;
    if (endDate >= today || fromDateString(endDate).getUTCDay() !== 0) continue;
    const dates = Array.from({ length: 14 }, (_, day) => shiftDay(endDate, day - 13));
    const rows = dates.map((date) => rowsByDay.get(date));
    if (!SALES_METRICS.some((key) => rows.every((row) => row?.[key] !== undefined))) continue;
    return {
      baseline: { startDate: dates[0]!, endDate: dates[6]! },
      comparison: { startDate: dates[7]!, endDate },
      rows: rows as ShopReviewRow[]
    };
  }
  throw new ShopReviewDataError("店铺报表需要两个相邻且已经结束的完整自然周。请补齐周一至周日的日期和同一口径的支付件数或支付订单数。零销量的日期请保留并填写 0。");
}

function sumCount(rows: ShopReviewRow[], key: CountMetric): number | null {
  if (!rows.length || rows.some((row) => row[key] === undefined)) return null;
  const sum = rows.reduce((total, row) => total + row[key]!, 0);
  if (!Number.isSafeInteger(sum)) throw new ShopReviewDataError(`「${SHOP_REVIEW_METRIC_LABELS[key]}」合计超出可精确计算的范围。`);
  return sum;
}

function percent(numerator: number | null, denominator: number | null): number | null {
  return numerator === null || denominator === null || denominator <= 0 ? null : numerator / denominator * 100;
}

function compare(key: ShopReviewMetric, source: MetricComparison["source"], baseline: number | null, current: number | null): MetricComparison {
  return {
    key, source, baseline, current, label: SHOP_REVIEW_METRIC_LABELS[key], unit: METRIC_UNITS[key],
    changePercent: current === null || baseline === null || baseline === 0 ? null : (current - baseline) / baseline * 100
  };
}

export function compareProductSales(rows: ShopReviewRow[], key: SalesMetric, baseline: Period, comparison: Period) {
  const earlier = rows.filter(({ date }) => date >= baseline.startDate && date <= baseline.endDate);
  const later = rows.filter(({ date }) => date >= comparison.startDate && date <= comparison.endDate);
  if (earlier.length !== 7 || later.length !== 7) return undefined;
  const prior = sumCount(earlier, key);
  const current = sumCount(later, key);
  return prior === null || current === null ? undefined : { key, baseline: prior, current };
}

function getProductDeclines(source: ShopReviewSource | undefined, metric: SalesMetric, baseline: Period, comparison: Period) {
  const groups = new Map<string, ShopReviewRow[]>();
  for (const row of source?.rows ?? []) {
    if (!row.sku || row.date < baseline.startDate || row.date > comparison.endDate) continue;
    const group = groups.get(row.sku) ?? [];
    group.push(row);
    groups.set(row.sku, group);
  }
  return [...groups].flatMap(([sku, rows]) => {
    const sales = compareProductSales(rows, metric, baseline, comparison);
    if (!sales || sales.current >= sales.baseline) return [];
    const name = [...rows].reverse().find((row) => row.productName)?.productName ?? sku;
    return [{ sku, name, baseline: sales.baseline, current: sales.current, delta: sales.current - sales.baseline }];
  }).sort((a, b) => a.delta - b.delta || a.sku.localeCompare(b.sku)).slice(0, 10);
}

function noteMetrics(source: ShopReviewSource, baseline: Period, comparison: Period): MetricComparison[] {
  const select = (period: Period): ShopReviewRow[] => {
    const rows = source.rows.filter(({ date }) => date >= period.startDate && date <= period.endDate);
    return new Set(rows.map(({ date }) => date)).size === 7 ? rows : [];
  };
  const earlier = select(baseline);
  const later = select(comparison);
  const counts = COUNTS_BY_KIND.note.filter((key) => source.summary.metrics.includes(key))
    .map((key) => compare(key, "note", sumCount(earlier, key), sumCount(later, key)));
  const views = counts.find(({ key }) => key === "views");
  if (!views) return counts;
  for (const [countKey, rateKey] of [["likes", "likeRate"], ["shares", "shareRate"]] as const) {
    const count = counts.find(({ key }) => key === countKey);
    if (count) counts.push(compare(rateKey, "note", percent(count.baseline, views.baseline), percent(count.current, views.current)));
  }
  return counts;
}

const displayChange = (value: number): string => `${value > 0 ? "+" : ""}${Number(value.toFixed(1))}%`;

export function analyzeShopReview(input: { sources: ShopReviewSource[]; asOf?: Date }): ShopReviewAnalysis {
  const { sources, asOf = new Date() } = input;
  validateShopReviewSources(sources);
  const shop = sources.find(({ summary }) => summary.kind === "shop")!;
  const { baseline, comparison, rows } = getPeriods(shop, asOf);
  const earlier = rows.slice(0, 7);
  const later = rows.slice(7);
  const metrics = COUNTS_BY_KIND.shop.filter((key) => shop.summary.metrics.includes(key))
    .map((key) => compare(key, "shop", sumCount(earlier, key), sumCount(later, key)));
  const availableSales = metrics.filter((item): item is MetricComparison & { key: SalesMetric } =>
    (item.key === "paidUnits" || item.key === "paidOrders") && item.baseline !== null && item.current !== null);
  const flagged = availableSales.find(({ changePercent }) => changePercent !== null && changePercent <= SALES_ALERT_PERCENT);
  const primary = flagged ?? availableSales.find((item) => item.changePercent !== null) ?? availableSales[0]!;
  const signal = flagged ? "decline" : primary.changePercent === null ? "insufficient" : "normal";
  const visitors = metrics.find(({ key }) => key === "visitors");
  const buyers = metrics.find(({ key }) => key === "payingBuyers");
  const missingEvidence: string[] = [];
  let conversion: MetricComparison | undefined;
  if (visitors && buyers) {
    const conversionFor = (count: number | null, visits: number | null): number | null =>
      count !== null && visits !== null && count <= visits ? percent(count, visits) : null;
    conversion = compare("conversion", "shop",
      conversionFor(buyers.baseline, visitors.baseline), conversionFor(buyers.current, visitors.current));
    metrics.push(conversion);
  }
  if (visitors?.baseline == null || visitors.current === null) missingEvidence.push("补齐两个自然周逐日的店铺访客数，核对进店流量变化。");
  if (conversion?.baseline == null || conversion.current === null) {
    missingEvidence.push("补齐两个自然周同口径的访客数和支付买家数，并核对买家数不高于访客数，才能比较支付转化率。");
  }

  const productSource = sources.find(({ summary }) => summary.kind === "product");
  const products = getProductDeclines(productSource, primary.key, baseline, comparison);
  if (!products.length && signal === "decline") {
    missingEvidence.push(`请核对商品报表是否包含两个自然周的逐日 SKU 和${primary.label}。当前没有可列为下滑贡献的同口径商品。`);
  }
  const noteSource = sources.find(({ summary }) => summary.kind === "note");
  if (noteSource) {
    const compared = noteMetrics(noteSource, baseline, comparison);
    metrics.push(...compared);
    if (compared.some(({ baseline: before, current }) => before === null || current === null)) {
      missingEvidence.push("笔记报表部分指标缺少完整周数据。请核对统计日期和笔记范围后再比较。");
    }
  }
  const summary = `${primary.label}从 ${primary.baseline} ${primary.unit}变为 ${primary.current} ${primary.unit}` +
    (primary.changePercent === null ? "，前一周为 0，暂时无法计算环比。" : `，环比 ${displayChange(primary.changePercent)}。`);
  const trafficChange = visitors?.changePercent;
  const conversionChange = conversion?.changePercent;
  const weakerTraffic = trafficChange != null && trafficChange < 0;
  const weakerConversion = conversionChange != null && conversionChange < 0;
  const canCompareLeads = trafficChange != null && conversionChange != null;
  const diagnosis = signal === "insufficient" ? "前一周销量为 0，需要更多有销量的历史周期建立基准。"
    : signal === "normal" ? "可比较的店铺支付指标均未达到环比下降 10% 的预警线。"
    : canCompareLeads && (weakerTraffic || weakerConversion)
      ? `${weakerTraffic ? `访客数环比 ${displayChange(trafficChange)}。` : ""}${weakerConversion ? `支付转化率环比 ${displayChange(conversionChange)}。` : ""}建议优先核查同步走弱的环节，具体原因仍待确认。`
      : "支付指标已触发预警。当前证据不足以定位原因，需要核查同期访客、支付买家和商品变化。";
  const storeName = shop.summary.storeName ?? "店铺";
  const target = products[0]?.name ?? storeName;
  const action = signal === "normal" ? "保持现有配置，连续记录下一完整周的经营指标并复盘。"
    : signal === "insufficient" ? "补充更早的逐日支付数据，建立有效的销量基准。"
    : weakerConversion ? "核对商品页价格、主图和详情的同期变化，选一项调整并观察七天。"
    : weakerTraffic ? "检查店铺主要进店入口和同期内容变化，选一项调整并观察七天。"
    : "补齐两个自然周的访客与支付买家报表，并核查同期销量下滑的商品。";
  return {
    baseline, comparison, primaryMetric: primary.key, signal, metrics, products,
    daily: rows.map((row) => ({ date: row.date, value: row[primary.key]! })), summary, diagnosis, missingEvidence,
    recommendation: { target, action, metric: weakerConversion ? "支付转化率" : weakerTraffic ? "访客数" : primary.label }
  };
}
