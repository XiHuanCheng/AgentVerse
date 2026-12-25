import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ArrowRight, CalendarDays, ChartNoAxesCombined, Check, CircleHelp, CirclePlay, Plus, Search, Users, X } from "lucide-react";
import { Drawer, usePanelValue } from "./CreatorPanel";
import { Budget, count, Identity, money, type Context, type Profile } from "./shared";
import { configure, invitation } from "./workflow";
import { creators } from "./campaign";
import { dailyPicks, localDay } from "./daily";
import { VideoMatches } from "./VideoMatches";
import { PairVideos } from "./PairVideos";
import { assignment, bundleDraft, recommendBundle, suggestedPair } from "./bundles";
import css from "./creators.module.css";
import styles from "./discovery.module.css";

function Daily({ ctx, ranked, inspect, toggle, disabled }: {
  ctx: Context; ranked: Profile[]; inspect: (row: Profile) => void;
  toggle: (id: string) => void; disabled: (row: Profile) => boolean;
}) {
  const { t, locale, state: { goal, last, ids } } = ctx;
  const [tier, select] = useState(0);
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const midnight = new Date(today);
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setToday(new Date()), midnight.getTime() - Date.now());
    return () => window.clearTimeout(timer);
  }, [today]);
  const { state } = ctx;
  const preferred = useMemo(() => state.pairs ? recommendBundle(state).ids : [], [state]);
  const tiers = dailyPicks(ranked, localDay(today), last?.goal === goal ? last.prior : undefined, preferred);
  const titles = [t("优先合作", "Top picks"), t("潜力试投", "Trial picks"), t("观察储备", "Watchlist")];
  const explanation = [
    preferred.length ? t("三组商品各推荐一位达人，另选两位候选人", "One creator per pair and two alternatives")
      : goal === "orders" ? t("优先看场景匹配、美国受众和成交率", "Fit, US share and conversion lead")
      : t("优先看美国粉丝规模和互动率", "US reach and engagement lead"),
    t("用更低的合作费测试新场景，优先看每美元对应的评分", "Test new concepts with a high score per dollar"),
    t("轮换展示其他高分达人，先看近期视频再决定是否合作", "Explore other strong profiles and check their latest clips"),
  ];
  return <section className={css.panel + " " + styles.daily} aria-label={t("每日推荐", "Daily picks")}>
    <div className={css.between + " " + styles.head}>
      <div className={css.row}>
        <CalendarDays size={17} aria-hidden />
        <h2>{t("每日推荐", "Daily picks")}</h2>
        <small>{today.toLocaleDateString(locale, { month: "short", day: "numeric" })} · {t("精选 15 人", "15 creators")}</small>
      </div>
      <div className={css.segment + " " + styles.levels} role="group" aria-label={t("推荐分层", "Tiers")}>
        {titles.map((title, i) => <button key={title} type="button" aria-pressed={tier === i}
          onClick={() => select(i)}>{title} <span>{tiers[i].length}</span></button>)}
      </div>
    </div>
    <small className={styles.caption}>{explanation[tier]}{t("，每日更新。", ". Updated daily.")}</small>
    <ul className={styles.cards} aria-label={titles[tier]} key={tier}>
      {tiers[tier].map(c => {
        const added = ids.includes(c.id);
        const action = added ? t("移出名单", "Remove") : !c.affordable ? t("超预算", "Over budget")
          : ids.length >= 3 ? t("已选 3 位", "Shortlist full") : t("加入名单", "Add");
        return <li key={c.id} className={styles.card} data-selected={added}>
          <button className={styles.person} onClick={() => inspect(c)}>
            <Identity row={c} t={t} />
            <span className={styles.metric}>
              {!c.affordable ? <span className={css.warning}>{t("超预算", "Over")}</span> :
                goal === "orders" ? t("成交 ", "CVR ") + c.conversion + "%" : t("美国 ", "US ") + c.us + "%"}
              <b>{money(c.fee)}</b>
            </span>
          </button>
          <button className={styles.video} onClick={() => inspect(c)} aria-label={c.name + t(" 的 5 条视频", " · 5 videos")}>
            <CirclePlay size={14} aria-hidden />{t("5 条视频", "5 videos")}
          </button>
          <button className={styles.add} disabled={disabled(c)} aria-pressed={added} onClick={() => toggle(c.id)}
            title={action} aria-label={action + " · " + c.name}>{added ? <Check size={14} /> : <Plus size={14} />}</button>
        </li>;
      })}
    </ul>
  </section>;
}

