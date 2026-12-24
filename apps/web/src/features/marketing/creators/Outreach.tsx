import { useReducer, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ClipboardList, Mail, PackageCheck, Send, Truck } from "lucide-react";
import { recommend } from "./campaign";
import { Assistant, Budget, Identity, money, type Context, type Profile } from "./shared";
import { followUp, type Message } from "./workflow";
import css from "./creators.module.css";

function Editor({ ctx, row, remind }: { ctx: Context; row: Profile; remind: boolean }) {
  const { state, t, save, asset } = ctx;
  const draft = state.drafts[row.id];
  const [revision, edited] = useReducer(n => n + 1, 0);
  const message = remind ? state.reminder ?? followUp(row) : draft;
  function update(value: Message) {
    if (remind) save({ ...state, reminder: value });
    else save({ ...state, drafts: { ...state.drafts, [row.id]: { ...draft, ...value } } });
  }
  return <section className={css.panel}>
    <div className={css.heading}>
      <div className={css.row}><Mail size={18} /><h2>{remind ? t("催交草稿", "Follow-up") : t("英文邀约", "Invitation")}</h2>
        <small>{message.source === "model" ? t("模型生成", "AI draft") : message.source === "local" ? t("本地模板", "Local template") : t("已编辑", "Edited")}</small>
      </div>
      <Assistant key={revision} ctx={ctx} task={remind ? "remind" : "invite"} rows={[{
        name: row.name, fee: remind ? row.counter ?? row.fee : row.fee, topic: row.topicEn, video: row.video, angle: row.angleEn,
      }]} onResult={update} />
    </div>
    <div className={css.pad}>
      <div className={css.between}><Identity row={row} t={t} /><span className={css.muted}>{row.handle}</span></div>
      <textarea className={css.text} rows={remind ? 3 : 5} value={message.text} lang="en"
        aria-label={t("英文私信", "English message")}
        onChange={e => { edited(); update({ text: e.target.value, source: "edited", translation: "" }); }} />
      {message.translation ? <p className={css.translation} lang="zh-CN"><b>{t("中文审核稿", "Chinese translation")}</b>　{message.translation}</p>
        : <small>{t("英文稿已修改，请核对后再模拟发送。", "Edited draft. Review before simulating.")}</small>}
      {!remind && <details className={css.details}>
        <summary><ClipboardList size={16} />{t("15 秒拍摄单", "15s shot list")} · {t("5 个分镜", "5 shots")} · {asset.title}</summary>
        <textarea className={css.text} rows={7} lang="en" aria-label={t("英文拍摄单", "English shot list")} value={draft.brief}
          onChange={e => {
            edited();
            save({ ...state, drafts: { ...state.drafts, [row.id]: { ...draft, brief: e.target.value } } });
          }} />
      </details>}
    </div>
  </section>;
}

