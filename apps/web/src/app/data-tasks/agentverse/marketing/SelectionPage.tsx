import { useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, CircleHelp, Sparkles } from "lucide-react";
import { channelAliases, channelLabel, channels } from "./data";
import { Empty, PreviewImage, SearchBox } from "./MediaPreview";
import { candidates, tierLabel, type Candidate, type Tier } from "./selection";
import type { Category, Translate, Workspace } from "./types";
import css from "./selection.module.css";

type Filter = Tier | "all" | "selected" | "added";
type Sort = "score" | "sales" | "growth" | "margin" | "stock";
const tiers: Tier[] = ["A", "B", "C"];
const initial = { query: "", category: "", platform: "", market: "" };
type Props = {
  w: Workspace; back(): void; add(picks: Record<string, Tier>): void; open(id: string): void;
};

function tierText(tier: Tier, t: Translate) {
  return tier + " " + tierLabel(tier, t);
}

function Metrics({ item, t }: { item: Candidate; t: Translate }) {
  return <dl className={css.metrics}>
    <div><dt>{t("7 日销量", "7d sales")}</dt><dd>{item.sales}</dd></div>
    <div><dt>{t("销量环比", "WoW")}</dt><dd data-growth={Math.sign(item.growth)}>
      {item.growth > 0 && "+"}{item.growth}%
    </dd></div>
    <div><dt>{t("毛利率", "Margin")}</dt><dd>{item.margin}%</dd></div>
    <div><dt>{t("库存", "Stock")}</dt><dd>{item.stock}</dd></div>
  </dl>;
}

