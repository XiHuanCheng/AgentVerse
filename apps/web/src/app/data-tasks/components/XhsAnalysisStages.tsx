"use client";

import { useRef, useState } from "react";
import { configApi, type XhsProductDto, type XhsRunDto, type XhsSampleDto } from "../../../lib/config-api";
import { hasXhsBreakdown, hasXhsDraft } from "./xhs-workflow";

type Breakdown = XhsRunDto["breakdown"];
type BreakdownKey = keyof Breakdown;
type Draft = XhsRunDto["draft"];
type DraftCopy = Pick<Draft, "title" | "coverText" | "body">;

type Props = {
  page: "decode" | "rewrite";
  sample: XhsSampleDto;
  product: XhsProductDto;
  run: XhsRunDto;
  saving: boolean;
  onSave: (run: XhsRunDto, message: string) => Promise<boolean>;
  onNext: () => void;
  onNewVariant?: () => void;
  modelEnabled?: boolean;
  rules?: string[];
  ruleHistory?: { rule: string; count: number }[];
};

const breakdownFields: { key: BreakdownKey; label: string; placeholder: string }[] = [
  { key: "topic", label: "选题拆解", placeholder: "读者是谁？在什么情境下遇到什么问题？" },
  { key: "title", label: "标题拆解", placeholder: "标题用什么切入，给读者什么具体承诺？" },
  { key: "cover", label: "封面拆解", placeholder: "记录封面字和视觉重点，区分已观察与待核对。" },
  { key: "body", label: "正文结构", placeholder: "按阅读顺序记录每段的作用和证据。" },
  { key: "comments", label: "评论区需求", placeholder: "区分实际评论中的需求、疑虑与购买信号。" },
  { key: "transfer", label: "迁移规则", placeholder: "哪些方法可复用，哪些素材必须换成自己的？" },
];

const axes: { value: Draft["axis"]; label: string }[] = [
  { value: "product", label: "产品" },
  { value: "audience", label: "人群" },
  { value: "scene", label: "场景" },
];

const noteLimit = 2_000;
const titleLimit = 120;
const coverLimit = 240;
const bodyLimit = 8_000;
const panel = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const button = "inline-flex min-h-9 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${button} bg-slate-900 text-white hover:bg-slate-700`;
const secondary = `${button} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100`;
const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-sky-700 focus:outline-1 focus:outline-sky-700 disabled:bg-slate-50";

function compact(value: string, limit: number): string {
  return value.trim().slice(0, limit);
}

function countBreakdown(breakdown: Breakdown): number {
  return breakdownFields.filter(({ key }) => breakdown[key].trim()).length;
}

function localBreakdown(sample: XhsSampleDto, product: XhsProductDto): Breakdown {
  return {
    topic: `从样本标题出发，标出目标读者、具体场景和主要问题。再用产品档案的「${compact(product.audience, 120) || "目标人群"}」检查适用性。`,
    title: `已录入标题「${compact(sample.title, 120)}」。确认读者能识别的关键词、标题开头的钩子，以及正文是否兑现了标题承诺。`,
    cover: sample.coverText.trim()
      ? `已录入封面字「${compact(sample.coverText, 240)}」。核对重点词是否与标题一致；构图和色调需要查看原素材。`
      : "暂无封面字。查看原素材后补充主视觉、封面字、构图和色调。",
    body: sample.sourceText.trim()
      ? "已录入样本正文。按开头、主要内容、证据和结尾逐段标出功能，避免把原句当成可迁移规则。"
      : "暂无样本正文。查看原文后再记录开头、段落顺序、证据与行动提示。",
    comments: sample.intentSignal.trim()
      ? `已录入评论意向信号「${compact(sample.intentSignal, 240)}」。从评论原句中复核需求与顾虑，区分提问和真实购买。`
      : `已录入 ${sample.comments} 条评论计数。计数无法说明意向，请补充实际评论中的问题、顾虑与购买信号。`,
    transfer: "先保留已验证的信息组织方式，再按产品真实资料替换对象、场景与证据。使用自有图片和表达，并核实承诺。",
  };
}

