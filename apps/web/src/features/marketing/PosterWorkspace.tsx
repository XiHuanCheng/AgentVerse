"use client";

import { useRef, useState } from "react";
import { Check, Download, RefreshCw } from "lucide-react";
import { channelLabel, channelOptions, languageLabel, localizedCopy } from "./data";
import { draftCopy, makeDraft } from "./draft";
import { posterApi, posterImage, posterPending, prepareRequest, readIntent, saveIntent, type PosterJob } from "./poster-jobs";
import type { Draft, Language, Product, Translate } from "./types";
import { usePosterJobs } from "./use-poster-jobs";
import css from "./posters.module.css";

type Props = { products: Product[]; initial?: Draft; t: Translate; scopeKey: string };
const languages: Language[] = ["ja", "th", "vi", "en"];

function status(job: PosterJob, t: Translate) {
  switch (job.status) {
    case "queued": return t("排队中", "Queued");
    case "running": return t("合成中", "Rendering");
    case "failed": return t("合成失败", "Failed");
    case "canceled": return t("已取消", "Canceled");
    case "completed": return job.reviewed ? t("审核通过", "Approved") : t("待审核", "For review");
  }
}

function draftFor(product: Product, t: Translate, input?: Partial<Draft>) {
  const d = makeDraft(product, {
    kind: "image", variant: "poster", language: input?.language, channel: input?.channel,
  }, t);
  return { ...d, copyText: input?.copyText?.trim() || draftCopy(d) };
}

