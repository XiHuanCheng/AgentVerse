import type { RootContent, Table } from "mdast";
import { parseMarkdown, plain } from "./ReportBody";

type Section = { heading: string; nodes: RootContent[] };
type Metric = { label: string; previous: string; current: string; direction: number; change: number; percentage: boolean };
type Change = { name: string; previous: number; current: number; delta: number };

function asNumber(value: string) {
  const cleaned = value.replace(/−/g, "-").replace(/[%％]$/, "");
  return /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(cleaned)
    ? Number(cleaned.replaceAll(",", "")) : NaN;
}

// Require explicitly named periods and a metric column. A channel or SKU row
// must never be promoted into a summary for the entire reporting scope.
function readMetrics(tables: string[][][]): Metric[] {
  for (const [columns, ...rows] of tables) {
    const label = columns.findIndex(c => /^(?:核心)?指标(?:名称)?$|^metric$/i.test(c));
    const prev = columns.findIndex(c => /^(?:上期|上周|previous)(?![a-z\u4e00-\u9fa5])/i.test(c));
    const now = columns.findIndex(c => /^(?:本期|本周|current)(?![a-z\u4e00-\u9fa5])/i.test(c));
    if (Math.min(label, prev, now) < 0) continue;
    const metrics: Metric[] = [];
    for (const row of rows) {
      const previous = row[prev] ?? "";
      const current = row[now] ?? "";
      const change = asNumber(current) - asNumber(previous);
      const direction = Math.sign(change);
      if (!row[label] || !Number.isFinite(direction) || /[%％]$/.test(current) !== /[%％]$/.test(previous)) continue;
      metrics.push({ label: row[label], previous, current, direction, change, percentage: /[%％]$/.test(current) });
    }
    if (metrics.length) return metrics.slice(0, 3);
  }
  return [];
}

// Compare counts directly. Inferred losses, percentages and totals are not
// comparable to the actual change for an individual video.
function readOrders(tables: string[][][]) {
  for (const [columns, ...rows] of tables) {
    const category = columns.findIndex(c => /^(?:视频|素材|视频名称|素材名称|视频素材|视频编号|video|creative)$/i.test(c));
    const prev = columns.findIndex(c => /^(?:(?:上期|上周)订单数?(?:（单）)?|previous orders)$/i.test(c));
    const now = columns.findIndex(c => /^(?:(?:本期|本周)订单数?(?:（单）)?|current orders)$/i.test(c));
    if (Math.min(category, prev, now) < 0) continue;
    const changes: Change[] = [];
    for (const row of rows) {
      const name = row[category];
      if (!name || /合计|总计|小计|汇总|total/i.test(name)) continue;
      const previous = asNumber(row[prev] ?? "");
      const current = asNumber(row[now] ?? "");
      if (![previous,current].every(n => Number.isSafeInteger(n) && n >= 0)
        || /[%％]/.test(row[prev] + row[now])) continue;
      changes.push({ name, previous, current, delta: current - previous });
    }
    if (changes.length > 1) return changes;
  }
  return [];
}

function readAction(sections: Section[]) {
  const actions = sections.find(s => /行动建议|整改建议|优先行动|下一步|action plan|recommendations/i.test(s.heading));
  const list = actions?.nodes.find(node => node.type === "list");
  const first = list?.children[0]?.children[0];
  if (first?.type !== "paragraph") return;
  const lead = first.children[0];
  const headline = lead?.type === "strong" ? plain(lead) : plain(first).split(/[。；\n]/)[0];
  if (!headline.trim() || headline.length > 90) return;
  const steps = list?.children.find(item => /具体改法|执行步骤|整改步骤|怎么改|怎么做/.test(plain(item)))
    ?.children.find(c => c.type === "list");
  return { headline: headline.trim().replace(/[。：]$/, ""), steps };
}

export function readReport(source: string, fallback: string) {
  const root = parseMarkdown(source);
  const first = root.children[0];
  const heading = first?.type === "heading" && first.depth === 1 ? first : null;
  const title = heading && plain(heading).trim() || fallback;
  const sections: Section[] = [{ heading: "", nodes: [] }];
  const tables: Table[] = [];
  for (const node of root.children) {
    if (node === heading) continue;
    if (node.type === "table") tables.push(node);
    if (node.type === "heading" && node.depth <= 2) {
      sections.push({ heading: plain(node), nodes: [] });
    } else {
      sections[sections.length - 1].nodes.push(node);
    }
  }
  const intro = sections[0].nodes.map(plain).join("\n");
  const period = intro.match(/(?:上期|上周)\s*[：:]?\s*(\d{4}-\d\d-\d\d)\s*(?:至|~|～|—)\s*(\d{4}-\d\d-\d\d)\s*[|｜,，、\s]*(?:本期|本周)\s*[：:]?\s*(\d{4}-\d\d-\d\d)\s*(?:至|~|～|—)\s*(\d{4}-\d\d-\d\d)/);
  const demo = /(?:数据源|数据来源|来源)[：:]\s*(?:[^\n。]{0,20})演练(?:库|数据)/.test(source);
  const photo = demo && /TikTok/i.test(title) && /浴室吸水地垫/.test(intro);
  const [brand, subject] = title.split(/\s+·\s+(.+)/);
  const cells = tables.map(table => table.children.map(row => row.children.map(cell => plain(cell).trim())));
  const changes = readOrders(cells);
  const action = readAction(sections);
  const ids = action?.headline.match(/\b[a-z]+\d+\b/ig);
  const match = ids?.length === 1 ? changes.find(c => c.name.split(/\s/)[0] === ids[0]) : undefined;
  return {
    title, brand: subject ? brand : "DataLab",
    headline: photo ? (subject || title).replace("这款地垫", "浴室吸水地垫") : subject || title,
    demo, photo, period: period?.slice(1), metrics: readMetrics(cells),
    action, match, changes, sections,
  };
}
