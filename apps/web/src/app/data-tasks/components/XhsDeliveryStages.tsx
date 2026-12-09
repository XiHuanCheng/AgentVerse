"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { configApi, ConfigApiError } from "../../../lib/config-api";
import type { XhsProductDto, XhsRunDto, XhsSampleDto, XhsThresholdsDto } from "../../../lib/config-api";
import { isDemoXhsMetricSource } from "./xhs-demo-workbench";

type DeliveryPage = "publish" | "backfill" | "diagnose";
type Publication = XhsRunDto["publication"];
type Metrics = NonNullable<XhsRunDto["metrics"]>;
type MetricName = Exclude<keyof Metrics, "capturedOn">;
type MetricForm = Record<keyof Metrics, string>;
type Decision = XhsRunDto["decision"];
type Grade = "优" | "良" | "差";
type RuleResult = { rule: string; uses: number; wins: number };

type DeliveryProps = {
  page: DeliveryPage;
  sample: XhsSampleDto;
  product: XhsProductDto;
  run: XhsRunDto;
  saving: boolean;
  modelEnabled?: boolean;
  demo?: boolean;
  thresholds: XhsThresholdsDto;
  ruleHistory: RuleResult[];
  onSave: (run: XhsRunDto, message: string) => Promise<boolean>;
  onSaveThresholds: (thresholds: XhsThresholdsDto) => Promise<boolean>;
  onNavigate: (next: "rewrite" | DeliveryPage) => void;
};

const panel = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const heading = "text-base font-semibold text-slate-950";
const muted = "text-sm text-slate-600";
const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-sky-700 focus:outline-1 focus:outline-sky-700";
const label = "block min-w-0 text-sm font-medium text-slate-800";
const button = "inline-flex min-h-9 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${button} bg-slate-900 text-white hover:bg-slate-700`;
const secondary = `${button} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100`;

const checkItems: { id: keyof Publication["checks"]; label: string }[] = [
  { id: "experience", label: "体验描述有事实依据，符合实际使用场景" },
  { id: "claims", label: "数据、价格和效果表述已经核实" },
  { id: "originality", label: "内容与素材为原创或已获授权，已读一遍确认表达自然" },
];

const metricFields: { id: MetricName; label: string }[] = [
  { id: "exposure", label: "曝光" },
  { id: "views", label: "阅读（小眼睛）" },
  { id: "likes", label: "点赞" },
  { id: "collections", label: "收藏" },
  { id: "comments", label: "评论" },
  { id: "leads", label: "询单" },
];

const axisLabels: Record<XhsRunDto["draft"]["axis"], string> = {
  product: "产品",
  audience: "人群",
  scene: "场景",
};

const decisionLabels: Record<Decision, string> = {
  pending: "待决策",
  amplify: "投流加热",
  iterate: "再裂变几篇",
  reuse: "复用到其他产品",
  stop: "停止",
};

const gradeColors: Record<Grade, string> = {
  优: "bg-emerald-100 text-emerald-900",
  良: "bg-sky-100 text-sky-950",
  差: "bg-rose-100 text-rose-900",
};

const counts = new Intl.NumberFormat("zh-CN");

function rate(value: number, excellent: number, good: number): Grade {
  if (value >= excellent) return "优";
  return value >= good ? "良" : "差";
}

export function rateXhsMetrics(metrics: Metrics, thresholds: XhsThresholdsDto) {
  const clickThrough = metrics.exposure ? metrics.views / metrics.exposure * 100 : 0;
  const interactions = metrics.likes + metrics.collections + metrics.comments;
  return {
    clickThrough,
    interactions,
    interactionRate: metrics.views ? interactions / metrics.views * 100 : 0,
    leadRate: metrics.views ? metrics.leads / metrics.views * 100 : 0,
    viewsGrade: rate(metrics.views, thresholds.viewsGood, thresholds.viewsFair),
    clickGrade: rate(clickThrough, thresholds.ctrGood, thresholds.ctrFair),
  };
}

export function historicalClickThrough(metrics: Metrics): string {
  return metrics.exposure ? `${(metrics.views / metrics.exposure * 100).toFixed(3)}%` : "—";
}