export function PosterWorkspace({ products, initial, t, scopeKey }: Props) {
  const { enabled, jobs, current, select, command, busy, syncFailed, actionFailed, refresh } = usePosterJobs();
  const key = "agentverse:marketing:poster-intent:" + scopeKey;
  const [saved] = useState(() => readIntent(key));
  const intent = useRef(saved);
  const product = (id?: string) => products.find(item => item.id === id) ?? products[0];
  const [draft, setDraft] = useState<Draft>(() => {
    if (!initial && saved) return saved.draft;
    return draftFor(product(initial?.productId), t, initial);
  });
  const copy = draft.copyText?.trim() ?? "";
  const image = current && posterImage(current);
  const attempt = current && (current.status === "queued" ? current.attempt + 1 : current.attempt);
  const duplicate = jobs.find(job => posterPending(job) && job.draft.productId === draft.productId &&
    job.draft.language === draft.language && job.draft.channel === draft.channel && job.draft.copyText === copy);
  const canSubmit = enabled && !busy && !syncFailed && !duplicate && copy.length > 0 && copy.length <= 500;

  async function submit() {
    if (!canSubmit) return;
    const request = prepareRequest({ ...draft, copyText: copy }, intent.current);
    intent.current = request;
    saveIntent(key, request);
    const result = await command(signal => posterApi.submit(request, signal));
    if (result) {
      intent.current = undefined;
      saveIntent(key);
    }
  }

  function act(job: PosterJob, action: "cancel" | "retry" | "review") {
    void command(signal => posterApi.action(job, action, signal));
  }

  return <section className={css.board} aria-label={t("海报任务", "Poster jobs")}>
    <header>
      <div>
        <h2>{t("海报任务", "Poster jobs")}</h2>
        <p>{t("服务端将商品样图和文案排成 JPEG 海报。任务和审核结果保存在当前工作区。",
          "The server combines a catalog image and your copy into a JPEG. Jobs and approvals stay in this workspace.")}</p>
      </div>
      <button type="button" onClick={refresh} disabled={busy}><RefreshCw size={14}/>{t("刷新任务", "Refresh jobs")}</button>
    </header>
    {syncFailed && <p role="alert">{t("暂时无法同步任务，请刷新任务后再操作。", "Cannot sync jobs. Refresh before continuing.")}</p>}
    {actionFailed && <p role="alert">{t("未收到操作确认。请核对任务状态，必要时重试。", "Action not confirmed. Check the job and retry if needed.")}</p>}
    {enabled === undefined && !syncFailed && <p role="status">{t("正在读取任务…", "Loading jobs…")}</p>}
    {enabled === false && <p role="status">{t("当前工作区未启用海报服务。可继续使用本地演示。", "Poster service is disabled. The local demo is available.")}</p>}
    {enabled !== undefined && <div className={css.layout}>
      {enabled && <form onSubmit={event => { event.preventDefault(); void submit(); }}>
        <h3>{t("制作海报", "Create a poster")}</h3>
        <label>{t("关联商品", "Product")}
          <select value={draft.productId} onChange={event => {
            setDraft(draftFor(product(event.target.value), t, { language: draft.language }));
          }}>
            {products.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <div className={css.fields}>
          <label>{t("投放平台", "Platform")}
            <select value={draft.channel} onChange={event =>
              setDraft(draftFor(product(draft.productId), t, { ...draft, channel: event.target.value }))}>
              {channelOptions(draft.channel).map(value => <option key={value} value={value}>{channelLabel(value, t)}</option>)}
            </select>
          </label>
          <label>{t("目标语言", "Language")}
            <select value={draft.language} onChange={event => {
              const language = event.target.value as Language;
              setDraft(draftFor(product(draft.productId), t, { ...draft, language, copyText: undefined }));
            }}>
              {languages.map(value => <option key={value} value={value}>{languageLabel(value, t)}</option>)}
            </select>
          </label>
        </div>
        <img className={css.product} alt={product(draft.productId).name} src={product(draft.productId).imageUrl}/>
        <label>{t("海报文案", "Poster copy")}
          <textarea lang={draft.language} rows={4} maxLength={500} required value={draft.copyText}
            onChange={event => setDraft({ ...draft, copyText: event.target.value })}/>
        </label>
        <div className={css.actions}>
          <button type="button" onClick={() =>
            setDraft({ ...draft, copyText: localizedCopy(draft.productId, draft.language, "poster") })}>
            {t("恢复示例", "Reset copy")}
          </button>
          <button type="submit" disabled={!canSubmit} className={css.primary}>
            {duplicate ? t("已有相同任务", "Already submitted") : t("提交海报", "Submit poster")}
          </button>
        </div>
      </form>}
      <section className={css.jobs}>
        <h3>{t("最近任务", "Recent jobs")} <small>{jobs.length}</small></h3>
        {!current && <p>{t("提交后可在这里查看进度和审核成品。", "Track and review your first poster here.")}</p>}
        {current && <>
          <div className={css.list}>
            {jobs.map(job => <button key={job.jobId} type="button" aria-pressed={current.jobId === job.jobId}
              onClick={() => select(job.jobId)}>
              <span>{product(job.draft.productId).name} · {languageLabel(job.draft.language, t)}</span>
              <time dateTime={job.createdAt}>{new Date(job.createdAt).toLocaleString()}</time>
              <b data-status={job.status}>{status(job, t)}</b>
            </button>)}
          </div>
          <article className={css.details}>
            <div aria-live="polite">
              <h3>{product(current.draft.productId).name} · {status(current, t)}</h3>
              <p>{attempt ? t("第 " + attempt + " 次尝试", "Attempt " + attempt) + " · " : ""}{channelLabel(current.draft.channel, t)}</p>
              {current.status === "failed" && current.error && <p role="alert">{current.error}</p>}
            </div>
            {image && <a href={image} target="_blank" rel="noreferrer">
              <img className={css.poster} src={image} alt={t("查看海报原图", "Open full poster")}/>
            </a>}
            <p lang={current.draft.language}>{current.draft.copyText}</p>
            <small>{t("任务编号", "Job ID")} · {current.jobId}</small>
            {current.artifactId && <small>{t("产物编号", "Artifact ID")} · {current.artifactId}</small>}
            <div className={css.actions}>
              {image && <a href={image} download={current.jobId + ".jpg"}><Download size={15}/>{t("下载海报", "Download poster")}</a>}
              {image && !current.reviewed && <button type="button" className={css.primary}
                disabled={busy || syncFailed} onClick={() => act(current, "review")}><Check size={15}/>{t("审核通过", "Approve")}</button>}
              {posterPending(current) && <button type="button" disabled={busy || syncFailed}
                onClick={() => act(current, "cancel")}>{t("取消任务", "Cancel job")}</button>}
              {current.status === "failed" && enabled && <button type="button" disabled={busy || syncFailed}
                onClick={() => act(current, "retry")}>{t("重试任务", "Retry job")}</button>}
            </div>
          </article>
        </>}
      </section>
    </div>}
  </section>;
}
