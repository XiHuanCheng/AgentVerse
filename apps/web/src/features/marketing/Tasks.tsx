import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Clapperboard, FileText, Image as ImageIcon, LayoutGrid, Play, RotateCcw, X } from "lucide-react";
import { channelAliases, channelLabel, languageLabel } from "./data";
import { Feedback } from "./Feedback";
import { readyForVideo, variantLabel } from "./draft";
import { AnimateImage, DownloadAsset, Drawer, Empty, Preview, PreviewImage, SearchBox, UseCopy } from "./MediaPreview";
import type { Kind, Status, Task, Translate, Workspace } from "./types";
import css from "./media.module.css";

type Filter = Status | "active" | "all";
const states: Status[] = ["queued", "running", "review", "done", "failed"];
const kinds: Kind[] = ["video", "image", "copy"];
const icons = { image: ImageIcon, video: Clapperboard, copy: FileText };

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
  const kind = kindLabel(task.draft.kind, t);
  const status = task.status === "running" ? t(kind + "生成中", "Creating " + kind.toLowerCase())
    : task.status === "queued" ? t(kind + "排队中", kind + " queued") : label(task.status, t);
  return <div className={css.progress}>
    <span className={css.status} data-state={task.status}>{status}</span>
    {matches(task, "active") && <div>
      <progress max={100} value={task.progress} aria-label={status} />
      {Math.round(task.progress)}%
    </div>}
  </div>;
}

