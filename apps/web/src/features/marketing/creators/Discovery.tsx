import { useState } from "react";
import { ArrowRight, ChartNoAxesCombined, Check, CircleHelp, Search, Users, X } from "lucide-react";
import { Drawer } from "../MediaPreview";
import { Budget, count, Identity, money, type Context, type Profile } from "./shared";
import { configure, invitation } from "./workflow";
import css from "./creators.module.css";

export function Discovery({ ctx, ranked }: { ctx: Context; ranked: Profile[] }) {
  const { t, save, state, offer, selected } = ctx;
  const { ids, budget, goal, item, last } = state;
  const [query, search] = useState("");
  const [profile, inspect] = useState<Profile>();
  const [weights, showWeights] = useState(false);
  const filtered = ranked.filter(c => [c.name, c.handle, c.topic, c.topicEn].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const spend = selected.reduce((sum, c) => sum + c.fee, 0);
  const toggle = (id: string) => save({
    ...state, ids: ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id],
  });
  const disabled = (c: Profile) => !ids.includes(c.id) && (ids.length >= 3 || !c.affordable);
  const rules = goal === "orders"
    ? t("拍摄场景 35% · 美国受众 25% · 历史成交率 30% · 互动率 10%", "Content fit 35% · US share 25% · Conversion 30% · Engagement 10%")
    : t("拍摄场景 20% · 美国受众 20% · 美国粉丝数 45% · 互动率 15%", "Content fit 20% · US share 20% · US followers 45% · Engagement 15%");
  const start = () => save({
    ...state, stage: "invite",
    drafts: Object.fromEntries(selected.map(c => [c.id, invitation(c, offer, t)])),
  });
  return <>
    {last && <div className={css.notice}><ChartNoAxesCombined size={18} />
      {t("上轮实绩", "Last round")} · {last.evidence}　
      {last.goal === goal ? t("已按上轮效率修正推荐。", "Recommendations adjusted for performance.") : t("目标已切换，使用基础评分。", "New goal. Using base scores.")}
    </div>}
    <div className={css.grid}>
      <section className={css.panel}>
        <div className={css.heading}>
          <div className={css.row}><Users size={18} /><h2>{t("达人库", "Creators")}</h2><span className={css.muted}>{filtered.length}</span></div>
          <label className={css.search}><Search size={15} />
            <input type="search" value={query} onChange={e => search(e.target.value)}
              placeholder={t("搜索达人或领域", "Name or topic")} aria-label={t("搜索达人或领域", "Name or topic")} />
          </label>
        </div>
        <div className={css.scroll}>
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
      </section>
      <aside className={css.side}>
        <div className={css.heading}>
          <div className={css.row}><ChartNoAxesCombined size={19} /><h2>{t("合作组合", "Shortlist")} · {ids.length}/3</h2></div>
          <button className={css.link} onClick={() => save(configure(state, budget, goal, item, state.assetId))}>{t("恢复推荐", "Restore picks")}</button>
        </div>
        <div className={css.pad}>
          <Budget total={spend} limit={budget} t={t} />
          {selected.map(c => <div className={css.pick} key={c.id}>
            <div className={css.between}>
              <button className={css.name} onClick={() => inspect(c)}><Identity row={c} t={t} /></button>
              <span className={css.row}><b>{money(c.fee)}</b><button className={css.icon} aria-label={t("移除 ", "Remove ") + c.name} onClick={() => toggle(c.id)}><X size={15} /></button></span>
            </div>
            <p>{t(c.angle, c.angleEn)}</p>
          </div>)}
          {!ids.length && <p role="status">{budget < 580 ? t("最低合作费为 $580，请提高预算。", "Minimum fee is $580. Increase your budget.") : t("勾选左侧达人，最多 3 位。", "Choose up to three creators.")}</p>}
          {spend > budget && <p className={css.warning} role="alert">{t("请移除一位达人或提高预算。", "Remove a creator or raise the budget.")}</p>}
          <button className={css.primary} disabled={!ids.length || spend > budget} onClick={start}>{t("生成邀约与拍摄单", "Prepare invitations")}<ArrowRight size={17} /></button>
          <button className={css.note} onClick={() => showWeights(true)}><CircleHelp size={14} />{t("筛选 Agent 如何推荐？", "How are picks ranked?")}</button>
        </div>
      </aside>
    </div>
    {(profile || weights) && <Drawer title={profile ? t("达人画像", "Creator profile") : t("筛选 Agent · 评分规则", "Matching rules")}
      t={t} close={() => { inspect(undefined); showWeights(false); }} actions={profile && <button className={css.primary}
        disabled={disabled(profile)} onClick={() => { toggle(profile.id); inspect(undefined); }}>
        {ids.includes(profile.id) ? t("移出名单", "Remove") : !profile.affordable ? t("超出总预算", "Over budget") : ids.length >= 3 ? t("已选 3 位", "Shortlist full") : t("加入名单", "Add creator")}
      </button>}>
      <div className={css.stack}>
        {profile && <>
          <div className={css.between}><Identity row={profile} t={t} />{profile.handle}</div>
          <h2>{profile.score} {t("分", "points")} · {money(profile.fee)}</h2>
          <p>{t(profile.why, profile.whyEn)}</p>
          <div className={css.stats}>
            {[[t("粉丝", "Followers"), count(profile.followers)], [t("美国受众", "US share"), profile.us + "%"],
              [t("互动率", "Engagement"), profile.engagement + "%"], [t("历史成交率", "Conversion"), profile.conversion + "%"]].map(([label, value]) =>
              <div key={label}><small>{label}</small><strong>{value}</strong></div>)}
          </div>
          <h3>{t("近期视频", "Recent video")}</h3><p lang="en">{profile.video}</p>
          <h3>{t("拍摄建议", "Concept")} · {t("场景匹配", "Fit")} {profile.fit}/100</h3><p>{t(profile.angle, profile.angleEn)}</p>
        </>}
        <h3 className={css.row}><Check size={16} />{t("规则评分", "Rule-based score")}</h3><p>{rules}</p>
        <p>{t("成交率按历史点击成交计算。互动率 8%、成交率 5%、美国粉丝 50 万分别对应单项满分。", "Conversion is orders per click. Scores cap at 8% engagement, 5% conversion and 500K US followers.")}</p>
        <p>{t("比较预算内所有 1 至 3 人组合，选总分最高的一组，同分优先低价。目标不变时，按上轮每美元产出对组合评分加减最多 25 分，表内保留基础分。", "Compare all groups of up to three. Maximize total points within budget, breaking ties by cost. For the same goal, last round’s results per dollar adjust each base score by up to 25 points.")}</p>
      </div>
    </Drawer>}
  </>;
}