function localDraft(product: XhsProductDto, axis: Draft["axis"]): DraftCopy {
  const category = compact(product.category, 24) || compact(product.name, 24) || "这类产品";
  const name = compact(product.name, 80) || category;
  const audience = compact(product.audience, 40) || "正在做比较的人";
  const scene = compact(product.scenes.split(/[,，、；;\n]+/u)[0] ?? "", 32) || "日常使用";
  const angles = {
    product: { title: `${category}怎么选？先对照这三点`, coverText: `${category}选择清单`, opening: `想挑一款适合自己的${category}，可以先写下最在意的使用要求。` },
    audience: { title: `给${audience}的${category}选购清单`, coverText: `${audience}怎么选`, opening: `如果你是${audience}，先想想哪一个问题最值得解决。不同需求的取舍往往不同。` },
    scene: { title: `${scene}时怎么选${category}？`, coverText: `${scene}选择清单`, opening: `准备在${scene}时用${category}，先看看空间、使用频率和操作习惯。` },
  } satisfies Record<Draft["axis"], { title: string; coverText: string; opening: string }>;
  const angle = angles[axis];
  const sellingPoints = compact(product.sellingPoints, 2_000);
  const evidence = compact(product.evidence, 2_000);
  return {
    title: compact(angle.title, titleLimit),
    coverText: compact(angle.coverText, coverLimit),
    body: compact([
      angle.opening,
      "1. 记录现在用得不顺的一个环节，作为比较的起点。",
      `2. 把${name}放进备选，对照你最关心的参数和使用条件。${sellingPoints ? `可核对的产品资料：${sellingPoints}` : "请补充能验证的产品细节。"}`,
      `3. 决定前确认尺寸、适用条件和当前价格。${evidence ? `参考依据：${evidence}` : "根据实物或可查证的资料核对。"}`,
      "你最想比较的是哪个方面？欢迎把问题留在评论里。",
    ].join("\n\n"), bodyLimit),
  };
}

function SourceContext({ sample, product, rules, ruleHistory }: Pick<Props, "sample" | "product" | "rules" | "ruleHistory">) {
  return (
    <details className={panel}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-800">样本、产品和已保存的规则</summary>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div className="min-w-0"><dt className="text-slate-600">来源样本</dt><dd className="mt-1 break-words text-slate-900">{sample.title}{sample.author ? ` · ${sample.author}` : ""}</dd></div>
        <div className="min-w-0"><dt className="text-slate-600">当前产品</dt><dd className="mt-1 break-words text-slate-900">{product.name}{product.audience ? ` · ${product.audience}` : ""}</dd></div>
        {sample.coverText.trim() && <div><dt className="text-slate-600">已录入的封面字</dt><dd className="mt-1 whitespace-pre-wrap break-words">{sample.coverText}</dd></div>}
        {sample.intentSignal.trim() && <div><dt className="text-slate-600">已录入的意向信号</dt><dd className="mt-1 whitespace-pre-wrap break-words">{sample.intentSignal}</dd></div>}
        {sample.sourceText.trim() && <div className="sm:col-span-2"><dt className="text-slate-600">已录入的样本正文</dt><dd className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words">{sample.sourceText}</dd></div>}
      </dl>
      {!!rules?.length && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
          {rules.map((rule, index) => <li key={`${index}:${rule}`}>{rule}</li>)}
        </ul>
      )}
      {!!ruleHistory?.length && (
        <ul className="mt-3 space-y-1 text-sm text-slate-700">
          {ruleHistory.map(({ rule, count }, index) => <li key={`${index}:${rule}`}><span className="mr-2 tabular-nums">{count} 次</span>{rule}</li>)}
        </ul>
      )}
    </details>
  );
}