export function Discovery({ ctx, ranked }: { ctx: Context; ranked: Profile[] }) {
  const { t, save, state, offer, selected } = ctx;
  const { ids, budget, goal, item, last } = state;
  const [query, search] = useState("");
  const [expanded, expand] = useState(false);
  const [profile, inspect] = usePanelValue<Profile | undefined>(undefined);
  const [weights, showWeights] = usePanelValue(false);
  const filtered = ranked.filter(c => [c.name, c.handle, c.topic, c.topicEn].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const spend = selected.reduce((sum, c) => sum + c.fee, 0);
  const bundled = !!state.pairs;
  const slots = selected.map(row => ({ row, pair: bundled ? assignment(state, row.id) : undefined }));
  // The displayed profile already contains its pair score. Match against the original affinity.
  const profilePair = bundled && profile ? suggestedPair(state, creators.find(c => c.id === profile.id)!) : undefined;
  const ready = bundled ? ids.length === 3 && slots.every(slot => slot.pair) : ids.length > 0;
  const minimum = ranked.map(row => row.fee).sort((a, b) => a - b).slice(0, bundled ? 3 : 1)
    .reduce((sum, fee) => sum + fee, 0);
  const restore = () => save(bundled ? recommendBundle(state) : configure(state, budget, goal, item, state.assetId));
  const toggle = (id: string) => save({
    ...state, ids: ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id],
  });
  const disabled = (c: Profile) => !ids.includes(c.id) && (ids.length >= 3 || !c.affordable);
  const pairRules = goal === "orders"
    ? t("双品场景 50% · 美国受众 15% · 历史成交率 25% · 互动率 10%", "Pair fit 50% · US share 15% · Conversion 25% · Engagement 10%")
    : t("双品场景 30% · 美国受众 15% · 美国粉丝数 45% · 互动率 10%", "Pair fit 30% · US share 15% · US followers 45% · Engagement 10%");
  const rules = goal === "orders"
    ? t("拍摄场景 35% · 美国受众 25% · 历史成交率 30% · 互动率 10%", "Content fit 35% · US share 25% · Conversion 30% · Engagement 10%")
    : t("拍摄场景 20% · 美国受众 20% · 美国粉丝数 45% · 互动率 15%", "Content fit 20% · US share 20% · US followers 45% · Engagement 15%");
  const start = () => save({
    ...state, stage: "invite",
    drafts: Object.fromEntries(slots.map(({ row, pair }) => [
      row.id, pair ? bundleDraft(row, pair, ctx.catalog, t) : invitation(row, offer, t),
    ])),
  });
  return <>
    {last && <div className={css.notice}><ChartNoAxesCombined size={18} />
      {t("上轮实绩", "Last round")} · {last.evidence}　
      {last.goal === goal ? t("已按上轮效率修正推荐。", "Recommendations adjusted for performance.") : t("目标已切换，使用基础评分。", "New goal. Using base scores.")}
    </div>}
    <div className={css.grid}>
      <div className={css.stack + " " + styles.profiles}>
        <Daily ctx={ctx} ranked={ranked} inspect={inspect} toggle={toggle} disabled={disabled} />
        <section className={css.panel + " " + styles.library}>
          <div className={css.heading}>
            <div className={css.row}><Users size={18} /><h2>{t("达人库", "Creators")}</h2><span className={css.muted}>{filtered.length}</span></div>
            <label className={css.search}><Search size={15} />
              <input type="search" value={query} onChange={e => search(e.target.value)}
                placeholder={t("搜索达人或领域", "Name or topic")} aria-label={t("搜索达人或领域", "Name or topic")} />
            </label>
          </div>
          <div className={css.scroll + " " + styles.scroll} data-expanded={expanded}>
            <table className={css.table}>
              <thead><tr>
                <th>{t("达人 / 领域", "Creator")}</th><th>{t("粉丝数", "Fans")}</th>
                <th>{t("美国受众", "US share")}</th><th className={css.extra}>{t("互动率", "Engagement")}</th>
                <th>{t("成交率", "CVR")}</th><th>{t("报价", "Quote")}</th>
                <th><button className={css.link} onClick={() => showWeights(true)}>{t("评分", "Score")}<CircleHelp size={13} /></button></th>
              </tr></thead>
              <tbody>{filtered.map(c => <tr key={c.id} data-active={ids.includes(c.id)}>
                <td><div className={css.row}>
                  <input type="checkbox" aria-label={c.name} checked={ids.includes(c.id)} disabled={disabled(c)} onChange={() => toggle(c.id)} />
                  <button className={css.name} onClick={() => inspect(c)}><Identity row={c} t={t} /></button>
                </div></td>
                <td>{t(+(c.followers / 10000).toFixed(1) + "万", count(c.followers / 1000) + "K")}</td>
                <td>{c.us}%</td><td className={css.extra}>{c.engagement}%</td><td>{c.conversion}%</td>
                <td className={!c.affordable ? css.warning : undefined}>{money(c.fee)}{!c.affordable && <small>{t("超预算", "Over")}</small>}</td>
                <td><button className={css.score} data-good={c.score >= 80} onClick={() => inspect(c)} aria-label={c.name + " · " + c.score}>{c.score}</button></td>
              </tr>)}</tbody>
            </table>
          </div>
          {!filtered.length && <p className={css.pad}>{t("没有匹配的达人。", "No matches. ")} <button className={css.link} onClick={() => search("")}>{t("清空搜索", "Clear search")}</button></p>}
          {filtered.length > 8 && <button className={styles.expand} aria-expanded={expanded} onClick={() => expand(!expanded)}>
            {expanded ? t("收起列表", "Collapse list") : t("展开全部 " + filtered.length + " 位达人", "Show all " + filtered.length + " creators")}
          </button>}
        </section>
      </div>
      <aside className={css.side + (bundled ? " " + styles.paired : "")}>
        <div className={css.heading}>
          <div className={css.row}><ChartNoAxesCombined size={19} /><h2>{t("合作组合", "Shortlist")} · {ids.length}/3</h2></div>
          <button className={css.link} onClick={restore}>{t("恢复推荐", "Restore picks")}</button>
        </div>
        <div className={css.pad}>
          <Budget total={spend} limit={budget} t={t} />
          {slots.map(({ row: c, pair }) => <div className={css.pick + (pair ? " " + styles.slot : "")} key={c.id}>
            <div className={css.between}>
              <button className={css.name} onClick={() => inspect(c)}><Identity row={c} t={t} /></button>
              <span className={css.row}><b>{money(c.fee)}</b><button className={css.icon} aria-label={t("移除 ", "Remove ") + c.name} onClick={() => toggle(c.id)}><X size={15} /></button></span>
            </div>
            {pair ? <ul className={styles.products} aria-label={c.name + t(" 的合作商品", " products")}>
              {pair.map((sku, index) => {
                const { product } = ctx.catalog[sku];
                const label = index === 0 ? t("主推款", "Lead") : t("搭配款", "Companion");
                return <li key={sku} title={label + " · " + product.name}>
                  <img alt="" src={product.imageUrl} width={27} height={27} />
                  <span>{product.name}</span>
                </li>;
              })}
            </ul> : <p>{t(c.angle, c.angleEn)}</p>}
          </div>)}
          {bundled && ids.length < 3 && <p role="status" className={styles.missing}>
            {budget < minimum
              ? t("3 位达人的最低固定费合计 " + money(minimum) + "，请提高预算。", "Raise the budget to at least " + money(minimum) + " for three creators.")
              : t("还需选择 " + (3 - ids.length) + " 位达人，每位合作两款商品。", "Choose " + (3 - ids.length) + " more. Each creator features two products.")}
          </p>}
          {!bundled && !ids.length && <p role="status">{budget < minimum ? t("最低合作费为 " + money(minimum) + "，请提高预算。", "Minimum fee is " + money(minimum) + ". Increase your budget.") : t("勾选左侧达人，最多 3 位。", "Choose up to three creators.")}</p>}
          {spend > budget && <p className={css.warning} role="alert">{bundled
            ? t("请更换报价更低的达人或提高预算。", "Choose less expensive creators or raise the budget.")
            : t("请移除一位达人或提高预算。", "Remove a creator or raise the budget.")}</p>}
          {bundled && <button className={styles.adjust} aria-label={t("调整商品分配", "Reassign products")} aria-haspopup="dialog" onClick={() => ctx.editPairs?.()} disabled={!ready}>
            <ArrowLeftRight size={15} aria-hidden />{t("调整商品分配", "Reassign products")}
            <span>{t("Agent / 手动", "Agent / Manual")}</span>
          </button>}
          <button className={css.primary} disabled={!ready || spend > budget} onClick={start}>{t("生成邀约与拍摄单", "Prepare invitations")}<ArrowRight size={17} /></button>
          <button className={css.note} onClick={() => showWeights(true)}><CircleHelp size={14} />{t("筛选 Agent 如何推荐？", "How are picks ranked?")}</button>
        </div>
      </aside>
    </div>
    {(profile || weights) && <Drawer key={profile?.id ?? "rules"} title={profile ? t("达人画像", "Creator profile") : t("筛选 Agent · 评分规则", "Matching rules")}
      t={t} close={() => { inspect(undefined); showWeights(false); }} actions={profile && <button className={css.primary}
        disabled={disabled(profile)} onClick={() => { toggle(profile.id); inspect(undefined); }}>
        {ids.includes(profile.id) ? t("移出名单", "Remove") : !profile.affordable ? t("超出总预算", "Over budget") : ids.length >= 3 ? t("已选 3 位", "Shortlist full") : t("加入名单", "Add creator")}
      </button>}>
      <div className={css.stack}>
        {profile && <>
          <div className={css.between}><Identity row={profile} t={t} />{profile.handle}</div>
          <h2>{profile.score} {t("分", "points")} · {money(profile.fee)}</h2>
          {profilePair ? <p>{ids.includes(profile.id) ? t("已分配", "Assigned") : t("建议搭配", "Suggested pair")} · {profilePair.map(key => ctx.catalog[key].product.name).join(" + ")}</p>
            : <p>{t(profile.why, profile.whyEn)}</p>}
          <div className={css.stats}>
            {[[t("粉丝", "Followers"), count(profile.followers)], [t("美国受众", "US share"), profile.us + "%"],
              [t("互动率", "Engagement"), profile.engagement + "%"], [t("历史成交率", "Conversion"), profile.conversion + "%"]].map(([label, value]) =>
              <div key={label}><small>{label}</small><strong>{value}</strong></div>)}
          </div>
          {profilePair ? <PairVideos row={profile} pair={profilePair} t={t} /> : <VideoMatches row={profile} item={item} t={t} />}
          <h3>{t("拍摄建议", "Concept")} · {t("场景匹配", "Fit")} {profile.fit}/100</h3><p>{t(profile.angle, profile.angleEn)}</p>
        </>}
        <h3 className={css.row}><Check size={16} />{t("规则评分", "Rule-based score")}</h3>
        {!profile && <p>{bundled
          ? t("优先合作先匹配三组商品，每组推荐一位。潜力试投按得分除以报价排序。两层各留三位，另两位每日轮换。观察储备每日轮换五位。", "Top picks use one match per pair. Trial picks use points per dollar. Each tier retains three and rotates two daily. The watchlist rotates five more.")
          : t("每日推荐优先展示预算内达人。优先合作按目标得分排序，潜力试投按得分除以报价排序。两层各保留前 3 位，再每日轮换 2 位。观察储备从余下高分达人中每日轮换 5 位。", "Affordable creators appear first. Top picks use objective scores. Trial picks use points per dollar. Each tier retains three and rotates two daily. The watchlist cycles through five other high scorers.")}</p>}
        <p>{bundled ? pairRules : rules}</p>
        <p>{t("成交率按历史点击成交计算。互动率 8%、成交率 5%、美国粉丝 50 万分别对应单项满分。", "Conversion is orders per click. Scores cap at 8% engagement, 5% conversion and 500K US followers.")}</p>
        {bundled ? <p>{t("双品场景分由主推款 60% 和搭配款 40% 加权计算。六款商品各出现一次。选满三位并确认总报价在固定费预算内，即可生成邀约。", "Pair fit weighs the lead product at 60% and the companion at 40%. Cover all six products once with three creators within your fixed-fee budget.")}</p> :
          <p>{t("比较预算内所有 1 至 3 人组合，选总分最高的一组，同分优先低价。目标不变时，按上轮每美元产出对组合评分加减最多 25 分，表内保留基础分。", "Compare all groups of up to three. Maximize total points within budget, breaking ties by cost. For the same goal, last round’s results per dollar adjust each base score by up to 25 points.")}</p>}
      </div>
    </Drawer>}
  </>;
}