function Regenerate({ task, w }: { task: Task; w: Workspace }) {
  const { t } = w;
  const [choosing, choose] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const saved = task.status === "done";
  const limit = !saved && task.retries >= 3;
  const needsReview = task.draft.kind === "video" && !readyForVideo(task.draft);
  const kind = kindLabel(task.draft.kind, t);
  const title = t("重新生成" + kind, "Regenerate " + kind.toLowerCase());
  useEffect(() => {
    if (!choosing || !dialog.current) return;
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, [choosing]);
  function start(edit: boolean) {
    choose(false);
    w.regenerate?.(task.id, edit);
  }
  return <>
    <button type="button" className={css.regenerate} disabled={limit} onClick={() => choose(true)}
      aria-haspopup="dialog" title={limit ? t("已达到 3 次重做上限", "No retries left") : title}>
      <RotateCcw size={13} aria-hidden />{limit ? t("已达上限", "Limit reached") : t("重新生成", "Regenerate")}
    </button>
    {choosing && <dialog ref={dialog} className={css.choice} aria-label={title}
      onCancel={event => { event.preventDefault(); choose(false); }}
      onClick={event => { if (event.target === event.currentTarget) choose(false); }}>
      <div>
        <header><h3>{title}</h3>
          <button type="button" className={css.dismiss} aria-label={t("取消", "Cancel")} onClick={() => choose(false)}><X size={17}/></button>
        </header>
        <strong>{task.title}</strong>
        <p>{saved ? t("将创建一条新任务，原任务、评价和已入库素材均保留。", "Creates a new task and keeps the original task, feedback and saved asset.")
          : t(`将替换这版待审核结果，提交后需再次审核。剩余 ${3 - task.retries} 次。`,
              `Replaces this pending result and requires a new review. ${3 - task.retries} attempts left.`)}</p>
        {task.draft.kind === "video" && <p>{needsReview
          ? t("请先在创作中心补全并审核分镜，再生成视频。", "Complete and approve the storyboard in Studio first.")
          : t("沿用原参数将复用已审核分镜。修改分镜需重新审核。", "Reuse approved shots or edit and review them again.")}</p>}
        <small>{t("本地演示使用预制素材，画面可能相同。", "This demo reuses sample media. Visuals may be identical.")}</small>
        <footer>
          {!needsReview && <button className={css.btn} type="button" onClick={() => start(false)}>
            {t("按原参数生成", "Use same settings")}</button>}
          <button type="button" className={css.primary} onClick={() => start(true)}>{t("调整后生成", "Edit first")}</button>
        </footer>
      </div>
    </dialog>}
  </>;
}

function TaskDetails({ task, w, close }: { task: Task; w: Workspace; close(): void }) {
  const { t } = w;
  const { status, draft, id, result, retries } = task;
  const product = w.products.find(p => p.id === draft.productId);
  const finished = status === "done" || status === "review";
  const editable = status === "review" || status === "failed";
  const actions = matches(task, "active") ? null : <>
    {finished && <DownloadAsset asset={result} t={t} />}
    {finished && <Regenerate task={task} w={w} />}
    {status === "failed" && <button type="button" className={css.btn} disabled={retries >= 3} onClick={() => w.redo(id)}>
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
  const [kind, setKind] = useState<Kind | "">("");
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<string>();
  useEffect(() => { setStatus(filter ?? "all"); }, [filter]);
  const selected = w.tasks.find(task => task.id === (taskId ?? opened));
  const filters: Filter[] = status === "active" ? ["all", "active", ...states] : ["all", ...states];
  const products = new Map(w.products.map(product => [product.id, product]));
  const keyword = query.trim().toLowerCase();
  const found = w.tasks.filter(task =>
    [task.id, task.title, kindLabel(task.draft.kind, t), variantLabel(task.draft, t),
      task.draft.productId, ...channelAliases(task.draft.channel), products.get(task.draft.productId)?.name]
      .join(" ").toLowerCase().includes(keyword));
  const tasks = found.filter(task => !kind || task.draft.kind === kind);
  const rows = tasks.filter(task => matches(task, status)).sort((a, b) => b.created - a.created);
  function reset() { setStatus("all"); setKind(""); setQuery(""); }

  return <>
    <div className={css.taskTools}>
      <div className={css.kindTabs} role="group" aria-label={t("生成类型", "Generation type")}>
        {(["", ...kinds] as const).map(item => {
          const Icon = item ? icons[item] : LayoutGrid;
          return <button type="button" key={item} data-kind={item} aria-pressed={kind === item}
            onClick={() => setKind(item)}>
            <Icon size={16} aria-hidden />{item ? kindLabel(item, t) : t("全部类型", "All types")}
            <span>{found.filter(task => !item || task.draft.kind === item).length}</span>
          </button>;
        })}
      </div>
      <SearchBox label={t("搜索任务、商品或平台", "Find tasks, products or platforms")} value={query} change={setQuery} />
    </div>
    <div className={css.toolbar} role="group" aria-label={t("任务状态", "Task status")}>
      {filters.map(item => <button key={item} type="button" onClick={() => setStatus(item)} aria-pressed={status === item}>
        {label(item, t)}<span>{tasks.filter(task => matches(task, item)).length}</span>
      </button>)}
      {(kind || query || status !== "all") && rows.length > 0 &&
        <button type="button" className={css.link} onClick={reset}>{t("重置", "Reset")}</button>}
    </div>
    {rows.length > 0 ? <div className={css.jobs}>
      <div className={css.columns} aria-hidden>
        <span>{t("生成类型", "Type")}</span>
        <span>{t("任务名称", "Task")}</span><span>{t("平台 / 语言", "Platform")}</span>
        <span>{t("任务状态", "Status")}</span><span>{t("提交时间", "Submitted")}</span>
        <span>{t("生成评价", "Feedback")}</span><span>{t("操作", "Actions")}</span>
      </div>
      {rows.map(task => {
        const { draft, result, id } = task;
        const review = task.status === "review";
        const done = task.status === "done";
        const finished = review || done;
        const Icon = icons[draft.kind];
        const product = products.get(draft.productId);
        const poster = (finished && result.poster) || product?.imageUrl || "";
        const feedbackId = result.feedbackId ?? result.id;
        const down = w.feedback?.[feedbackId] === "down";
        const preview = t("预览", "Preview ") + kindLabel(draft.kind, t);
        const seconds = result.renderedSeconds ?? draft.shots.reduce((total, shot) => total + shot.seconds, 0);
        return <article key={id} className={css.row} data-kind={draft.kind} data-disliked={down} aria-label={task.title}>
          <span className={css.kind} data-output-kind={draft.kind}>
            <Icon size={17} aria-hidden />{kindLabel(draft.kind, t)}
          </span>
          <button className={css.name} type="button" aria-haspopup="dialog" onClick={() => setOpened(id)}
            title={(finished ? preview : t("任务详情", "Details")) + " · " + task.title}>
            <span className={css.thumb}>
              {draft.kind === "copy" ? <FileText size={25} aria-hidden /> : <PreviewImage key={poster} url={poster} label="" t={t} />}
              {draft.kind === "video" && finished && <span className={css.play}><Play size={14} fill="currentColor" aria-hidden /></span>}
            </span>
            <span>
              <strong title={task.title}>{task.title}</strong>
              {((draft.kind === "video" && seconds > 0) || task.retries > 0) && <span className={css.taskMeta}>
                {draft.kind === "video" && seconds > 0 && <small>{t(seconds + " 秒", seconds + "s")}</small>}
                {task.retries > 0 && <small>{t("第 " + (task.retries + 1) + " 版", "V" + (task.retries + 1))}</small>}
              </span>}
            </span>
          </button>
          <div className={css.channel}>{channelLabel(draft.channel, t)}<small>{languageLabel(draft.language, t)}</small></div>
          <Progress task={task} t={t} />
          <time dateTime={new Date(task.created).toISOString()}>{date(task, t)}</time>
          {finished ? <Feedback w={w} id={feedbackId} label={t("评价", "Rate ") + task.title} compact />
            : <span className={css.unrated}>{task.status === "failed" ? t("暂无成品", "No result") : t("生成后可评价", "Rate when ready")}</span>}
          <div className={css.taskActions}>
            <button className={css.link} type="button" onClick={() => setOpened(id)} aria-haspopup="dialog">
              {review ? t("去审核", "Review") : done ? t("查看成果", "Result") : t("任务详情", "Details")}
              {!finished && task.status !== "failed" && <ChevronRight size={14} aria-hidden />}
            </button>
            {finished && <Regenerate task={task} w={w} />}
            {task.status === "failed" && <button type="button" className={css.regenerate} disabled={task.retries >= 3}
              onClick={() => w.retry(id)}><RotateCcw size={13} aria-hidden />{t("重试", "Retry")}</button>}
          </div>
        </article>;
      })}
    </div> : <Empty t={t} reset={reset} title={t("没有符合条件的任务", "No matching tasks")} />}
    {selected && <TaskDetails task={selected} w={w} close={() => { setOpened(undefined); close(); }} />}
  </>;
}
