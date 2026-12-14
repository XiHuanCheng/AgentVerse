import { useEffect, useState } from "react";
import { Check, ChevronRight, RotateCcw } from "lucide-react";
import { channelAliases, channelLabel, languageLabel } from "./data";
import { Feedback } from "./Feedback";
import { variantLabel } from "./draft";
import { AnimateImage, DownloadAsset, Drawer, Empty, Preview, PreviewImage, SearchBox, UseCopy } from "./MediaPreview";
import type { Kind, Status, Task, Translate, Workspace } from "./types";
import css from "./media.module.css";

type Filter = Status | "active" | "all";
const states: Status[] = ["queued", "running", "review", "done", "failed"];
const kinds: Kind[] = ["image", "video", "copy"];

function label(filter: Filter, t: Translate) {
  return {
    all: t("全部", "All"), active: t("进行中", "Active"),
    queued: t("排队中", "Queued"), running: t("生成中", "Generating"),
    review: t("待审核", "In review"), done: t("已完成", "Completed"), failed: t("失败", "Failed"),
  }[filter];
}

function kindLabel(kind: Kind, t: Translate) {
  return { image: t("图片", "Image"), video: t("视频", "Video"), copy: t("文案", "Copy") }[kind];
}

function matches(task: Task, filter: Filter) {
  return filter === "all" || task.status === filter ||
    (filter === "active" && (task.status === "queued" || task.status === "running"));
}