function diagnoseMetrics(metrics: Metrics, rating: ReturnType<typeof rateXhsMetrics>) {
  if (metrics.exposure < 8_000) {
    return { finding: "曝光偏低", cause: "选题或关键词", guidance: "下一轮从候选池挑一个不同的关键词或选题，再对比曝光。" };
  }
  if (!metrics.views || rating.clickGrade === "差") {
    return { finding: "点击率偏低", cause: "封面或标题", guidance: "保留选题，下一轮只调整封面或标题中的一项。" };
  }
  if (rating.interactionRate < 5) {
    return { finding: "互动率偏低", cause: "正文内容", guidance: "保留已验证的封面和标题，调整正文结构或补充有用的使用细节。" };
  }
  if (rating.leadRate < 0.3) {
    return { finding: "询单率偏低", cause: "产品匹配或评论区承接", guidance: "核对产品是否回应了同一需求，并补充评论区的购买咨询引导。" };
  }
  return { finding: "核心指标达到参考线", cause: "", guidance: "保留这篇笔记的规则，考虑扩大投入或在下一轮验证复用效果。" };
}

function today(): string {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

function noteUrl(value: string): boolean {
  if (!/^https?:\/\//iu.test(value) || /[\s\\]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && !url.port && (
      url.hostname === "xiaohongshu.com"
      || url.hostname.endsWith(".xiaohongshu.com")
      || url.hostname === "xhslink.com"
    );
  } catch {
    return false;
  }
}

function FormError({ message }: { message: string }) {
  return message ? <p role="alert" className="text-sm text-rose-900">{message}</p> : null;
}

