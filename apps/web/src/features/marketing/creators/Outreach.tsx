import { useReducer, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ClipboardList, Mail, PackageCheck, Send, Truck } from "lucide-react";
import { assignment } from "./bundles";
import { AssignedProducts, Contract, CreatorPack, estimate, ForecastTotals } from "./Fulfillment";
import { recommend } from "./campaign";
import { Assistant, Budget, Identity, money, type Context, type Profile } from "./shared";
import { followUp, type Message } from "./workflow";
import css from "./creators.module.css";
import ui from "./outreach.module.css";

function reminder(ctx: Context, row: Profile): Message {
  if (!assignment(ctx.state, row.id)) return followUp(row);
  const name = row.name.split(" ")[0];
  return {
    text: "Hi " + name + "! Thanks for confirming both samples arrived. Could you share a first cut featuring both products or an updated timeline today?",
    translation: name + "，你好！感谢确认两款样品都已收到。今天方便发来双品视频初剪或更新交片日期吗？",
    source: "local",
  };
}

function Editor({ ctx, row, remind }: { ctx: Context; row: Profile; remind: boolean }) {
  const { state, t, save, asset } = ctx;
  const draft = state.drafts[row.id];
  const [revision, edited] = useReducer(n => n + 1, 0);
  const message = remind ? state.reminder ?? reminder(ctx, row) : draft;
  function update(value: Message) {
    if (remind) save({ ...state, reminder: value });
    else save({ ...state, drafts: { ...state.drafts, [row.id]: { ...draft, ...value } } });
  }
  return <section className={css.panel}>
    <div className={css.heading}>
      <div className={css.row}><Mail size={18} /><h2>{remind ? t("催交草稿", "Follow-up") : t("英文邀约", "Invitation")}</h2>
        <small>{message.source === "model" ? t("模型生成", "AI draft") : message.source === "local" ? t("本地模板", "Local template") : t("已编辑", "Edited")}</small>
      </div>
      <Assistant key={revision} ctx={ctx} creatorId={row.id} task={remind ? "remind" : "invite"} rows={[{
        name: row.name, fee: remind ? row.counter ?? row.fee : row.fee, topic: row.topicEn, video: row.video, angle: row.angleEn,
      }]} onResult={update} />
    </div>
    <div className={css.pad}>
      <div className={css.between}><Identity row={row} t={t} /><span className={css.muted}>{row.handle}</span></div>
      <AssignedProducts ctx={ctx} row={row} />
      <textarea className={css.text} rows={remind ? 3 : 5} value={message.text} lang="en"
        aria-label={t("英文私信", "English message")}
        onChange={e => { edited(); update({ text: e.target.value, source: "edited", translation: "" }); }} />
      {message.translation ? <p className={css.translation} lang="zh-CN"><b>{t("中文审核稿", "Chinese translation")}</b>　{message.translation}</p>
        : <small>{t("英文稿已修改，请核对后再模拟发送。", "Edited draft. Review before simulating.")}</small>}
      {!remind && <details className={css.details}>
        <summary><ClipboardList size={16} />{t("15 秒拍摄单", "15s shot list")} · {t("5 个分镜", "5 shots")} · {state.pairs ? t("双品同拍", "Both products") : asset.title}</summary>
        <textarea className={css.text} rows={7} lang="en" aria-label={t("英文拍摄单", "English shot list")} value={draft.brief}
          onChange={e => {
            edited();
            save({ ...state, drafts: { ...state.drafts, [row.id]: { ...draft, brief: e.target.value } } });
          }} />
      </details>}
      {!remind && <div><CreatorPack ctx={ctx} row={row} /></div>}
    </div>
  </section>;
}

function instructions({ state, t }: Context, late: Profile) {
  switch (state.stage) {
    case "invite":
      return state.pairs
        ? t("3 位达人各拍 1 条双品视频，每人收取一次合作费。收到回复后可调整佣金。", "Each creator makes one post for both products and receives one flat fee. Adjust rates after replies.")
        : t("邀约附所选图片和拍摄单，收到回复后可调整佣金并试算收益。", "Includes the reference and shot list. Adjust rates and review profit after replies.");
    case "reply":
      return state.pairs
        ? t("两款共用同一佣金率，按各款扣退款后的销售额计佣。预算仅限制固定合作费，签约后锁定费率。", "Both products share a rate on sales after refunds. The budget covers flat fees. Signing locks rates.")
        : t("预算仅限制固定合作费。签约后锁定报价与佣金率。", "Budget covers flat fees only. Signing locks fees and rates.");
    case "ship":
      return state.pairs
        ? t("给每位达人寄两款样品，各 1 件。随附两款资料、英文话术、双品拍摄单和 5 条匹配短视频。", "Ship one sample of each product with both product sheets, a voiceover, a shared brief and five reference videos.")
        : t("寄样时一并发送商品资料、英文话术、拍摄单和 5 条匹配短视频。", "Ship each sample with product details, a voiceover, shot list and five reference videos.");
    case "transit":
      return t("样品运输中，资料包已发送。签收后查看达人交片进度。", "Samples in transit. Kits sent. Check submissions after delivery.");
    case "due":
      return late.name + t(" 已签收样品，仍未交片。可先审核下方催交草稿。", " received the samples. Review the reminder before following up.");
    case "delivered":
      return t("已收齐模拟交片。验收后查看发布 7 天内的订单回传。", "All drafts received. Approve to see seven-day results.");
  }
}

