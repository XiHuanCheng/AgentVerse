import { useState } from "react";
import { ArrowDown, ArrowUp, Check, CheckCircle2, Circle, Clapperboard, RotateCcw, Sparkles } from "lucide-react";
import { createClientId } from "../../workbench/workspace-state";
import { Feedback } from "./Feedback";
import { languageLabel } from "./data";
import { currentBoard, generateBoard, readyForVideo, validShot } from "./draft";
import type { Product, Shot, Workspace } from "./types";
import css from "./studio.module.css";

function stamp(seconds: number) {
  return String(seconds).padStart(2, "0");
}

export function VideoBoard({ w, product }: { w: Workspace; product: Product }) {
  const { t, draft: d } = w;
  const { shots } = d;
  const [selected, setSelected] = useState(() => Math.max(0, shots.findIndex(s => !s.reviewed)));
  const [replace, setReplace] = useState(false);
  const pos = selected < shots.length ? selected : 0;
  const shot = shots[pos];
  const current = currentBoard(d);
  const ready = readyForVideo(d);
  const count = d.shotCount ?? 6;
  const done = current ? shots.filter(s => s.reviewed).length : 0;
  const legacy = shots.length === 3;
  const canGenerate = !!d.prompt.trim() && !!(d.sellingPoint ?? product.sellingPoint).trim();
  const times = [0];
  for (const s of shots) times.push(times[times.length - 1] + s.seconds);

  function generate() {
    if (!canGenerate) return;
    const next = generateBoard(product, d, t);
    // Preserve the old opening, detail and closing edits when extending a saved three-shot draft.
    if (legacy) {
      [0, 2, count - 1].forEach((index, i) => {
        next.shots[index] = { ...shots[i], seconds: next.shots[index].seconds, reviewed: false };
      });
    }
    setSelected(0);
    setReplace(false);
    w.setDraft({ ...next, boardId: createClientId("board") });
  }

  function edit(changes: Partial<Shot>) {
    w.setDraft({ ...d, shots: shots.map((item, i) => i === pos ? { ...item, ...changes, reviewed: false } : item) });
  }

  function move(to: number) {
    const updated = [...shots];
    updated[pos] = { ...shots[to], reviewed: false };
    updated[to] = { ...shot, reviewed: false };
    w.setDraft({ ...d, shots: updated });
    setSelected(to);
  }

  function review() {
    if (!current || !validShot(shot)) return;
    const updated = shots.map((item, i) => i === pos ? { ...item, reviewed: !item.reviewed } : item);
    w.setDraft({ ...d, shots: updated });
    const next = updated.findIndex((item, i) => !item.reviewed && i > pos);
    const pending = next >= 0 ? next : updated.findIndex(item => !item.reviewed);
    if (!shot.reviewed && pending >= 0) setSelected(pending);
  }

  return <section className={css.panel} aria-label={t("视频分镜", "Storyboard")}>
    <div className={css.line}>
      <h3><Clapperboard size={17} aria-hidden />{t("视频分镜", "Storyboard")}</h3>
      <small>{t("竖屏 9:16 · 15 秒", "Portrait 9:16 · 15 s")}</small>
    </div>
    <div className={css.line}>
      <div className={css.count} role="group" aria-label={t("分镜数量", "Shot count")}>
        {([5, 6] as const).map(n => <button type="button" key={n} aria-pressed={count === n}
          onClick={() => { setReplace(false); w.setDraft({ ...d, shotCount: n }); }}>
          {t(n + " 个镜头", n + " shots")}
        </button>)}
      </div>
      <button type="button" className={shots.length ? css.secondary : css.submit} disabled={!canGenerate || replace}
        onClick={() => shots.length && !legacy ? setReplace(true) : generate()}>
        {shots.length ? <RotateCcw size={14} /> : <Sparkles size={15} />}
        {legacy ? t("扩展分镜", "Extend shots") : shots.length ? t("重新生成分镜", "Regenerate shots") : t("生成分镜", "Generate shots")}
      </button>
    </div>
    {!canGenerate && <p className={css.origin} role="status">{t("请补全商品卖点和创作提示词", "Enter selling points and a creative prompt")}</p>}
    {replace && <div className={css.confirm} role="alert">
      <p>{t("重新生成会替换现有分镜和审核记录。", "Regenerating replaces your edits and approvals.")}</p>
      <div><button type="button" className={css.secondary} onClick={() => setReplace(false)}>{t("取消", "Cancel")}</button>
        <button type="button" className={css.submit} disabled={!canGenerate} onClick={generate}>{t("确认重新生成", "Confirm regeneration")}</button>
      </div>
    </div>}
    {!shot ? <div className={css.plan}>
      <img alt={product.name} src={product.imageUrl} />
      <strong>{product.name}</strong>
      <p>{d.videoReferenceId
        ? t("按参考视频的节奏编排镜头，使用当前商品的卖点和文案。", "Follow the reference pacing with this product’s benefits and copy.")
        : t("按商品卖点编排镜头。也可以先选择爆款视频，参考它的开场和转场。", "Build shots from product benefits, or choose a reference for its opening and transitions.")}</p>
    </div> : <>
      {!current && <p className={css.origin} role="status">{legacy
        ? t("这是旧版三镜头草稿。扩展后会保留原有三镜的文字，请逐镜复核。", "Extend this legacy draft to keep its three edited shots, then review each shot.")
        : t("创作条件已变化，请重新生成分镜后审核。", "Inputs changed. Regenerate the shots before review.")}</p>}
      {d.boardId && <Feedback id={d.boardId} w={w} label={t("对这版分镜满意吗？", "How is this storyboard?")} />}
      <div className={css.reviewHeader} aria-live="polite">
        <strong>{t("人工审核", "Shot review")}</strong>
        <progress value={done} max={shots.length} aria-label={t("分镜审核进度", "Shot review progress")} />
        <span>{done} / {shots.length} {t("已通过", "approved")}</span>
      </div>
      <div className={css.shots} role="group" aria-label={t("分镜时间轴", "Shot timeline")}>
        {shots.map((item, index) => <button key={index} type="button" className={css.shot}
          aria-pressed={pos === index} onClick={() => setSelected(index)}>
          <span>{stamp(times[index])}–{stamp(times[index + 1])}s</span>
          <strong>{item.title.trim() || t("未命名镜头", "Untitled")}</strong>
          <span lang={d.language} title={item.caption}>{item.caption}</span>
          {current && item.reviewed
            ? <CheckCircle2 size={16} className={css.checked} aria-label={t("已通过", "Approved")} />
            : <Circle size={15} aria-label={t("待审核", "Pending")} />}
        </button>)}
      </div>
      <div className={css.editor}>
        <div className={css.line}>
          <strong>{t("镜头 ", "Shot ")}{pos + 1} · {shot.seconds}{t(" 秒", " s")}</strong>
          <div className={css.actions}>
            <button type="button" className={css.link} disabled={!current || pos === 0} onClick={() => move(pos - 1)}>
              <ArrowUp size={13}/>{t("上移", "Up")}</button>
            <button type="button" className={css.link} disabled={!current || pos === shots.length - 1} onClick={() => move(pos + 1)}>
              <ArrowDown size={13}/>{t("下移", "Down")}</button>
          </div>
        </div>
        <label>{t("镜头名称", "Shot name")}
          <input disabled={!current} value={shot.title} maxLength={50} onChange={e => edit({ title: e.target.value })}/>
        </label>
        <label>{languageLabel(d.language, t)}{t("字幕", " caption")}
          <input disabled={!current} lang={d.language} value={shot.caption} maxLength={500} onChange={e => edit({ caption: e.target.value })}/>
        </label>
        <label>{t("画面提示词", "Shot prompt")}
          <textarea disabled={!current} value={shot.prompt} rows={3} maxLength={2500} onChange={e => edit({ prompt: e.target.value })}/>
        </label>
        <div className={css.line}>
          <small>{!validShot(shot) ? t("请补全名称、字幕和画面提示词", "Complete all shot fields")
            : t("修改后需重新审核该镜头", "Edited shots need review")}</small>
          <button type="button" className={css.secondary} disabled={!current || !validShot(shot) || replace} onClick={review}>
            <Check size={14} />{current && shot.reviewed ? t("撤销通过", "Undo approval") : t("通过此镜头", "Approve shot")}
          </button>
        </div>
      </div>
    </>}
    <div className={css.footer}>
      <small>{ready ? t("全部通过 · 成片使用预制样片", "All approved · Uses sample footage")
        : t("逐镜审核通过后才能生成视频", "Approve every shot to generate a video")}</small>
      <button type="button" className={css.submit} disabled={!ready || replace} onClick={() => w.submit(d)}>
        <Sparkles size={16}/>{t("生成视频", "Generate video")}
      </button>
    </div>
  </section>;
}