function GradeBadge({ grade }: { grade: Grade }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${gradeColors[grade]}`}>{grade}</span>;
}

function PublicationStage({ sample, product, run, saving, modelEnabled = true, demo = false, onSave, onNavigate }: DeliveryProps) {
  const { draft, publication } = run;
  const [checks, setChecks] = useState(publication.checks);
  const [url, setUrl] = useState(publication.url);
  const [publishedOn, setPublishedOn] = useState(publication.publishedOn || today());
  const [error, setError] = useState("");
  const [reviewNotes, setReviewNotes] = useState(publication.reviewNotes);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const status = publication.state;
  const allChecked = checkItems.every(({ id }) => checks[id]);
  const reviewChanged = reviewNotes.trim() !== publication.reviewNotes;
  const locked = saving || reviewing;

  async function requestReview() {
    if (!modelEnabled) return;
    setReviewing(true);
    setReviewError("");
    try {
      const result = await configApi.assistXhs({ operation: "review", sampleId: sample.id, runId: run.id });
      const reviewed = result.review?.trim();
      if (reviewed) setReviewNotes(reviewed.slice(0, 2_000));
      else setReviewError("模型没有返回检查建议，可以继续人工检查。");
    } catch (cause) {
      setReviewError(cause instanceof ConfigApiError && cause.code === "PROVIDER_CONFIG_MISSING"
        ? "请先配置可用的 AI 模型，也可以继续人工检查。"
        : "暂时无法获得 AI 检查结果，可以重试或继续人工检查。");
    } finally {
      setReviewing(false);
    }
  }

  async function savePublication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const link = demo ? "" : url.trim();
    if (!demo && !noteUrl(link)) {
      setError("请输入完整的小红书笔记链接或小红书短链接。");
      return;
    }
    setError("");
    await onSave({ ...run, publication: { ...publication, state: "published", url: link, publishedOn } },
      demo ? "已登记模拟发布，可以回填演练数据。" : "已记为发布，可以回填数据。");
  }

  if (!draft.title.trim() || !draft.body.trim()) {
    return <section className={`${panel} space-y-3`}><p className={muted}>先保存包含标题和正文的草稿，即可进行发布前检查。</p><button type="button" className={secondary} onClick={() => onNavigate("rewrite")}>去改写生成</button></section>;
  }

  return (
    <div className="space-y-4">
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={heading}>笔记预览</h2>
          {status === "draft" && <button type="button" className={secondary} onClick={() => onNavigate("rewrite")}>返回改写</button>}
        </div>
        <p className={`${muted} mt-2`}>{product.name} · 来源样本 {sample.title} · 改写变量 {axisLabels[draft.axis]}</p>
        <article className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 className={heading}>{draft.title}</h3>
          {draft.coverText && <p className={`${muted} mt-2 whitespace-pre-wrap break-words`}>封面文案 · {draft.coverText}</p>}
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-800">{draft.body}</p>
        </article>
        {status !== "draft" && publication.reviewNotes && <details className="mt-3"><summary className={muted}>已保存的检查记录</summary><p className={`${muted} mt-2 whitespace-pre-wrap break-words`}>{publication.reviewNotes}</p></details>}
      </section>

      {status === "draft" && (
        <section className={`${panel} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={heading}>发布前检查</h2>
            <button type="button" className={secondary} onClick={() => void requestReview()} disabled={locked || !modelEnabled}>{reviewing ? "AI 检查中…" : "AI 风险与写作检查"}</button>
          </div>
          {!modelEnabled && <p className={muted}>示例可以练习人工检查和填写检查记录。</p>}
          <FormError message={reviewError} />
          <label className={label}>检查记录
            <textarea className={input} rows={4} maxLength={2_000} value={reviewNotes} disabled={locked} onChange={(event) => setReviewNotes(event.target.value)} placeholder="保留 AI 检查建议或写下你发现的问题" />
          </label>
          <fieldset className="space-y-2">
            <legend className={`${heading} mb-2`}>人工确认</legend>
            {checkItems.map(({ id, label: checkLabel }) => (
              <label key={id} className="flex items-start gap-2 text-sm text-slate-800">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={checks[id]} disabled={locked} onChange={(event) => setChecks({ ...checks, [id]: event.target.checked })} />
                <span>{checkLabel}</span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={locked || (!reviewChanged && checkItems.every(({ id }) => checks[id] === publication.checks[id]))} onClick={() => void onSave({ ...run, publication: { ...publication, checks, reviewNotes: reviewNotes.trim() } }, "已保存检查进度。")}>保存检查</button>
            <button type="button" className={primary} disabled={locked || !allChecked} onClick={() => void onSave({ ...run, publication: { ...publication, checks, reviewNotes: reviewNotes.trim(), state: "finalized" } }, "已定稿，等待人工发布。")}>确认定稿</button>
          </div>
        </section>
      )}

      {status === "finalized" && (
        <form className={`${panel} space-y-3`} onSubmit={(event) => void savePublication(event)}>
          <h2 className={heading}>{demo ? "登记模拟发布" : "登记发布"}</h2>
          <p className={muted}>{demo ? "选择一个发布日期，练习发布后的数据回填。" : "在小红书发布定稿后，填写笔记链接和发布日期。"}</p>
          {!demo && <label className={label}>已发布笔记链接
            <input type="url" autoComplete="off" className={input} maxLength={500} required value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://www.xiaohongshu.com/…" />
          </label>}
          <label className={label}>发布日期
            <input type="date" className={input} required min="0001-01-01" max={today()} value={publishedOn} onChange={(event) => setPublishedOn(event.target.value)} />
          </label>
          <FormError message={error} />
          <div className="flex flex-wrap gap-2">
            <button className={primary} disabled={saving}>{demo ? "确认模拟发布" : "标记已发布"}</button>
            <button type="button" className={secondary} disabled={saving} onClick={async () => {
              const cleared = { experience: false, claims: false, originality: false };
              if (await onSave({ ...run, publication: { ...publication, state: "draft", checks: cleared } }, "已退回草稿，需要重新检查。")) {
                setChecks(cleared);
                onNavigate("rewrite");
              }
            }}>退回改写</button>
          </div>
        </form>
      )}

      {status === "published" && (
        <section className={`${panel} space-y-3`}>
          <h2 className={heading}>{demo ? "已模拟发布" : "已发布"}</h2>
          <p className={muted}>{publication.publishedOn}</p>
          {noteUrl(publication.url) && <a href={publication.url} target="_blank" rel="noreferrer" className="break-all text-sm text-sky-800 underline">打开已发布笔记</a>}
          <div><button type="button" className={primary} onClick={() => onNavigate("backfill")}>去回填数据</button></div>
        </section>
      )}
    </div>
  );
}

const thresholdFields: { id: keyof XhsThresholdsDto; label: string; percentage?: boolean }[] = [
  { id: "viewsGood", label: "阅读量评优下限" },
  { id: "viewsFair", label: "阅读量评良下限" },
  { id: "ctrGood", label: "点击率评优下限（%）", percentage: true },
  { id: "ctrFair", label: "点击率评良下限（%）", percentage: true },
];