export function Outreach({ ctx }: { ctx: Context }) {
  const { selected, t, state, save } = ctx;
  const { stage, ids, budget } = state;
  const [active, select] = useState(ids[0]);
  const row = selected.find(c => c.id === active) ?? selected[0];
  const late = selected[selected.length - 1];
  const invite = stage === "invite";
  const reply = stage === "reply";
  const due = stage === "due";
  const bundled = !!state.pairs;
  const estimates = selected.map(c => estimate(ctx, c));
  const fees = Object.fromEntries(estimates.map(({ row, fee }) => [row.id, fee]));
  const [rateErrors, mark] = useState<Record<string, boolean>>({});
  const invalid = ids.some(id => rateErrors[id]);
  const spend = selected.reduce((sum, c) => sum + fees[c.id], 0);
  const adjusted = reply && spend > budget && !bundled
    ? recommend(budget, state.goal, fees, state.last?.goal === state.goal ? state.last.prior : undefined, state.item) : [];
  const valid = selected.every(c => {
    const draft = state.drafts[c.id];
    return draft.text.trim() && draft.brief.trim();
  });
  const back = () => save({ ...state, stage: "pick", drafts: {}, rates: undefined });
  const action = () => {
    if (invite) return <button className={css.primary} disabled={!valid} onClick={() => save({ ...state, stage: "reply" })}>
      <Send size={16} />{t("模拟发送邀约", "Simulate outreach")} · {ids.length}</button>;
    if (reply && spend > budget) return <>
      <p className={css.warning} role="alert">{bundled
        ? t("加价后超预算。6 款商品需分配给 3 位达人，请返回重选 3 人或调整预算。",
            "The counteroffer exceeds the budget. Keep three creators for six products. Go back to reselect or raise the budget.")
        : t("加价后超预算，暂时无法确认。", "Counteroffer exceeds your budget.")}</p>
      {adjusted.length > 0 && <button className={css.primary} onClick={() => save({ ...state, ids: adjusted })}>
        {t("仅保留 ", "Keep ")}{adjusted.map(id => selected.find(c => c.id === id)!.name.split(" ")[0]).join(" + ")}
      </button>}
    </>;
    if (reply) return <button className={css.primary} disabled={invalid} onClick={() => save({
      ...state, stage: "ship", rates: Object.fromEntries(estimates.map(({ row, rate }) => [row.id, rate])),
    })}>
      <Check size={17} />{t("确认合作", "Confirm fees")} · {money(spend)}</button>;
    if (stage === "ship") return <button className={css.primary} onClick={() => save({ ...state, stage: "transit" })}>
      <Truck size={17} />{t("模拟寄样并发送资料包", "Ship samples & send kits")}</button>;
    if (stage === "transit") return <button className={css.primary} onClick={() => save({ ...state, stage: "due" })}>
      <PackageCheck size={17} />{t("模拟签收与交片", "Simulate receipt & drafts")}</button>;
    if (due) return <>
      <button className={css.primary} disabled={state.reminder?.text.trim() === ""} onClick={() => save({
        ...state, stage: "delivered", reminder: state.reminder ?? reminder(ctx, late),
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
          <h2>{reply ? t("达人回复与签约", "Replies & terms") : t("寄样与交片", "Samples & submissions")}</h2>
          <small>{bundled ? t("每人 2 款样品 · 1 条视频", "2 samples & 1 post per creator")
            : reply ? t("佣金按扣退款后销售额计算", "Commission on sales after refunds") : t("每人 1 件样品 · 1 条视频", "1 sample & 1 post per creator")}</small>
        </div>
        <div className={css.pad}>
          {estimates.map(terms => <Contract key={terms.row.id} ctx={ctx} terms={terms}
            follow={due && terms.row.id === late.id}
            validRate={ok => mark(errors => ({ ...errors, [terms.row.id]: !ok }))} />)}
        </div>
      </section>}
      {due && <Editor ctx={ctx} row={late} remind />}
    </div>
    <aside className={css.side}>
      <div className={css.heading}><h2>{invite ? t("建联 Agent", "Outreach agent") : t("投放策略 Agent", "Campaign agent")}</h2>
        <small>{invite ? t("待审核", "To review") : reply ? t("签约前可调佣金", "Adjust rates") : t("费率已锁定", "Rates locked")}</small></div>
      <div className={css.pad + " " + ui.side}>
        <Budget total={spend} limit={budget} t={t} />
        {invite && selected.map(c => <div key={c.id} className={css.fee}>
          {c.name}<b>{money(fees[c.id])}</b>
        </div>)}
        {!invite && <ForecastTotals ctx={ctx} estimates={estimates} />}
        <p>{instructions(ctx, late)}</p>
        {!valid && invite && <p className={css.warning}>{t("请补全所有邀约和拍摄单。", "Complete every message and shot list.")}</p>}
        {action()}
        {(invite || reply) && <button className={bundled && reply && spend > budget ? css.primary : css.note} onClick={back}><ArrowLeft size={14} />{t("重新选人并重建草稿", "Reselect and rebuild drafts")}</button>}
      </div>
    </aside>
  </div>;
}