export function Outreach({ ctx }: { ctx: Context }) {
  const { selected, t, state, save, asset } = ctx;
  const { stage, ids, budget } = state;
  const [active, select] = useState(ids[0]);
  const row = selected.find(c => c.id === active) ?? selected[0];
  const late = selected[selected.length - 1];
  const invite = stage === "invite";
  const reply = stage === "reply";
  const due = stage === "due";
  const fees = Object.fromEntries(selected.map(c => [c.id, invite ? c.fee : c.counter ?? c.fee]));
  const spend = selected.reduce((sum, c) => sum + fees[c.id], 0);
  const adjusted = recommend(budget, state.goal, fees, state.last?.goal === state.goal ? state.last.prior : undefined, state.item);
  const valid = selected.every(c => {
    const draft = state.drafts[c.id];
    return draft.text.trim() && draft.brief.trim();
  });
  const back = () => save({ ...state, stage: "pick", drafts: {} });
  const waiting = (c: Profile) => due && c.id === late.id;
  const label = (c: Profile) => {
    if (reply) return c.counter ? t("达人加价", "Counteroffer") : t("接受邀约", "Accepted");
    if (stage === "ship") return t("待寄样", "Ready to ship");
    if (stage === "transit") return t("运输中", "In transit");
    if (waiting(c)) return t("已签收 · 待交片", "Received · Awaiting cut");
    return t("已交片", "Submitted");
  };
  const action = () => {
    if (invite) return <button className={css.primary} disabled={!valid} onClick={() => save({ ...state, stage: "reply" })}>
      <Send size={16} />{t("模拟发送邀约", "Simulate outreach")} · {ids.length}</button>;
    if (reply && spend > budget) return <>
      <p className={css.warning} role="alert">{t("加价后超预算，暂时无法确认。", "Counteroffer exceeds your budget.")}</p>
      {adjusted.length > 0 && <button className={css.primary} onClick={() => save({ ...state, ids: adjusted })}>
        {t("仅保留 ", "Keep ")}{adjusted.map(id => selected.find(c => c.id === id)!.name.split(" ")[0]).join(" + ")}
      </button>}
    </>;
    if (reply) return <button className={css.primary} onClick={() => save({ ...state, stage: "ship" })}>
      <Check size={17} />{t("确认合作", "Confirm fees")} · {money(spend)}</button>;
    if (stage === "ship") return <button className={css.primary} onClick={() => save({ ...state, stage: "transit" })}>
      <Truck size={17} />{t("模拟寄样", "Simulate shipping")}</button>;
    if (stage === "transit") return <button className={css.primary} onClick={() => save({ ...state, stage: "due" })}>
      <PackageCheck size={17} />{t("模拟签收与交片", "Simulate receipt & drafts")}</button>;
    if (due) return <>
      <button className={css.primary} disabled={state.reminder?.text.trim() === ""} onClick={() => save({
        ...state, stage: "delivered", reminder: state.reminder ?? followUp(late),
      })}><Send size={16} />{t("模拟催交并收片", "Follow up & receive cut")}</button>
      {selected.length > 1 && <button className={css.note} onClick={() => save({ ...state, stage: "review", missing: late.id })}>
        {t("仅验收并模拟发布已交片内容", "Publish submitted cuts only")}
      </button>}
    </>;
    return <button className={css.primary} onClick={() => save({ ...state, stage: "review" })}>
      {t("验收并模拟发布", "Approve & simulate posts")}<ArrowRight size={17} /></button>;
  };

  return <div className={css.grid}>
    <div className={css.stack}>
      {invite ? <>
        <div className={css.tabs}>{selected.map(c => <button key={c.id} aria-pressed={row.id === c.id} onClick={() => select(c.id)}>
          <Identity row={c} t={t} />
        </button>)}</div>
        <Editor ctx={ctx} row={row} key={row.id} remind={false} />
      </> : <section className={css.panel}>
        <div className={css.heading}>
          <h2>{reply ? t("达人回复", "Creator replies") : t("寄样与交片", "Samples & submissions")}</h2>
          <small>{reply ? t("模拟收件箱", "Mock inbox") : t("每人 1 条视频 · 15 秒", "One 15s post each")}</small>
        </div>
        <div className={css.pad}>
          {selected.map(c => <div key={c.id} className={css.pick}>
            <div className={css.between}>
              <Identity row={c} t={t} />
              <b className={(reply && c.counter) || waiting(c) ? css.warning : css.success}>{label(c)}</b>
            </div>
            {reply ? <p lang="en">{c.counter ?
              "Thanks for reaching out! I can do one sponsored TikTok for " + money(c.counter) + ". Would that fit your budget?" :
              "Love this idea! Happy to do one TikTok for " + money(c.fee) + ". Please send the sample and brief."}</p> :
              <p>{t(c.angle, c.angleEn)}</p>}
            <details className={css.details}><summary>{t("邀约与拍摄单", "Invitation & brief")} · {asset.title}</summary>
              <p lang="en">{state.drafts[c.id].text}</p>
              <p lang="en">{state.drafts[c.id].brief}</p>
              {c.id === late.id && state.reminder && !due && <p lang="en">{state.reminder.text}</p>}
            </details>
          </div>)}
        </div>
      </section>}
      {due && <Editor ctx={ctx} row={late} remind />}
    </div>
    <aside className={css.side}>
      <div className={css.heading}><h2>{invite ? t("建联 Agent", "Outreach agent") : t("投放策略 Agent", "Campaign agent")}</h2>
        <small>{invite ? t("待审核", "To review") : t("按回复报价", "Quoted fees")}</small></div>
      <div className={css.pad}>
        <Budget total={spend} limit={budget} t={t} />
        {selected.map(c => <div key={c.id} className={css.fee}>
          {c.name}<span>{!invite && c.counter && <s>{money(c.fee)}</s>} <b>{money(fees[c.id])}</b></span>
        </div>)}
        <p>{invite ? t("按达人近期视频和商品场景起草。将附上所选图片和拍摄单。", "Based on recent videos and product use. Includes the image and shot list.") :
          reply ? t("核对每位达人的最新报价，确认后锁定本轮合作费。", "Review final fees before locking this plan.") :
          due ? late.name + t(" 已签收样品，仍未交片。可先审核下方催交草稿。", " received the sample. Review the reminder before following up.") :
          stage === "delivered" ? t("已收齐模拟交片。验收后查看发布 7 天内的订单回传。", "All drafts received. Approve to see seven-day results.") :
          t("按已确认的合作名单模拟样品物流。", "Track simulated sample deliveries.")}
        </p>
        {!valid && invite && <p className={css.warning}>{t("请补全所有邀约和拍摄单。", "Complete every message and shot list.")}</p>}
        {action()}
        {(invite || reply) && <button className={css.note} onClick={back}><ArrowLeft size={14} />{t("重新选人并重建草稿", "Reselect and rebuild drafts")}</button>}
      </div>
    </aside>
  </div>;
}