export function Selection({ w, back, add, open }: Props) {
  const { t } = w;
  const [filter, setFilter] = useState<Filter>("all");
  const [fields, setFields] = useState(initial);
  const [sort, setSort] = useState<Sort>("score");
  const [checked, setChecked] = useState(new Set<string>());
  const [edits, setEdits] = useState<Record<string, Tier>>({});
  const [expanded, setExpanded] = useState<string>();
  const [showHelp, setShowHelp] = useState(false);
  const products = new Map(w.products.map(p => [p.id, p]));
  const existing = new Map(w.strategies.map(s => [s.id, s]));
  const items = candidates(w.products, t);
  const picks = items.filter(item => checked.has(item.id) && !existing.has(item.id));
  const categoryLabels: Record<Category, string> = {
    furniture: t("家具", "Furniture"), home: t("家居用品", "Home goods"), rug: t("地毯", "Rugs"), mat: t("地垫", "Mats"),
  };
  const sorts: Record<Sort, string> = {
    score: t("AI 评分", "AI score"), sales: t("7 日销量", "7d sales"), growth: t("销量环比", "WoW"),
    margin: t("毛利率", "Margin"), stock: t("库存", "Stock"),
  };
  const markets = [...new Set(items.map(item => item.market))];
  const { category, platform, query } = fields;
  const market = markets.includes(fields.market) ? fields.market : "";
  const keyword = query.trim().toLowerCase();
  const matches = items.filter(item => {
    const product = products.get(item.productId);
    if (!product || (category && product.category !== category) || (platform && item.channel !== platform)
        || (market && item.market !== market)) return false;
    return [product.name, item.sku, item.spec, item.market, ...channelAliases(item.channel)]
      .join(" ").toLowerCase().includes(keyword);
  });
  const tabs: [Filter, string, Candidate[]][] = [
    ["all", t("全部候选", "All candidates"), matches],
    ...tiers.map((tier): [Tier, string, Candidate[]] => [tier, tierText(tier, t), matches.filter(i => i.tier === tier)]),
    ["added", t("已生成", "Added"), matches.filter(i => existing.has(i.id))],
    ["selected", t("已选", "Selected"), matches.filter(i => checked.has(i.id) && !existing.has(i.id))],
  ];
  const rows = tabs.find(tab => tab[0] === filter)![2].sort((a, b) => b[sort] - a[sort]);
  const eligible = rows.filter(item => !existing.has(item.id));
  const promoted = eligible.filter(item => item.tier === "A" && !checked.has(item.id));
  const selectedHere = eligible.filter(item => checked.has(item.id)).length;
  const allChecked = eligible.length > 0 && selectedHere === eligible.length;
  const hasFilters = !!(category || platform || market || query || filter !== "all");

  function mark(list: Candidate[], on: boolean) {
    setChecked(prev => {
      const next = new Set(prev);
      for (const { id } of list) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }
  function reset() { setFields(initial); setFilter("all"); }
  function confirm() {
    if (picks.length) add(Object.fromEntries(picks.map(item => [item.id, edits[item.id] ?? item.tier])));
  }
  return <section className={css.page} aria-label={t("AI 选品", "AI product selection")}>
    <header className={css.head}>
      <div className={css.title}>
        <button type="button" className={css.back} aria-label={t("返回运营总览", "Back to overview")} onClick={back}>
          <ArrowLeft size={17} aria-hidden />
        </button>
        <h2>{t("AI 选品", "AI product selection")}</h2>
        <button type="button" className={css.link} aria-expanded={showHelp} onClick={() => setShowHelp(!showHelp)}>
          <CircleHelp size={14} aria-hidden />{t("评分依据", "Scoring")}
        </button>
      </div>
      <div className={css.actions}>
        {!!picks.length && <button type="button" className={css.link} onClick={() => setChecked(new Set())}>
          {t("清空勾选", "Clear picks")}
        </button>}
        <button type="button" className={css.secondary} disabled={!promoted.length}
          title={t("勾选当前列表中 AI 推荐的 A 层商品", "Select visible AI tier A candidates")}
          onClick={() => mark(promoted, true)}>
          <Sparkles size={14} aria-hidden />{t("勾选 AI 主推", "Select AI picks")}
        </button>
        <button type="button" className={css.primary} disabled={!picks.length} onClick={confirm}>
          {t("确认分层并生成策略", "Create strategies")} ({picks.length})
        </button>
      </div>
    </header>
    {showHelp && <aside className={css.help}>
      <p>{t("示例评分综合近 7 日销量达标度（35%）、销量环比（30%）、毛利率（20%）和库存覆盖天数（15%）。",
        "Sample scores weigh 7-day sales against target (35%), weekly growth (30%), margin (20%) and days of stock (15%).")}</p>
      <p>{t("A 主推 ≥ 80 分，B 测试 60–79 分，C 观察 < 60 分。调层会自动勾选该商品，AI 评分保留。",
        "A ≥ 80, B 60–79, C < 60. Changing a tier selects the item and keeps its original AI score.")}</p>
    </aside>}
    <div className={css.tabs} role="group" aria-label={t("AI 推荐分层", "AI recommendations")}>
      {tabs.map(([value, label, list]) => <button type="button" key={value} aria-pressed={filter === value}
        onClick={() => setFilter(value)}>{label}<span>{list.length}</span></button>)}
    </div>
    <div className={css.filters}>
      <SearchBox label={t("搜索商品、规格或 SKU", "Product, variant or SKU")} value={query}
        change={query => setFields({ ...fields, query })} />
      <select aria-label={t("商品品类", "Category")} value={category} onChange={e => setFields({ ...fields, category: e.target.value })}>
        <option value="">{t("全部品类", "All categories")}</option>
        {Object.entries(categoryLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
      <select aria-label={t("市场", "Market")} value={market} onChange={e => setFields({ ...fields, market: e.target.value })}>
        <option value="">{t("全部市场", "All markets")}</option>
        {markets.map(value => <option key={value}>{value}</option>)}
      </select>
      <select aria-label={t("平台", "Platform")} value={platform} onChange={e => setFields({ ...fields, platform: e.target.value })}>
        <option value="">{t("全部平台", "All platforms")}</option>
        {channels.map(value => <option key={value} value={value}>{channelLabel(value, t)}</option>)}
      </select>
      {hasFilters && !!rows.length && <button type="button" className={css.link} onClick={reset}>{t("重置", "Reset")}</button>}
      <select className={css.sort} aria-label={t("降序排列", "Sort descending")} value={sort}
        onChange={e => setSort(e.target.value as Sort)}>
        {Object.entries(sorts).map(([key, label]) => <option key={key} value={key}>{label} ↓</option>)}
      </select>
    </div>
    {picks.length > selectedHere && <div role="status" className={css.notice}>
      {t(`另有 ${picks.length - selectedHere} 个已选商品在当前筛选之外，将一起生成策略。`,
        `${picks.length - selectedHere} hidden picks will also be included.`)}
      <button type="button" className={css.link} onClick={() => { setFields(initial); setFilter("selected"); }}>
        {t("查看全部已选", "View all picks")}
      </button>
    </div>}
    {rows.length ? <div className={css.table}>
      <div className={css.columns}>
        <input type="checkbox" aria-label={t("全选当前可选商品", "Select all available results")}
          disabled={!eligible.length} checked={allChecked} onChange={e => mark(eligible, e.target.checked)}
          ref={input => { if (input) input.indeterminate = selectedHere > 0 && !allChecked; }} />
        <span>{t("候选商品", "Candidate")} · {rows.length}</span>
        <span>{sorts.score}</span>
        <div className={css.metrics}>{[sorts.sales, sorts.growth, sorts.margin, sorts.stock].map(name => <span key={name}>{name}</span>)}</div>
        <span>{t("确认层级", "Your tier")}</span><span>{t("操作", "Action")}</span>
      </div>
      {rows.map(item => {
        const product = products.get(item.productId)!;
        const added = existing.get(item.id);
        const tier = added?.tier ?? edits[item.id] ?? item.tier;
        const selected = !added && checked.has(item.id);
        const isOpen = item.id === expanded;
        return <article key={item.id} data-checked={selected} className={css.item}>
          <div className={css.row}>
            <input type="checkbox" disabled={!!added} checked={selected} aria-label={t("选择 ", "Select ") + item.sku}
              onChange={e => mark([item], e.target.checked)} />
            <div className={css.identity}>
              <span className={css.thumb}><PreviewImage label="" url={product.imageUrl} t={t} /></span>
              <div>
                <strong title={product.name}>{product.name}</strong>
                <small title={item.spec + " · " + item.sku}>{item.spec} · {item.sku}</small>
                <small>{item.market} · {channelLabel(item.channel, t)}</small>
              </div>
            </div>
            <div className={css.score} data-tier={item.tier}>
              <strong>{item.score}</strong><span>{tierText(item.tier, t)}</span>
            </div>
            <Metrics item={item} t={t} />
            <label className={css.adjust}>
              <span>{t("确认层级", "Your tier")}</span>
              {added ? <strong>{tierText(tier, t)}</strong> :
                <select value={tier} aria-label={t("确认层级 ", "Your tier for ") + item.sku} data-edited={tier !== item.tier}
                  onChange={e => {
                    setEdits({ ...edits, [item.id]: e.target.value as Tier });
                    mark([item], true);
                  }}>
                  {tiers.map(value => <option key={value} value={value}>{tierText(value, t)}</option>)}
                </select>}
            </label>
            {added ? <button type="button" className={css.link} onClick={() => open(item.id)}>
              {t("查看策略", "View strategy")}<ChevronRight size={14} aria-hidden />
            </button> : <button type="button" className={css.link} aria-expanded={isOpen}
              onClick={() => setExpanded(isOpen ? undefined : item.id)}>
              {t("推荐理由", "Why this pick")}<ChevronDown size={14} aria-hidden />
            </button>}
          </div>
          {isOpen && !added && <div className={css.reason}>
            <Sparkles size={15} aria-hidden />
            <div><p>{item.reason}</p>
              <small>{item.point}</small>
            </div>
          </div>}
        </article>;
      })}
    </div> : <Empty title={t("没有符合条件的候选商品", "No matching products")} reset={reset} t={t} />}
  </section>;
}