function BreakdownStage({ sample, product, run, saving, onSave, onNext, rules, ruleHistory, modelEnabled = true }: Props) {
  const [edits, setEdits] = useState<Partial<Breakdown>>({});
  const [examples, setExamples] = useState<Partial<Breakdown>>({});
  const [generating, setGenerating] = useState<BreakdownKey | "all" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const generationActive = useRef(false);
  const breakdown = { ...run.breakdown, ...edits };
  const finished = countBreakdown(breakdown);
  const dirty = breakdownFields.some(({ key }) => breakdown[key] !== run.breakdown[key]);
  const locked = run.publication.state !== "draft";
  const busy = saving || generating !== null;

  function editField(key: BreakdownKey, value: string) {
    setEdits((current) => ({ ...current, [key]: value }));
    setExamples((current) => ({ ...current, [key]: undefined }));
  }

  function fillEmptyWithTemplate() {
    const template = localBreakdown(sample, product);
    const fill: Partial<Breakdown> = {};
    for (const { key } of breakdownFields) if (!breakdown[key].trim()) fill[key] = template[key];
    setEdits((current) => ({ ...current, ...fill }));
    setError("");
    setMessage("已用本地模板填写空白项。请核对样本后再保存。");
  }

  async function suggest(key?: BreakdownKey) {
    if (!modelEnabled || generationActive.current || busy || locked) return;
    generationActive.current = true;
    setGenerating(key ?? "all");
    setError("");
    setMessage("");
    try {
      const result = await configApi.assistXhs({ operation: "decode", sampleId: sample.id, runId: run.id, key });
      const fill: Partial<Breakdown> = {};
      const alternatives: Partial<Breakdown> = {};
      for (const { key: fieldKey } of breakdownFields) {
        if (key && fieldKey !== key) continue;
        const value = compact(result.breakdown?.[fieldKey] ?? "", noteLimit);
        if (!value) continue;
        if (breakdown[fieldKey].trim()) alternatives[fieldKey] = value;
        else fill[fieldKey] = value;
      }
      if (Object.keys(fill).length + Object.keys(alternatives).length === 0) {
        setError("这次没有返回可用的拆解建议。请重试或手动填写。");
        return;
      }
      setEdits((current) => ({ ...current, ...fill }));
      setExamples((current) => ({ ...current, ...alternatives }));
      setMessage("AI 建议已返回。请核对后保存，或将备选建议应用到已有记录。");
    } catch {
      setError("AI 请求未完成。可检查模型配置后重试，也可使用本地模板或手动填写。");
    } finally {
      generationActive.current = false;
      setGenerating(null);
    }
  }

  async function save(advance: boolean) {
    if (busy || (advance && finished !== breakdownFields.length)) return;
    if (dirty && !locked) {
      if (!(await onSave({ ...run, breakdown }, "已保存拆解记录。"))) return;
      setEdits({});
      setExamples({});
    }
    if (advance) onNext();
  }

  return (
    <div className="space-y-4">
      <section className={panel} aria-labelledby="xhs-breakdown-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="xhs-breakdown-title" className="text-base font-semibold text-slate-900">拆解记录</h2>
            <p className="mt-1 text-sm text-slate-600">已填写 {finished} / {breakdownFields.length} 项。建议只使用已录入资料，未确认的部分请在记录中标明。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={busy || locked || finished === breakdownFields.length} onClick={fillEmptyWithTemplate}>用本地模板填空</button>
            <button type="button" className={primary} disabled={busy || locked || !modelEnabled} onClick={() => void suggest()}>{generating === "all" ? "正在拆解…" : "一键 AI 拆解"}</button>
          </div>
        </div>
        {locked && <p className="mt-3 text-sm text-slate-600">此变体已定稿，拆解记录可查看。</p>}
        {error && <p className="mt-3 text-sm text-rose-700" role="alert">{error}</p>}
        {message && <p className="mt-3 text-sm text-slate-600" role="status">{message}</p>}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {breakdownFields.map(({ key, label, placeholder }) => (
            <div key={key} className="min-w-0 rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`xhs-breakdown-field-${key}`} className="text-sm font-semibold text-slate-900">{label}</label>
                <button type="button" className={secondary} disabled={busy || locked || !modelEnabled} aria-label={`单独 AI 拆解 ${label}`} onClick={() => void suggest(key)}>{generating === key ? "生成中…" : "单独 AI 拆解"}</button>
              </div>
              <textarea id={`xhs-breakdown-field-${key}`} className={`${field} min-h-24 resize-y`} value={breakdown[key]} maxLength={noteLimit} placeholder={placeholder} disabled={busy || locked} onChange={(event) => editField(key, event.target.value)} />
              {examples[key] && (
                <div className="mt-2 rounded-lg bg-slate-50 p-2 text-sm text-slate-700">
                  <p className="mb-2 max-h-36 overflow-auto whitespace-pre-wrap break-words">{examples[key]}</p>
                  <button type="button" className={secondary} disabled={busy || locked} onClick={() => editField(key, examples[key] ?? "")}>替换为这条建议</button>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className={secondary} disabled={busy || locked || !dirty} onClick={() => void save(false)}>{saving ? "保存中…" : "保存拆解"}</button>
          <button type="button" className={primary} disabled={busy || finished !== breakdownFields.length} onClick={() => void save(true)}>{dirty ? "保存并去改写" : "用这篇去改写"}</button>
        </div>
      </section>
      <SourceContext sample={sample} product={product} rules={rules} ruleHistory={ruleHistory} />
    </div>
  );
}

function RewriteStage({ sample, product, run, saving, onSave, onNext, onNewVariant, rules, ruleHistory, modelEnabled = true }: Props) {
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const [alternate, setAlternate] = useState<{ origin: string; copy: DraftCopy } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const generationActive = useRef(false);
  const draft = { ...run.draft, ...edits };
  const breakdownReady = hasXhsBreakdown(run);
  const draftReady = hasXhsDraft({ ...run, draft });
  const copyChanged = draft.title !== run.draft.title || draft.coverText !== run.draft.coverText || draft.body !== run.draft.body;
  const dirty = copyChanged || draft.axis !== run.draft.axis || draft.direction !== run.draft.direction || draft.editReason !== run.draft.editReason;
  const locked = run.publication.state !== "draft";
  const busy = saving || generating;

  function applySuggestion(copy: DraftCopy, origin: string) {
    if (draft.title.trim() || draft.coverText.trim() || draft.body.trim()) {
      setAlternate({ origin, copy });
      setMessage(`${origin}已准备好。请查看备选内容，再决定是否替换。`);
      return;
    }
    setEdits((current) => ({ ...current, ...copy }));
    setAlternate(null);
    setMessage(`${origin}已填入，可以继续编辑。`);
  }

  async function suggest() {
    if (!modelEnabled || generationActive.current || busy || locked || !breakdownReady) return;
    generationActive.current = true;
    setGenerating(true);
    setError("");
    setMessage("");
    try {
      const result = await configApi.assistXhs({
        operation: "rewrite", runId: run.id, sampleId: sample.id,
        axis: draft.axis, direction: draft.direction.trim(),
      });
      if (!result.draft || !result.draft.title.trim() || !result.draft.coverText.trim() || !result.draft.body.trim()) {
        setError("AI 草稿信息不完整。请重试或手动填写标题、封面字和正文。");
        return;
      }
      applySuggestion({
        title: compact(result.draft.title, titleLimit),
        coverText: compact(result.draft.coverText, coverLimit),
        body: compact(result.draft.body, bodyLimit),
      }, "AI 草稿");
    } catch {
      setError("AI 请求未完成。可检查模型配置后重试，也可使用本地模板或手动编辑。");
    } finally {
      generationActive.current = false;
      setGenerating(false);
    }
  }

  async function save(advance: boolean) {
    if (busy || (advance && (!breakdownReady || !draftReady))) return;
    if (dirty && !locked) {
      const publication = copyChanged
        ? { ...run.publication, checks: { experience: false, claims: false, originality: false }, reviewNotes: "" }
        : run.publication;
      if (!(await onSave({ ...run, draft, publication }, "已保存改写草稿。"))) return;
      setEdits({});
      setAlternate(null);
    }
    if (advance) onNext();
  }

  return (
    <div className="space-y-4">
      <section className={panel} aria-labelledby="xhs-rewrite-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="xhs-rewrite-title" className="text-base font-semibold text-slate-900">改写草稿</h2>
            <p className="mt-1 text-sm text-slate-600">做 A/B 对比时，每个变体只替换一个变量，其余条件尽量一致。</p>
          </div>
          {onNewVariant && <button type="button" className={secondary} onClick={onNewVariant} disabled={busy}>新建变体</button>}
        </div>
        {!breakdownReady && <p className="mt-3 text-sm text-amber-800">先完成并保存六项拆解，才能生成或进入发布。</p>}
        {locked && <p className="mt-3 text-sm text-slate-600">此变体已定稿。可以新建变体继续改写。</p>}
        {run.breakdown.transfer.trim() && <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm text-slate-700"><strong>沿用规则 </strong>{run.breakdown.transfer}</p>}
        <fieldset className="mt-4 space-y-3" disabled={busy || locked}>
          <legend className="mb-2 text-sm font-semibold text-slate-900">只替换</legend>
          <div className="flex flex-wrap gap-2">
            {axes.map(({ value, label }) => (
              <button type="button" key={value} className={draft.axis === value ? primary : secondary} aria-pressed={draft.axis === value} onClick={() => {
                setEdits((current) => ({ ...current, axis: value }));
                setAlternate(null);
                setMessage("");
              }}>{label}</button>
            ))}
          </div>
          <label className="block text-sm font-medium text-slate-800">改写方向
            <textarea className={field} rows={2} maxLength={noteLimit} value={draft.direction} placeholder="例如把人群换成已有同类产品、正在升级的人。" onChange={(event) => {
              setEdits((current) => ({ ...current, direction: event.target.value }));
              setAlternate(null);
              setMessage("");
            }} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={!breakdownReady || !modelEnabled} onClick={() => void suggest()}>{generating ? "正在生成…" : "生成 AI 草稿"}</button>
            <button type="button" className={secondary} disabled={!breakdownReady} onClick={() => {
              setError("");
              applySuggestion(localDraft(product, draft.axis), "本地模板草稿");
            }}>用本地模板起草</button>
          </div>
          {alternate && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
              <p className="font-semibold">{alternate.origin}</p>
              <p className="break-words">{alternate.copy.title}</p>
              {alternate.copy.coverText && <p className="break-words">{alternate.copy.coverText}</p>}
              <p className="max-h-40 overflow-auto whitespace-pre-wrap break-words">{alternate.copy.body}</p>
              <button type="button" className={secondary} onClick={() => {
                setEdits((current) => ({ ...current, ...alternate.copy }));
                setAlternate(null);
                setMessage("已替换标题、封面字和正文。请校对后保存。");
              }}>替换草稿内容</button>
            </div>
          )}
          {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
          {message && <p className="text-sm text-slate-600" role="status">{message}</p>}
          <label className="block text-sm font-medium text-slate-800">标题
            <input className={field} maxLength={titleLimit} value={draft.title} onChange={(event) => setEdits((current) => ({ ...current, title: event.target.value }))} />
          </label>
          <label className="block text-sm font-medium text-slate-800">封面字
            <input className={field} maxLength={coverLimit} value={draft.coverText} onChange={(event) => setEdits((current) => ({ ...current, coverText: event.target.value }))} />
          </label>
          <label className="block text-sm font-medium text-slate-800">正文
            <textarea className={field} rows={9} maxLength={bodyLimit} value={draft.body} onChange={(event) => setEdits((current) => ({ ...current, body: event.target.value }))} />
          </label>
          <label className="block text-sm font-medium text-slate-800">编辑原因
            <textarea className={field} rows={2} maxLength={noteLimit} value={draft.editReason} placeholder="例如把效果描述替换为实测尺寸。" onChange={(event) => setEdits((current) => ({ ...current, editReason: event.target.value }))} />
          </label>
        </fieldset>
        {!draftReady && !locked && <p className="mt-3 text-sm text-slate-600">填写标题、封面字和正文后可进入定稿。未写完的内容可以先保存。</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className={secondary} disabled={busy || locked || !dirty} onClick={() => void save(false)}>{saving ? "保存中…" : "存为草稿"}</button>
          <button type="button" className={primary} disabled={busy || !breakdownReady || !draftReady} onClick={() => void save(true)}>{dirty ? "保存并去定稿" : "进入定稿与发布"}</button>
        </div>
      </section>
      <SourceContext sample={sample} product={product} rules={rules} ruleHistory={ruleHistory} />
    </div>
  );
}

export default function XhsAnalysisStages(props: Props) {
  return props.page === "decode"
    ? <BreakdownStage key={props.run.id} {...props} />
    : <RewriteStage key={props.run.id} {...props} />;
}