function RatingThresholds({ thresholds, saving, onSaveThresholds }: Pick<DeliveryProps, "thresholds" | "saving" | "onSaveThresholds">) {
  const [form, setForm] = useState({
    viewsGood: String(thresholds.viewsGood),
    viewsFair: String(thresholds.viewsFair),
    ctrGood: String(thresholds.ctrGood),
    ctrFair: String(thresholds.ctrFair),
  });
  const [error, setError] = useState("");

  async function saveThresholds(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      viewsGood: Number(form.viewsGood),
      viewsFair: Number(form.viewsFair),
      ctrGood: Number(form.ctrGood),
      ctrFair: Number(form.ctrFair),
    };
    if (next.viewsGood < next.viewsFair || next.ctrGood < next.ctrFair) {
      setError("评优下限不能低于评良下限。");
      return;
    }
    setError("");
    await onSaveThresholds(next);
  }

  return (
    <details className={panel}>
      <summary className={`${heading} cursor-pointer`}>评级标准</summary>
      <p className={`${muted} mt-3`}>点击率为阅读量除以曝光量。标准保存后应用到本工作台的所有笔记。</p>
      <form className="mt-3 space-y-3" onSubmit={(event) => void saveThresholds(event)}>
        <div className="grid gap-3 sm:grid-cols-2">
          {thresholdFields.map(({ id, label: fieldLabel, percentage }) => (
            <label key={id} className={label}>{fieldLabel}
              <input type="number" min="0" max={percentage ? 100 : Number.MAX_SAFE_INTEGER} step={percentage ? "any" : 1} className={input} required value={form[id]} onChange={(event) => setForm({ ...form, [id]: event.target.value })} />
            </label>
          ))}
        </div>
        <FormError message={error} />
        <button className={secondary} disabled={saving}>保存评级标准</button>
      </form>
    </details>
  );
}

function HistoricalEvidence({ run }: { run: XhsRunDto }) {
  const { metrics, metricSource } = run;
  if (!metrics || !metricSource) return null;
  const simulated = isDemoXhsMetricSource(metricSource);
  const fields = simulated ? metricFields : metricFields.slice(0, 2);
  return (
    <>
      <p className={muted}>{run.draft.title} · {simulated ? "统计日期" : "历史统计日期"} {metrics.capturedOn}</p>
      {simulated
        ? <p className={muted}>{metricSource.title}，用于演示计算和复盘。</p>
        : <p className={muted}>公开历史日志 · <a className="text-sky-800 underline" href={metricSource.url} target="_blank" rel="noreferrer">{metricSource.title}</a></p>}
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
        {fields.map(({ id, label: name }) => (
          <div key={id}><dt className={muted}>{!simulated && id === "views" ? "点击" : name}</dt><dd className="font-semibold text-slate-900">{counts.format(metrics[id])}</dd></div>
        ))}
        <div><dt className={muted}>点击率</dt><dd className="font-semibold text-slate-900">{historicalClickThrough(metrics)}</dd></div>
      </dl>
      {!simulated && <p className={muted}>点赞、收藏、评论、询单：数据源未记录。</p>}
      {run.draft.body && <p className={`${muted} whitespace-pre-wrap break-words`}>{run.draft.body}</p>}
    </>
  );
}