function date(task: Task, t: Translate) {
  return new Date(task.created).toLocaleString(t("zh-CN", "en-GB"), {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

function Progress({ task, t }: { task: Task; t: Translate }) {
  const status = label(task.status, t);
  return <div className={css.progress}>
    <span className={css.status} data-state={task.status}>{status}</span>
    {matches(task, "active") && <div>
      <progress max={100} value={task.progress} aria-label={status} />
      {Math.round(task.progress)}%
    </div>}
  </div>;
}

function TaskDetails({ task, w, close }: { task: Task; w: Workspace; close(): void }) {
  const { t } = w;
  const { status, draft, id, result, retries } = task;
  const product = w.products.find(p => p.id === draft.productId);
  const finished = status === "done" || status === "review";
  const editable = status === "review" || status === "failed";
  const actions = matches(task, "active") ? null : <>
    {finished && <DownloadAsset asset={result} t={t} />}
    {editable && <button type="button" className={css.btn} disabled={retries >= 3} onClick={() => w.redo(id)}>
      <RotateCcw size={14} aria-hidden />{t("重做", "Redo")} ({retries}/3)
    </button>}
    {status === "failed" && <button type="button" className={css.primary} disabled={retries >= 3}
      onClick={() => w.retry(id)}>{t("重试", "Retry")}</button>}
    {status === "review" && <button type="button" className={css.primary} onClick={() => w.review(id)}>
      <Check size={15} aria-hidden />{t("审核入库", "Approve and save")}
    </button>}
    {status === "done" && <>
      <UseCopy asset={result} w={w} />
      <AnimateImage asset={result} w={w} />
      <button type="button" className={css.primary} onClick={() => w.viewAsset(result.id)}>
        {t("查看素材", "View asset")}<ChevronRight size={15} aria-hidden />
      </button>
    </>}
  </>;
  return <Drawer title={task.title} t={t} close={close} actions={actions}>
    <div className={css.summary}><Progress task={task} t={t} /><span>{date(task, t)}</span></div>
    {finished && <Preview asset={result} t={t} />}
    {finished && <Feedback w={w} id={result.feedbackId ?? result.id} label={t("对本次生成满意吗？", "How is this result?")} />}
    {status === "failed" && <p className={css.error}>
      {t("本次生成失败，未产出素材。", "Generation failed. No asset was produced.")}
      {retries < 3 && t("可直接重试，或重做并调整提示词。", " Retry or edit your prompt and redo.")}
    </p>}
    {editable && retries >= 3 && <p className={css.error}>{t("已达到 3 次重做上限。", "All 3 retries have been used.")}</p>}
    <dl className={css.facts}>
      <div><dt>{t("关联商品", "Product")}</dt><dd>{product?.name ?? draft.productId}</dd></div>
      <div><dt>{t("生成类型", "Type")}</dt><dd>{kindLabel(draft.kind, t)} · {variantLabel(draft, t)}</dd></div>
      <div><dt>{t("投放平台", "Platform")}</dt><dd>{channelLabel(draft.channel, t)}</dd></div>
      <div><dt>{t("文案语言", "Language")}</dt><dd>{languageLabel(draft.language, t)}</dd></div>
    </dl>
    {draft.copyText && draft.kind !== "copy" && <section>
      <h3>{t("营销文案", "Marketing copy")}</h3><p lang={draft.language}>{draft.copyText}</p>
    </section>}
    {draft.kind === "video" && <section>
      <h3>{t("视频分镜", "Storyboard")} · {draft.shots.length} {t("镜", "shots")}</h3>
      <p>{w.assets.find(a => a.id === draft.videoReferenceId)?.title ?? t("按商品信息编排", "Based on product details")}
        {draft.shots.length > 0 && draft.shots.every(s => s.reviewed) && t(" · 分镜已审核", " · Shots approved")}</p>
    </section>}
    <section><h3>{t("提示词", "Prompt")}</h3><p>{draft.prompt}</p></section>
    {draft.kind === "video" && draft.shots.map((shot, i) => <section key={i}>
      <h3>{i + 1} · {shot.title} · {shot.seconds}s</h3>
      <p>{shot.prompt}</p><p lang={draft.language}>{shot.caption}</p>
    </section>)}
    <small className={css.id}>{t("任务编号", "Task ID")} · {id}</small>
  </Drawer>;
}

export function Tasks({ w, taskId, filter, close }: {
  w: Workspace; taskId?: string; filter?: Status | "active"; close(): void;
}) {
  const { t } = w;
  const [status, setStatus] = useState<Filter>(filter ?? "all");
  const [kind, setKind] = useState("");
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<string>();
  useEffect(() => { setStatus(filter ?? "all"); }, [filter]);
  const selected = w.tasks.find(task => task.id === (taskId ?? opened));
  const filters: Filter[] = status === "active" ? ["all", "active", ...states] : ["all", ...states];
  const products = new Map(w.products.map(product => [product.id, product]));
  const keyword = query.trim().toLowerCase();
  const tasks = w.tasks.filter(task =>
    (!kind || task.draft.kind === kind) &&
    [task.id, task.title, task.draft.productId, ...channelAliases(task.draft.channel), products.get(task.draft.productId)?.name]
      .join(" ").toLowerCase().includes(keyword));
  const rows = tasks.filter(task => matches(task, status)).sort((a, b) => b.created - a.created);
  function reset() { setStatus("all"); setKind(""); setQuery(""); }

  return <>
    <div className={css.toolbar} role="group" aria-label={t("任务状态", "Task status")}>
      {filters.map(item => <button key={item} type="button" onClick={() => setStatus(item)} aria-pressed={status === item}>
        {label(item, t)}<span>{tasks.filter(task => matches(task, item)).length}</span>
      </button>)}
    </div>
    <div className={css.filters}>
      <SearchBox label={t("搜索任务、商品或平台", "Find tasks, products or platforms")} value={query} change={setQuery} />
      <select aria-label={t("生成类型", "Generation type")} value={kind} onChange={e => setKind(e.target.value)}>
        <option value="">{t("全部类型", "All types")}</option>
        {kinds.map(item => <option key={item} value={item}>{kindLabel(item, t)}</option>)}
      </select>
      {(kind || query || status !== "all") && rows.length > 0 &&
        <button type="button" className={css.link} onClick={reset}>{t("重置", "Reset")}</button>}
    </div>
    {rows.length > 0 ? <div className={css.jobs}>
      <div className={css.columns} aria-hidden>
        <span>{t("生成任务", "Generation task")}</span><span>{t("平台与语言", "Platform")}</span>
        <span>{t("任务状态", "Status")}</span><span>{t("提交时间", "Submitted")}</span><span>{t("操作", "Action")}</span>
      </div>
      {rows.map(task => {
        const { draft, result, id } = task;
        const review = task.status === "review";
        const done = task.status === "done";
        const product = products.get(draft.productId);
        const poster = ((review || done) && result.poster) || product?.imageUrl || "";
        return <article key={id} className={css.row}>
          <button className={css.name} type="button" aria-haspopup="dialog" onClick={() => setOpened(id)}>
            <span className={css.thumb}><PreviewImage key={poster} url={poster} label="" t={t} /></span>
            <span><strong title={task.title}>{task.title}</strong>
              <small>{kindLabel(draft.kind, t)} · {variantLabel(draft, t)}</small></span>
          </button>
          <div className={css.channel}>{channelLabel(draft.channel, t)}<small>{languageLabel(draft.language, t)}</small></div>
          <Progress task={task} t={t} />
          <time dateTime={new Date(task.created).toISOString()}>{date(task, t)}</time>
          <button className={css.link} type="button" onClick={() => setOpened(id)} aria-haspopup="dialog">
            {review ? t("去审核", "Review") : done ? t("查看成果", "Result") : t("任务详情", "Details")}
            <ChevronRight size={14} aria-hidden />
          </button>
        </article>;
      })}
    </div> : <Empty t={t} reset={reset} title={t("没有符合条件的任务", "No matching tasks")} />}
    {selected && <TaskDetails task={selected} w={w} close={() => { setOpened(undefined); close(); }} />}
  </>;
}