function BackfillStage({ run, saving, thresholds, demo = false, onSave, onSaveThresholds, onNavigate }: DeliveryProps) {
  const { publication, metrics } = run;
  const [form, setForm] = useState<MetricForm>(() => ({
    exposure: String(metrics?.exposure ?? ""),
    views: String(metrics?.views ?? ""),
    likes: String(metrics?.likes ?? ""),
    collections: String(metrics?.collections ?? ""),
    comments: String(metrics?.comments ?? ""),
    leads: String(metrics?.leads ?? ""),
    capturedOn: metrics?.capturedOn || today(),
  }));
  const [error, setError] = useState("");

  async function saveMetrics(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (metricFields.some(({ id }) => !/^\d+$/u.test(form[id]) || !Number.isSafeInteger(Number(form[id])))) {
      setError("请为每个指标填写非负整数，没有发生的指标填 0。");
      return;
    }
    const next: Metrics = {
      exposure: Number(form.exposure),
      views: Number(form.views),
      likes: Number(form.likes),
      collections: Number(form.collections),
      comments: Number(form.comments),
      leads: Number(form.leads),
      capturedOn: form.capturedOn,
    };
    if (next.views > next.exposure) {
      setError("阅读量不能大于曝光量，请核对两个数字。");
      return;
    }
    setError("");
    await onSave({ ...run, metrics: next }, "已保存数据并更新评级。");
  }

  if (run.metricSource && metrics) {
    const simulated = isDemoXhsMetricSource(run.metricSource);
    const title = simulated ? "模拟运营指标" : "历史回放数据";
    return (
      <section className={`${panel} space-y-3`} aria-label={title}>
        <h2 className={heading}>{title}</h2>
        <HistoricalEvidence run={run} />
        <p className={muted}>{simulated ? "每篇均按发布后第 7 日结算，适合横向对照。" : "按原始曝光与点击计算点击率。历史数据为只读记录，供同一活动的轮次与展位对照。"}</p>
        <button type="button" className={secondary} onClick={() => onNavigate("diagnose")}>{simulated ? "查看运营诊断" : "查看回放诊断"}</button>
      </section>
    );
  }

  if (publication.state !== "published") {
    return (
      <div className="space-y-4">
        <section className={`${panel} space-y-3`}><p className={muted}>登记笔记发布后即可回填数据。</p><button type="button" className={secondary} onClick={() => onNavigate("publish")}>去登记发布</button></section>
        <RatingThresholds thresholds={thresholds} saving={saving} onSaveThresholds={onSaveThresholds} />
      </div>
    );
  }

  const rating = metrics && rateXhsMetrics(metrics, thresholds);
  return (
    <div className="space-y-4">
      <form className={`${panel} space-y-3`} onSubmit={(event) => void saveMetrics(event)}>
        <h2 className={heading}>{demo ? "回填演练数据" : "手动回填"}</h2>
        <p className={muted}>{run.draft.title} · {publication.publishedOn} {demo ? "模拟发布" : "发布"}</p>
        <p className={muted}>{demo ? "填写用于演练的曝光、阅读及互动数据。没有发生的指标填 0。" : "打开发布账号的小红书创作后台，将这篇笔记的指标填到下方。没有发生的指标填 0。"}</p>
        {noteUrl(publication.url) && <a href={publication.url} target="_blank" rel="noreferrer" className="text-sm text-sky-800 underline">打开笔记核对数据</a>}
        <div className="grid gap-3 sm:grid-cols-3">
          {metricFields.map(({ id, label: fieldLabel }) => (
            <label key={id} className={label}>{fieldLabel}
              <input type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" inputMode="numeric" className={input} required value={form[id]} onChange={(event) => setForm({ ...form, [id]: event.target.value })} />
            </label>
          ))}
          <label className={label}>统计日期
            <input type="date" className={input} required min={publication.publishedOn} max={today()} value={form.capturedOn} onChange={(event) => setForm({ ...form, capturedOn: event.target.value })} />
          </label>
        </div>
        <FormError message={error} />
        <button className={primary} disabled={saving}>保存并评级</button>
      </form>

      <section className={`${panel} space-y-3`}>
        <h2 className={heading}>评级结果</h2>
        {metrics && rating ? (
          <>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className={muted}>阅读</dt><dd className="mt-1 flex items-center gap-2 text-sm text-slate-900">{counts.format(metrics.views)} <GradeBadge grade={rating.viewsGrade} /></dd></div>
              <div><dt className={muted}>点击率</dt><dd className="mt-1 flex items-center gap-2 text-sm text-slate-900">{rating.clickThrough.toFixed(1)}% <GradeBadge grade={rating.clickGrade} /></dd></div>
              <div><dt className={muted}>点赞、收藏和评论</dt><dd className="mt-1 text-sm text-slate-900">{counts.format(rating.interactions)}</dd></div>
              <div><dt className={muted}>询单</dt><dd className="mt-1 text-sm text-slate-900">{counts.format(metrics.leads)}</dd></div>
            </dl>
            <button type="button" className={secondary} onClick={() => onNavigate("diagnose")}>查看诊断</button>
          </>
        ) : <p className={muted}>保存第一组数据后会显示评级。</p>}
        <p className={muted}>阅读量达到 {counts.format(thresholds.viewsGood)} 为优、达到 {counts.format(thresholds.viewsFair)} 为良。点击率达到 {thresholds.ctrGood}% 为优、达到 {thresholds.ctrFair}% 为良。</p>
      </section>
      <RatingThresholds thresholds={thresholds} saving={saving} onSaveThresholds={onSaveThresholds} />
    </div>
  );
}

function RuleHistory({ results }: { results: RuleResult[] }) {
  return (
    <section className={`${panel} space-y-3`}>
      <h2 className={heading}>规则胜率</h2>
      {results.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm text-slate-800">
            <thead><tr className="border-b border-slate-200"><th scope="col" className="px-2 py-2">规则</th><th scope="col" className="px-2 py-2">使用</th><th scope="col" className="px-2 py-2">阅读评优</th><th scope="col" className="px-2 py-2">结论</th></tr></thead>
            <tbody>{results.map(({ rule, uses, wins }) => (
              <tr key={rule} className="border-b border-slate-200">
                <th scope="row" className="max-w-md break-words px-2 py-2 font-normal">{rule}</th>
                <td className="whitespace-nowrap px-2 py-2">{uses}</td>
                <td className="whitespace-nowrap px-2 py-2">{wins}（{uses ? Math.round(wins / uses * 100) : 0}%）</td>
                <td className="whitespace-nowrap px-2 py-2">{uses < 5 ? "样本不足" : wins / uses >= 0.5 ? "沿用" : "停用"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className={muted}>回填带有拆解规则的笔记后，在这里查看复用结果。</p>}
      <p className={muted}>同一规则应用满 5 篇且至少一半达到阅读量评优线时，建议沿用。</p>
    </section>
  );
}

function DiagnosisStage({ run, saving, thresholds, ruleHistory, onSave, onNavigate }: DeliveryProps) {
  const [decision, setDecision] = useState(run.decision);
  const [notes, setNotes] = useState(run.decisionNotes);
  const [error, setError] = useState("");

  if (!run.metrics) {
    return (
      <div className="space-y-4">
        <section className={`${panel} space-y-3`}><p className={muted}>回填笔记数据后即可查看规则诊断。</p><button type="button" className={secondary} onClick={() => onNavigate("backfill")}>去回填数据</button></section>
        <RuleHistory results={ruleHistory} />
      </div>
    );
  }

  const simulated = isDemoXhsMetricSource(run.metricSource);
  const historical = Boolean(run.metricSource && !simulated);
  const rating = historical ? undefined : rateXhsMetrics(run.metrics, thresholds);
  const diagnosis = rating ? diagnoseMetrics(run.metrics, rating) : {
    finding: "基于曝光与点击的历史对照",
    cause: "",
    guidance: "按同一活动、同一展位核对各轮曝光、点击数与点击率，再结合点击样本量决定是否继续验证。",
  };

  async function saveDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = notes.trim();
    if (decision !== "pending" && !reason) {
      setError("请写下决策依据，方便下一轮复盘。");
      return;
    }
    setError("");
    await onSave({ ...run, decision, decisionNotes: reason }, "已保存复盘决策。");
  }

  return (
    <div className="space-y-4">
      <section className={`${panel} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={heading}>{simulated ? "模拟运营诊断" : historical ? "历史回放诊断" : "规则诊断"}</h2>
          <button type="button" className={secondary} onClick={() => onNavigate("backfill")}>{historical ? "核对历史数据" : "核对回填数据"}</button>
        </div>
        {rating && !simulated ? <>
          <p className={muted}>{run.draft.title} · {run.metrics.capturedOn}</p>
          <p className={muted}>曝光 {counts.format(run.metrics.exposure)} · 点击率 {rating.clickThrough.toFixed(1)}% · 互动率 {rating.interactionRate.toFixed(1)}% · 询单率 {rating.leadRate.toFixed(2)}%</p>
        </> : <HistoricalEvidence run={run} />}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className={heading}>{diagnosis.finding}</p>
          {diagnosis.cause && <p className={`${muted} mt-1`}>优先检查{diagnosis.cause}</p>}
          <p className={`${muted} mt-1`}>{diagnosis.guidance}</p>
        </div>
      </section>

      <form className={`${panel} space-y-3`} onSubmit={(event) => void saveDecision(event)}>
        <h2 className={heading}>下一轮决策</h2>
        <label className={label}>决定
          <select className={input} value={decision} onChange={(event) => setDecision(event.target.value as Decision)}>
            {Object.entries(decisionLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </label>
        <label className={label}>决策依据
          <textarea className={input} rows={3} maxLength={2_000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="说明保留哪条规则，或下一轮准备改动什么" />
        </label>
        <FormError message={error} />
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={saving}>保存决策</button>
          <button type="button" className={secondary} disabled={saving || notes.includes(diagnosis.guidance)} onClick={() => setNotes(notes ? `${notes.trimEnd()}\n${diagnosis.guidance}`.slice(0, 2_000) : diagnosis.guidance)}>把建议填入依据</button>
        </div>
      </form>
      {!historical && <RuleHistory results={ruleHistory} />}
    </div>
  );
}

export default function XhsDeliveryStages(props: DeliveryProps) {
  if (props.page === "publish") return <PublicationStage key={props.run.id} {...props} />;
  if (props.page === "backfill") return <BackfillStage key={props.run.id} {...props} />;
  return <DiagnosisStage key={props.run.id} {...props} />;
}
