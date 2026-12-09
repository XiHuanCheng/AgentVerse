"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { configApi, ConfigApiError } from "../../../lib/config-api";
import type { XhsDiscoveryNoteDto, XhsProductDto, XhsRunDto, XhsSampleDto, XhsSampleStatus, XhsStage, XhsThresholdsDto, XhsWorkbenchDto } from "../../../lib/config-api";
import { useDataTaskIdentity } from "../data-task-identity";
import XhsAnalysisStages from "./XhsAnalysisStages";
import XhsDeliveryStages, { historicalClickThrough } from "./XhsDeliveryStages";
import XhsDiscoveryPanel, { xhsNoteUrlKey } from "./XhsDiscoveryPanel";
import XhsStageRules from "./XhsStageRules";
import XhsStageContext from "./XhsStageContext";
import XhsRectificationPanel from "./XhsRectificationPanel";
import { createDemoXhsWorkbench, isDemoXhsMetricSource, XHS_DEMO_RECTIFICATION_PRODUCT_ID } from "./xhs-demo-workbench";
import { blankXhsRun, hasXhsBreakdown, hasXhsDraft, repeatedXhsRules, xhsRuleResults, xhsStages } from "./xhs-workflow";
import layout from "./XhsWorkbenchPanel.module.css";

type Page = "overview" | "products" | "rectifications" | XhsStage;
type WorkspaceView = "actual" | "demo";
type SampleFilter = "all" | XhsSampleStatus;
type SampleMetrics = Pick<XhsSampleDto, "followers" | "likes" | "collections" | "comments">;
type SampleDraft = Omit<XhsSampleDto, keyof SampleMetrics> & Record<keyof SampleMetrics, string> & { discoveryId?: string };

const phaseDetails: Record<XhsStage, { mark: string; queued: string; skill: string; sources: string; connection: string; handoff: string }> = {
  samples: { mark: "P", queued: "待筛选", skill: "低粉高赞、近期与意向识别", sources: "品类、读者、样本与上一轮复盘", connection: "Qovia 关键词搜索或人工录入", handoff: "逐篇入选或剔除" },
  decode: { mark: "P", queued: "入选待拆", skill: "选题、标题、封面、正文、评论、复用", sources: "原文、封面、评论、产品卖点", connection: "工作区模型 · 拆解", handoff: "确认拆解和可复用规则" },
  rewrite: { mark: "P", queued: "可改写", skill: "草稿、标题与封面文案", sources: "拆解、产品档案与写作规范", connection: "工作区模型 · 改写", handoff: "单变量改稿并记录修改原因" },
  publish: { mark: "D", queued: "草稿与待发布", skill: "发布风险与表达检查", sources: "草稿、素材依据、检查清单", connection: "工作区模型审稿，人工发布", handoff: "人工确认定稿与发布链接" },
  backfill: { mark: "C", queued: "已发布待回填", skill: "点击率与分档计算", sources: "发布记录、曝光、浏览、互动与询单", connection: "录入创作者后台数据", handoff: "核对指标并保存阈值" },
  diagnose: { mark: "A", queued: "待复盘", skill: "漏斗诊断与规则胜率", sources: "评级、拆解规则和改写变量", connection: "根据工作台数据计算", handoff: "选择放大、裂变、复用或停止" },
};
const sampleStatuses: Record<XhsSampleStatus, string> = {
  candidate: "候选",
  selected: "入选",
  discarded: "剔除",
};
const metricFields: { id: keyof SampleMetrics; label: string }[] = [
  { id: "followers", label: "作者粉丝数" },
  { id: "likes", label: "点赞数" },
  { id: "collections", label: "收藏数" },
  { id: "comments", label: "评论数" },
];

const card = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const button = "inline-flex min-h-9 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${button} bg-slate-900 text-white hover:bg-slate-700`;
const secondary = `${button} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100`;
const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-sky-700 focus:outline-1 focus:outline-sky-700";
const statusColor: Record<XhsSampleStatus, string> = {
  candidate: "bg-slate-100 text-slate-700",
  selected: "bg-emerald-100 text-emerald-900",
  discarded: "bg-rose-100 text-rose-900",
};

function newProduct(): XhsProductDto {
  return { id: "", name: "", category: "", audience: "", sellingPoints: "", price: "", scenes: "", evidence: "" };
}

function sampleDraft(productId: string, sample?: XhsSampleDto): SampleDraft {
  return {
    id: sample?.id ?? "",
    productId,
    title: sample?.title ?? "",
    url: sample?.url ?? "",
    author: sample?.author ?? "",
    publishedOn: sample?.publishedOn ?? "",
    notes: sample?.notes ?? "",
    status: sample?.status ?? "candidate",
    rejectionReason: sample?.rejectionReason ?? "",
    followers: sample ? String(sample.followers) : "",
    likes: sample ? String(sample.likes) : "",
    collections: sample ? String(sample.collections) : "",
    comments: sample ? String(sample.comments) : "",
    intentSignal: sample?.intentSignal ?? "",
    coverText: sample?.coverText ?? "",
    sourceText: sample?.sourceText ?? "",
    contentType: sample?.contentType ?? "",
  };
}

function discoveredSampleId(productId: string, noteId: string): string {
  return `qovia:${productId}:${noteId}`;
}

function sampleRecord(draft: Omit<SampleDraft, "discoveryId">, id: string): XhsSampleDto {
  return {
    ...draft,
    id,
    title: draft.title.trim(),
    url: draft.url.trim(),
    followers: Number(draft.followers),
    likes: Number(draft.likes),
    collections: Number(draft.collections),
    comments: Number(draft.comments),
  };
}

function isRecent(publishedOn: string): boolean {
  if (!publishedOn) return false;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const age = (today - Date.parse(publishedOn)) / 86_400_000;
  return age >= 0 && age < 30;
}

function allowedNoteLink(value: string): boolean {
  if (!value) return true;
  if (!/^https?:\/\//iu.test(value) || /[\s\\]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && !url.port &&
      (url.hostname === "xiaohongshu.com" || url.hostname.endsWith(".xiaohongshu.com") || url.hostname === "xhslink.com");
  } catch {
    return false;
  }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 text-sm font-medium text-slate-800">{label}{children}</label>;
}

function countWorkflow(samples: XhsSampleDto[], runs: XhsRunDto[]): Record<XhsStage, number> {
  const operationalRuns = runs.filter((run) => !run.metricSource);
  const historicalSamples = new Set(runs.filter((run) => run.metricSource).map((run) => run.sampleId));
  return {
    samples: samples.filter((sample) => sample.status === "candidate").length,
    decode: samples.filter((sample) => sample.status === "selected" && !historicalSamples.has(sample.id) && !hasXhsBreakdown(operationalRuns.find((run) => run.id === sample.id))).length,
    rewrite: samples.filter((sample) => sample.status === "selected" && operationalRuns.some((run) => run.sampleId === sample.id && hasXhsBreakdown(run))).length,
    publish: operationalRuns.filter((run) => hasXhsDraft(run) && run.publication.state !== "published").length,
    backfill: operationalRuns.filter((run) => run.publication.state === "published" && !run.metrics).length,
    diagnose: runs.filter((run) => run.metrics && run.decision === "pending").length,
  };
}

function isEmptyWorkspace(workbench: XhsWorkbenchDto | null): boolean {
  return workbench?.revision === 0 && workbench.state.products.length === 0
    && workbench.state.samples.length === 0 && workbench.state.runs.length === 0;
}

function readWorkspaceView(key: string): WorkspaceView | null {
  try {
    return sessionStorage.getItem(key) === "actual" ? "actual" : null;
  } catch {
    return null;
  }
}

function focusDemoProduct(workbench: XhsWorkbenchDto): XhsWorkbenchDto {
  return { ...workbench, state: { ...workbench.state, activeProductId: XHS_DEMO_RECTIFICATION_PRODUCT_ID } };
}

export default function XhsWorkbenchPanel({ onBack, focusedRectificationId, onBackToReview, initialDemo = false }: {
  onBack: () => void;
  focusedRectificationId?: string;
  onBackToReview: (sessionId: string, template?: "shop-review-demo") => Promise<void>;
  initialDemo?: boolean;
}) {
  const { scopeKey } = useDataTaskIdentity();
  const viewPreferenceKey = `datalab.xhsWorkbench.view:${scopeKey}`;
  const [page, setPage] = useState<Page>(focusedRectificationId ? "rectifications" : "overview");
  const [focusedTaskId, setFocusedTaskId] = useState(focusedRectificationId);
  const [savedWorkbench, setWorkbench] = useState<XhsWorkbenchDto | null>(null);
  const [view, setView] = useState<WorkspaceView | null>(() => initialDemo ? "demo" : readWorkspaceView(viewPreferenceKey));
  const [demoState, setDemoState] = useState<XhsWorkbenchDto>(() => {
    const fixture = createDemoXhsWorkbench();
    return initialDemo && focusedRectificationId ? focusDemoProduct(fixture) : fixture;
  });
  const demoWorkbench = view === "demo" || (view === null && isEmptyWorkspace(savedWorkbench)) ? demoState : null;
  const workbench = demoWorkbench ?? savedWorkbench;
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const [productForm, setProductForm] = useState<XhsProductDto | null>(null);
  const [sampleForm, setSampleForm] = useState<SampleDraft | null>(null);
  const [discard, setDiscard] = useState<{ id: string; reason: string } | null>(null);
  const [filter, setFilter] = useState<SampleFilter>("all");
  const [search, setSearch] = useState("");
  const [keyword, setKeyword] = useState("");
  const [shareLink, setShareLink] = useState("");
  const [signal, setSignal] = useState<"all" | "low" | "recent" | "intent">("all");
  const [stageSampleId, setStageSampleId] = useState("");
  const [stageRunId, setStageRunId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    configApi.getXhsWorkbench(controller.signal).then((loaded) => {
      if (!controller.signal.aborted) setWorkbench(loaded);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError("加载工作台失败，请重试。");
    });
    return () => controller.abort();
  }, [reload]);

  const state = workbench?.state;
  const activeProduct = state?.products.find((product) => product.id === state.activeProductId);
  const samples = state?.samples.filter((sample) => sample.productId === activeProduct?.id) ?? [];
  const sampleIds = new Set(samples.map((sample) => sample.id));
  const runs = state?.runs.filter((run) => sampleIds.has(run.sampleId)) ?? [];
  const counts = countWorkflow(samples, runs);
  const phase = xhsStages.find((stage) => stage.id === page);
  const phaseIndex = xhsStages.findIndex((stage) => stage.id === page);
  const historicalSamples = new Set(runs.filter((run) => run.metricSource).map((run) => run.sampleId));
  const eligibleRuns = runs.filter((run) => {
    if (page === "publish") return !run.metricSource && hasXhsDraft(run);
    if (page === "backfill") return run.publication.state === "published" || Boolean(run.metricSource && run.metrics);
    if (page === "diagnose") return Boolean(run.metrics);
    return !run.metricSource && hasXhsBreakdown(run);
  });
  const eligibleSamples = samples.filter((sample) => {
    if (page === "decode") return sample.status === "selected" && !historicalSamples.has(sample.id);
    if (page === "rewrite" && sample.status !== "selected") return false;
    return eligibleRuns.some((run) => run.sampleId === sample.id);
  });
  const waitingBackfill = demoWorkbench && page === "backfill"
    ? eligibleRuns.find((run) => run.publication.state === "published" && !run.metrics)
    : undefined;
  const stageSample = eligibleSamples.find((sample) => sample.id === stageSampleId)
    ?? eligibleSamples.find((sample) => sample.id === waitingBackfill?.sampleId)
    ?? eligibleSamples[0];
  const stageRuns = eligibleRuns.filter((run) => run.sampleId === stageSample?.id);
  const activeRun = stageSample && (page === "decode"
    ? runs.find((run) => run.id === stageSample.id) ?? blankXhsRun(stageSample.id)
    : stageRuns.find((run) => run.id === stageRunId)
      ?? stageRuns.find((run) => run.id === waitingBackfill?.id) ?? stageRuns[0]);
  const historicalSource = activeRun?.metricSource ?? (demoWorkbench && page === "backfill"
    ? runs.find((run) => isDemoXhsMetricSource(run.metricSource))?.metricSource
    : undefined);
  const simulatedSource = isDemoXhsMetricSource(historicalSource);
  const historicalRuns = historicalSource ? runs.filter((run) => run.metricSource?.url === historicalSource.url && run.metrics) : [];
  const notesByStage: Record<XhsStage, string[]> = {
    samples: samples.filter((sample) => sample.rejectionReason).map((sample) => `${sample.title} · ${sample.rejectionReason}`),
    decode: [],
    rewrite: runs.filter((run) => run.draft.editReason).map((run) => `${run.draft.title} · ${run.draft.editReason}`),
    publish: runs.filter((run) => run.publication.reviewNotes).map((run) => `${run.draft.title} · ${run.publication.reviewNotes}`),
    backfill: [],
    diagnose: runs.filter((run) => run.decisionNotes).map((run) => `${run.draft.title} · ${run.decisionNotes}`),
  };
  const sampleCounts = {
    candidate: samples.filter((sample) => sample.status === "candidate").length,
    selected: samples.filter((sample) => sample.status === "selected").length,
    discarded: samples.filter((sample) => sample.status === "discarded").length,
  };
  const needle = search.trim().toLowerCase();
  const visibleSamples = samples.filter((sample) =>
    (filter === "all" || filter === sample.status) &&
    (signal === "all" || signal === "low" && sample.followers < 5000 && sample.likes >= 1000 ||
      signal === "recent" && isRecent(sample.publishedOn) || signal === "intent" && sample.intentSignal.trim()) &&
    `${sample.title} ${sample.author} ${sample.notes} ${sample.contentType} ${sample.sourceText} ${sample.intentSignal}`.toLowerCase().includes(needle),
  );

  function navigate(next: Page) {
    setPage(next);
    setProductForm(null);
    setSampleForm(null);
    setDiscard(null);
    if (workbench) setError("");
    setNotice("");
  }

  function openStage(next: XhsStage, sampleId: string, runId = "") {
    setStageSampleId(sampleId);
    setStageRunId(runId);
    navigate(next);
  }

  function browseStage(next: XhsStage) {
    if (demoWorkbench && next === "backfill" && page !== next) {
      setStageSampleId("");
      setStageRunId("");
    }
    navigate(next);
  }

  function focusRectification(taskId: string | undefined, simulation = false) {
    setFocusedTaskId(taskId);
    if (simulation) {
      setView("demo");
      setDemoState(focusDemoProduct);
      setStageSampleId("");
      setStageRunId("");
    }
  }

  function switchWorkspace() {
    const next = demoWorkbench ? "actual" : "demo";
    setView(next);
    if (next === "demo") setDemoState(createDemoXhsWorkbench());
    try {
      if (next === "actual") sessionStorage.setItem(viewPreferenceKey, "actual");
      else sessionStorage.removeItem(viewPreferenceKey);
    } catch {
      // The current panel selection still applies when browser storage is unavailable.
    }
    setStageSampleId("");
    setStageRunId("");
    setKeyword("");
    setShareLink("");
    setFilter("all");
    setSignal("all");
    setSearch("");
    navigate("overview");
  }

  async function save(next: XhsWorkbenchDto["state"], message: string): Promise<boolean> {
    if (!workbench || saveInFlight.current) return false;
    if (demoWorkbench) {
      setDemoState({ revision: demoWorkbench.revision + 1, state: next });
      setError("");
      setNotice(message);
      return true;
    }
    saveInFlight.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await configApi.saveXhsWorkbench({ revision: workbench.revision, state: next });
      setWorkbench(saved);
      setNotice(message);
      return true;
    } catch (cause) {
      if (cause instanceof ConfigApiError && cause.status === 409) {
        try {
          setWorkbench(await configApi.getXhsWorkbench());
          setError("已加载另一窗口保存的最新数据。请核对当前编辑内容后重新保存。");
        } catch {
          setError("工作台已在另一窗口更新，加载最新数据失败。请稍后重试。");
        }
      } else {
        setError(cause instanceof ConfigApiError && cause.status === 413
          ? "工作台数据超出单次保存容量。请压缩过长的原文或草稿。"
          : cause instanceof ConfigApiError && cause.status === 400
            ? "保存失败，请检查字段内容和长度。"
            : "保存失败，请重试。");
      }
      return false;
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  function saveRun(run: XhsRunDto, message: string): Promise<boolean> {
    if (!state) return Promise.resolve(false);
    const exists = state.runs.some((entry) => entry.id === run.id);
    return save({ ...state, runs: exists ? state.runs.map((entry) => entry.id === run.id ? run : entry) : [...state.runs, run] }, message);
  }

  async function newVariant(run: XhsRunDto) {
    const next = { ...blankXhsRun(run.sampleId, crypto.randomUUID()), breakdown: { ...run.breakdown } };
    if (await saveRun(next, "已新建同源草稿。")) setStageRunId(next.id);
  }

  function saveThresholds(thresholds: XhsThresholdsDto): Promise<boolean> {
    if (!state) return Promise.resolve(false);
    return save({ ...state, settings: { ...state.settings, thresholds } }, "评级标准已保存。");
  }

  function importLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeProduct) return;
    const url = shareLink.trim().match(/https?:\/\/[^\s<>，。；！]+/iu)?.[0] ?? "";
    if (!url || !allowedNoteLink(url)) {
      setError("请粘贴小红书笔记链接或含链接的分享文案。");
      return;
    }
    const existing = samples.find((sample) => xhsNoteUrlKey(sample.url) === xhsNoteUrlKey(url));
    setError("");
    setNotice(existing ? "已打开这个链接的既有样本。" : "已填入链接，可继续填写笔记内容和指标。");
    setSampleForm({ ...sampleDraft(activeProduct.id, existing), url });
    setShareLink("");
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state || !productForm) return;
    const name = productForm.name.trim();
    if (!name) {
      setError("请输入产品名称。");
      return;
    }
    const record = { ...productForm, id: productForm.id || crypto.randomUUID(), name };
    const saved = await save({
      ...state,
      activeProductId: productForm.id ? state.activeProductId : record.id,
      products: productForm.id
        ? state.products.map((product) => product.id === record.id ? record : product)
        : [...state.products, record],
    }, "已保存产品档案。");
    if (saved) setProductForm(null);
  }

  async function saveSample(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state || !sampleForm) return;
    const title = sampleForm.title.trim();
    const url = sampleForm.url.trim();
    if (!title || !allowedNoteLink(url)) {
      setError(title ? "请输入完整的小红书笔记链接或小红书短链接。" : "请输入笔记标题。");
      return;
    }
    const { discoveryId, ...draft } = sampleForm;
    if (discoveryId && metricFields.some(({ id }) => draft[id] === "")) {
      setError("请核对并补齐未知指标后再保存到候选。只有实际数值为零时才填写 0。");
      return;
    }
    if (Number(sampleForm.likes) >= 1000 && sampleForm.followers === "") {
      setError("请填写作者粉丝数，以便判断是否低粉高赞。");
      return;
    }
    const previous = state.samples.find((sample) => sample.id === sampleForm.id);
    const id = previous?.id || (discoveryId && discoveryId.length <= 120 ? discoveryId : crypto.randomUUID());
    const urlKey = xhsNoteUrlKey(url);
    const duplicate = state.samples.some((entry) => entry.id !== previous?.id && entry.productId === draft.productId &&
      (entry.id === id || Boolean(urlKey && urlKey !== xhsNoteUrlKey(previous?.url ?? "") && xhsNoteUrlKey(entry.url) === urlKey)));
    if (duplicate) {
      setError("这篇笔记已在当前产品的样本列表中。");
      return;
    }
    const record: XhsSampleDto = {
      ...sampleRecord(draft, id),
      status: previous?.status ?? "candidate",
      rejectionReason: previous?.rejectionReason ?? "",
    };
    const saved = await save({
      ...state,
      samples: sampleForm.id
        ? state.samples.map((sample) => sample.id === record.id ? record : sample)
        : [record, ...state.samples],
    }, "已保存笔记样本。");
    if (saved) {
      setSampleForm(null);
      setFilter("all");
      setSearch("");
      setSignal("all");
    }
  }

  function isDiscoverySaved(note: XhsDiscoveryNoteDto): boolean {
    if (!activeProduct) return false;
    const id = discoveredSampleId(activeProduct.id, note.id);
    const urlKey = xhsNoteUrlKey(note.url);
    return samples.some((sample) => sample.id === id || Boolean(urlKey && xhsNoteUrlKey(sample.url) === urlKey));
  }

  async function saveDiscoveredSample(note: XhsDiscoveryNoteDto) {
    if (!state || !activeProduct || demoWorkbench || isDiscoverySaved(note)) return;
    const id = discoveredSampleId(activeProduct.id, note.id);
    const date = note.publishedOn.slice(0, 10);
    const draft: SampleDraft = {
      ...sampleDraft(activeProduct.id),
      title: note.title.trim().slice(0, 120),
      url: xhsNoteUrlKey(note.url) ? note.url.slice(0, 500) : "",
      author: note.author.slice(0, 120),
      publishedOn: /^\d{4}-\d{2}-\d{2}$/u.test(date) ? date : "",
      notes: "来自 Qovia 关键词搜索。",
      sourceText: note.sourceText?.slice(0, 6000) ?? "",
      followers: note.followers === null ? "" : String(note.followers),
      likes: note.likes === null ? "" : String(note.likes),
      collections: note.collections === null ? "" : String(note.collections),
      comments: note.comments === null ? "" : String(note.comments),
    };
    if (!draft.title || metricFields.some(({ id: metric }) => draft[metric] === "")) {
      setError("");
      setNotice("请核对并补齐笔记资料和未知指标，再保存为候选。");
      setDiscard(null);
      setSampleForm({ ...draft, discoveryId: id });
      return;
    }
    const record = sampleRecord(draft, id.length <= 120 ? id : crypto.randomUUID());
    if (await save({ ...state, samples: [record, ...state.samples] }, "已加入候选笔记。")) {
      setFilter("all");
      setSearch("");
      setSignal("all");
    }
  }

  async function changeSampleStatus(id: string, status: XhsSampleStatus, reason = "") {
    if (!state) return;
    if (status === "discarded" && !reason.trim()) {
      setError("请输入剔除原因。");
      return;
    }
    const saved = await save({
      ...state,
      samples: state.samples.map((sample) => sample.id === id
        ? { ...sample, status, rejectionReason: reason.trim() }
        : sample),
    }, `已标记为${sampleStatuses[status]}。`);
    if (saved) setDiscard(null);
  }

  async function selectProduct(id: string) {
    if (state && await save({ ...state, activeProductId: id }, "已切换当前产品。")) {
      setProductForm(null);
      setSampleForm(null);
      setDiscard(null);
      setFilter("all");
      setSearch("");
      setSignal("all");
      setStageSampleId("");
      setStageRunId("");
      setKeyword("");
      setShareLink("");
    }
  }

  function openProducts() {
    navigate("products");
    if (!activeProduct) setProductForm(newProduct());
  }

  return (
    <section className={`${layout.viewport} min-h-0 min-w-0 flex-1 overflow-y-auto bg-slate-50 text-slate-950`} aria-labelledby="xhs-workbench-title">
      <div className={layout.frame}>
        <nav className={layout.navigation} aria-label="小红书运营页面">
          <button type="button" className={`${button} justify-start text-slate-700 hover:bg-slate-100`} onClick={onBack} disabled={saving}>
            <span aria-hidden="true" className="mr-1.5">←</span> 返回数据任务
          </button>
          <button type="button" className={layout.navigationButton} aria-current={page === "overview" ? "page" : undefined} disabled={saving} onClick={() => navigate("overview")}>总览</button>
          <div className={layout.navigationGroup}>
            {xhsStages.map(({ id, label }) => (
              <button key={id} type="button" className={layout.navigationButton} aria-current={page === id ? "page" : undefined} disabled={saving} onClick={() => browseStage(id)}>
                <span>{label}</span>{state && <span className="text-xs tabular-nums" aria-hidden="true">{counts[id]}</span>}
              </button>
            ))}
          </div>
          <button type="button" className={layout.navigationButton} aria-current={page === "products" ? "page" : undefined} disabled={saving} onClick={() => navigate("products")}>
            <span>产品档案</span>{state && <span className="text-xs tabular-nums" aria-hidden="true">{state.products.length}</span>}
          </button>
          <button type="button" className={layout.navigationButton} aria-current={page === "rectifications" ? "page" : undefined} disabled={saving} onClick={() => { setFocusedTaskId(undefined); navigate("rectifications"); }}>
            商品整改
          </button>
        </nav>
        <div className={`${layout.content} space-y-4`}>
        <header className={card}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 id="xhs-workbench-title" className="text-2xl font-semibold tracking-tight">小红书运营工作台</h1>
              <p className="mt-1 text-sm text-slate-600">{page === "rectifications" ? "商品整改" : "从选题与样本拆解，到发布回填和复盘决策。"}</p>
            </div>
            {page !== "rectifications" && <div className="flex flex-wrap items-end gap-3">
              {state && state.products.length > 0 && <div className="w-full sm:w-56">
                <Field label="当前产品">
                  <select className={field} value={activeProduct?.id ?? ""} disabled={saving} onChange={(event) => void selectProduct(event.target.value)}>
                    {!activeProduct && <option value="" disabled>选择产品</option>}
                    {state.products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                  </select>
                </Field>
              </div>}
              <button type="button" className={secondary} disabled={saving} onClick={switchWorkspace}>{demoWorkbench ? "返回我的工作区" : "查看演练数据"}</button>
            </div>}
          </div>
          {demoWorkbench && page !== "rectifications" && <p role="note" className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-950">当前使用演练数据。改动保留在本次打开中，刷新或退出后重置。</p>}
        </header>

        {page === "rectifications" && (
          <XhsRectificationPanel focusedTaskId={focusedTaskId} onFocusTask={focusRectification} onBackToReview={onBackToReview} />
        )}
        {page !== "rectifications" && error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-900">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-900">{notice}</p>}
        {page !== "rectifications" && !state && (loadError ? (
          <div className={card}>
            <p role="alert" className="mb-3 text-rose-900">{loadError}</p>
            <button type="button" className={secondary} onClick={() => { setLoadError(""); setReload((value) => value + 1); }}>重新加载</button>
          </div>
        ) : <p role="status" className="text-sm text-slate-600">正在加载工作台…</p>)}

        {state && page === "overview" && (
          <>
            <section className={card} aria-labelledby="xhs-overview">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="xhs-overview" className="text-base font-semibold">{activeProduct?.name ?? "从产品档案开始"}</h2>
                  <p className="mt-1 text-sm text-slate-600">{activeProduct ? "查看当前产品的样本进度。" : "创建产品档案后，就可以按产品管理笔记和筛选结果。"}</p>
                </div>
                <button type="button" className={primary} onClick={activeProduct ? () => navigate("samples") : openProducts}>
                  {activeProduct ? "筛选笔记样本" : "创建产品档案"}
                </button>
              </div>
              {activeProduct && (
                <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[["笔记样本", samples.length], ["候选", sampleCounts.candidate], ["入选", sampleCounts.selected], ["剔除", sampleCounts.discarded]].map(([label, count]) => (
                    <div key={label} className="rounded-xl bg-slate-100 px-4 py-3">
                      <dt className="text-xs font-medium text-slate-600">{label}</dt>
                      <dd className="mt-1 text-2xl font-semibold tabular-nums">{count}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
            <section className={card} aria-labelledby="xhs-stages">
              <h2 id="xhs-stages" className="text-base font-semibold">运营流程</h2>
              <div className={`${layout.metricGrid} mt-3`}>
                {xhsStages.map((stage) => (
                  <button key={stage.id} type="button" className={layout.metricCard} onClick={() => browseStage(stage.id)}>
                    <span className="text-sm font-semibold">{phaseDetails[stage.id].mark} · {stage.label}</span>
                    <strong className="text-3xl font-semibold tabular-nums">{counts[stage.id]}</strong>
                    <span className="text-xs text-slate-600">{phaseDetails[stage.id].queued}</span>
                  </button>
                ))}
              </div>
            </section>
            <section className={card} aria-labelledby="xhs-capabilities-title">
              <h2 id="xhs-capabilities-title" className="text-base font-semibold">节点能力一览</h2>
              <div className="mt-3 overflow-x-auto" role="region" aria-label="节点能力一览表" tabIndex={0}>
                <table className={layout.capabilitiesTable}>
                  <thead><tr>{["节点", "调用 Skill", "积累知识库", "使用上下文", "接口与数据来源", "人工确认点"].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
                  <tbody>{xhsStages.map((stage) => {
                    const details = phaseDetails[stage.id];
                    return <tr key={stage.id}>
                      <th scope="row"><button type="button" className="font-semibold text-sky-900 underline-offset-4 hover:underline" onClick={() => navigate(stage.id)} aria-label={`查看${stage.label}能力`}>{stage.label}</button></th>
                      <td>{details.skill}</td><td>{stage.rulesTitle}</td><td>{details.sources}</td><td>{details.connection}</td><td>{details.handoff}</td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {state && page === "products" && (
          <section className={card} aria-labelledby="xhs-products">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="xhs-products" className="text-base font-semibold">产品档案</h2>
              {!productForm && <button type="button" className={primary} onClick={() => { setError(""); setNotice(""); setProductForm(newProduct()); }}>新建档案</button>}
            </div>
            {productForm && (
              <form key={productForm.id} aria-label={productForm.id ? "编辑产品档案" : "新建产品档案"} className="mt-4" onSubmit={(event) => void saveProduct(event)}>
                <fieldset disabled={saving} className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <Field label="产品名称"><input className={field} autoFocus required maxLength={120} value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} /></Field>
                  <Field label="品类"><input className={field} maxLength={120} value={productForm.category} onChange={(event) => setProductForm({ ...productForm, category: event.target.value })} /></Field>
                  <Field label="价格带"><input className={field} maxLength={80} value={productForm.price} onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} /></Field>
                  <Field label="目标受众"><input className={field} maxLength={500} value={productForm.audience} onChange={(event) => setProductForm({ ...productForm, audience: event.target.value })} /></Field>
                  <div className="sm:col-span-2"><Field label="卖点与依据"><textarea className={field} rows={3} maxLength={2000} value={productForm.sellingPoints} onChange={(event) => setProductForm({ ...productForm, sellingPoints: event.target.value })} /></Field></div>
                  <Field label="适用场景"><textarea className={field} rows={2} maxLength={2000} value={productForm.scenes} onChange={(event) => setProductForm({ ...productForm, scenes: event.target.value })} /></Field>
                  <Field label="可视化证据"><textarea className={field} rows={2} maxLength={2000} value={productForm.evidence} onChange={(event) => setProductForm({ ...productForm, evidence: event.target.value })} /></Field>
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <button className={primary} type="submit">{saving ? "保存中…" : "保存档案"}</button>
                    <button className={secondary} type="button" onClick={() => { setProductForm(null); setError(""); }}>取消</button>
                  </div>
                </fieldset>
              </form>
            )}
            {!productForm && state.products.length === 0 && <p className="mt-3 text-sm text-slate-600">还没有产品档案。</p>}
            {state.products.length > 0 && (
              <ul className="mt-4 divide-y divide-slate-100">
                {state.products.map((product) => (
                  <li key={product.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1 break-words text-sm">
                      <p className="font-semibold">{product.name}{activeProduct?.id === product.id && <span className="ml-2 text-xs font-normal text-sky-800">当前产品</span>}</p>
                      {[product.category, product.price, product.audience].some(Boolean) && <p className="mt-1 text-slate-600">{[product.category, product.price, product.audience].filter(Boolean).join(" · ")}</p>}
                      {product.sellingPoints && <p className="mt-1 whitespace-pre-wrap text-slate-600">{product.sellingPoints}</p>}
                      {product.scenes && <p className="mt-1 whitespace-pre-wrap text-slate-600">适用场景　{product.scenes}</p>}
                      {product.evidence && <p className="mt-1 whitespace-pre-wrap text-slate-600">可视化证据　{product.evidence}</p>}
                      <p className="mt-1 text-slate-600">样本 {state.samples.filter((sample) => sample.productId === product.id).length} 篇 · 草稿 {state.runs.filter((run) => hasXhsDraft(run) && state.samples.some((sample) => sample.id === run.sampleId && sample.productId === product.id)).length} 篇</p>
                    </div>
                    <button type="button" className={secondary} disabled={saving} aria-label={`编辑 ${product.name}`} onClick={() => { setError(""); setNotice(""); setProductForm({ ...product }); }}>编辑</button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {state && phase && <div className={layout.stageGrid}>
          <div className={`${layout.stageMain} space-y-4`}>
        {page === "samples" && (
          <section className={card} aria-labelledby="xhs-samples">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="xhs-samples" className="text-base font-semibold">找爆款</h2>
                {activeProduct && <p className="mt-1 text-sm text-slate-600">{demoWorkbench ? "在已有演练样本中筛选，或手工录入笔记。" : "按关键词查找真实笔记并加入候选，也可以手工录入。"}</p>}
              </div>
              {activeProduct && !sampleForm && <button type="button" className={primary} disabled={saving} onClick={() => { setError(""); setNotice(""); setDiscard(null); setSampleForm(sampleDraft(activeProduct.id)); }}>添加样本</button>}
            </div>
            {!activeProduct && (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                <p>选择产品后才能录入和筛选样本。</p>
                <button type="button" className={secondary} onClick={openProducts}>打开产品档案</button>
              </div>
            )}
            {activeProduct && !demoWorkbench && (
              <div className="mt-4" hidden={Boolean(sampleForm)}>
                <XhsDiscoveryPanel key={activeProduct.id} keyword={keyword} category={activeProduct.category} saving={saving}
                  onKeywordChange={setKeyword} isSaved={isDiscoverySaved} onSave={saveDiscoveredSample} />
              </div>
            )}
            {activeProduct && !sampleForm && (
              <div className={`mt-4 grid gap-3 rounded-xl bg-slate-50 p-3 ${demoWorkbench ? "lg:grid-cols-2" : ""}`}>
                {demoWorkbench && <div>
                  <Field label="平台搜索关键词"><input className={field} maxLength={100} placeholder={activeProduct.category} value={keyword} onChange={(event) => setKeyword(event.target.value)} /></Field>
                  {keyword.trim() && <a className={`${secondary} mt-2`} target="_blank" rel="noreferrer" href={`https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword.trim())}`}>打开小红书搜索</a>}
                </div>}
                <form onSubmit={importLink}>
                  <Field label="导入笔记链接"><input className={field} maxLength={2000} value={shareLink} placeholder="链接或小红书分享文案" onChange={(event) => setShareLink(event.target.value)} /></Field>
                  <button type="submit" className={`${secondary} mt-2`} disabled={saving || !shareLink.trim()}>导入链接</button>
                </form>
              </div>
            )}
            {activeProduct && sampleForm && (
              <form key={sampleForm.id} aria-label={sampleForm.id ? "编辑笔记样本" : "添加笔记样本"} className="mt-4 rounded-xl bg-slate-50 p-4" onSubmit={(event) => void saveSample(event)}>
                {sampleForm.discoveryId && <p className="mb-3 text-sm text-slate-600">Qovia 未返回的指标保持空白。请核对实际数值再保存。</p>}
                <fieldset disabled={saving} className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <Field label="笔记标题"><input className={field} autoFocus required maxLength={120} value={sampleForm.title} onChange={(event) => setSampleForm({ ...sampleForm, title: event.target.value })} /></Field>
                  <Field label="笔记链接（选填）"><input className={field} type="url" maxLength={500} placeholder="https://www.xiaohongshu.com/…" value={sampleForm.url} onChange={(event) => setSampleForm({ ...sampleForm, url: event.target.value })} /></Field>
                  <Field label="作者"><input className={field} maxLength={120} value={sampleForm.author} onChange={(event) => setSampleForm({ ...sampleForm, author: event.target.value })} /></Field>
                  <Field label="发布日期"><input className={field} type="date" value={sampleForm.publishedOn} onChange={(event) => setSampleForm({ ...sampleForm, publishedOn: event.target.value })} /></Field>
                  <Field label="内容类型"><input className={field} maxLength={80} placeholder="例如 对比、测评或使用体验" value={sampleForm.contentType} onChange={(event) => setSampleForm({ ...sampleForm, contentType: event.target.value })} /></Field>
                  <Field label="封面文字"><input className={field} maxLength={240} value={sampleForm.coverText} onChange={(event) => setSampleForm({ ...sampleForm, coverText: event.target.value })} /></Field>
                  <div className="grid min-w-0 grid-cols-2 gap-3 sm:col-span-2 lg:grid-cols-4">
                    {metricFields.map(({ id, label }) => (
                      <Field key={id} label={label}><input className={field} type="number" min={0} max={Number.MAX_SAFE_INTEGER} step={1} required={Boolean(sampleForm.discoveryId)} placeholder={sampleForm.discoveryId ? "请核对" : "0"} value={sampleForm[id]} onChange={(event) => setSampleForm({ ...sampleForm, [id]: event.target.value })} /></Field>
                    ))}
                  </div>
                  <div className="sm:col-span-2"><Field label="笔记原文"><textarea className={field} rows={4} maxLength={6000} value={sampleForm.sourceText} onChange={(event) => setSampleForm({ ...sampleForm, sourceText: event.target.value })} /></Field></div>
                  <div className="sm:col-span-2"><Field label="评论与购买意向"><textarea className={field} rows={2} maxLength={500} placeholder="例如：询问价格、购买渠道或具体款式的评论" value={sampleForm.intentSignal} onChange={(event) => setSampleForm({ ...sampleForm, intentSignal: event.target.value })} /></Field></div>
                  <div className="sm:col-span-2"><Field label="筛选备注"><textarea className={field} rows={2} maxLength={2000} value={sampleForm.notes} onChange={(event) => setSampleForm({ ...sampleForm, notes: event.target.value })} /></Field></div>
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <button className={primary} type="submit">{saving ? "保存中…" : "保存样本"}</button>
                    <button className={secondary} type="button" onClick={() => { setSampleForm(null); setError(""); }}>取消</button>
                  </div>
                </fieldset>
              </form>
            )}
            {activeProduct && (
              <>
                <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
                  <Field label="搜索样本"><input className={field} type="search" placeholder="标题、作者或备注" value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
                  <Field label="筛选状态">
                    <select className={field} value={filter} onChange={(event) => setFilter(event.target.value as SampleFilter)}>
                      <option value="all">全部状态</option>
                      {Object.entries(sampleStatuses).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
                    </select>
                  </Field>
                  <Field label="样本信号">
                    <select className={field} value={signal} onChange={(event) => setSignal(event.target.value as typeof signal)}>
                      <option value="all">全部信号</option><option value="low">低粉高赞</option><option value="recent">近 30 天</option><option value="intent">有购买意向</option>
                    </select>
                  </Field>
                </div>
                {visibleSamples.length === 0 && <p className="mt-4 text-sm text-slate-600">{samples.length ? "没有符合当前筛选条件的样本。" : "当前产品还没有样本。"}</p>}
                <ul className="mt-2 divide-y divide-slate-100">
                  {visibleSamples.map((sample) => (
                    <li key={sample.id} className="space-y-2 py-4 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="break-all font-semibold">{sample.title}</h3>
                        <span className={`rounded-full px-2 py-0.5 text-xs ${statusColor[sample.status]}`}>{sampleStatuses[sample.status]}</span>
                        {sample.followers < 5000 && sample.likes >= 1000 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-950">低粉高赞</span>}
                        {isRecent(sample.publishedOn) && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-950">近 30 天</span>}
                        {sample.intentSignal && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900">有购买意向</span>}
                      </div>
                      <p className="break-words text-slate-600">{[sample.author, sample.contentType, sample.publishedOn, ...metricFields.map(({ id, label }) => `${label} ${sample[id].toLocaleString("zh-CN")}`)].filter(Boolean).join(" · ")}</p>
                      {sample.intentSignal && <p className="whitespace-pre-wrap break-words text-slate-600">评论与购买意向　{sample.intentSignal}</p>}
                      {sample.notes && <p className="whitespace-pre-wrap break-words text-slate-600">{sample.notes}</p>}
                      {sample.rejectionReason && <p className="break-words text-rose-900">剔除原因　{sample.rejectionReason}</p>}
                      <div className="flex flex-wrap gap-2">
                        {sample.url && <a href={sample.url} className={secondary} target="_blank" rel="noreferrer">打开笔记</a>}
                        <button className={secondary} type="button" disabled={saving} onClick={() => { setError(""); setNotice(""); setDiscard(null); setSampleForm(sampleDraft(sample.productId, sample)); }}>编辑样本</button>
                        {sample.status !== "selected" && <button type="button" className={secondary} disabled={saving} onClick={() => void changeSampleStatus(sample.id, "selected")}>标记入选</button>}
                        {sample.status === "selected" && <button type="button" className={primary} disabled={saving} onClick={() => openStage("decode", sample.id)}>去拆解</button>}
                        {sample.status !== "candidate" && <button type="button" className={secondary} disabled={saving} onClick={() => void changeSampleStatus(sample.id, "candidate")}>恢复候选</button>}
                        {sample.status !== "discarded" && <button type="button" className={secondary} disabled={saving} onClick={() => { setError(""); setNotice(""); setSampleForm(null); setDiscard({ id: sample.id, reason: "" }); }}>剔除样本</button>}
                      </div>
                      {discard?.id === sample.id && (
                        <form aria-label="剔除笔记样本" className="rounded-lg bg-rose-50 p-3" onSubmit={(event) => { event.preventDefault(); void changeSampleStatus(sample.id, "discarded", discard.reason); }}>
                          <fieldset disabled={saving} className="space-y-2">
                            <Field label="剔除原因"><input className={field} autoFocus required maxLength={500} value={discard.reason} onChange={(event) => setDiscard({ ...discard, reason: event.target.value })} /></Field>
                            <div className="flex flex-wrap gap-2">
                              <button type="submit" className={primary}>确认剔除</button>
                              <button type="button" className={secondary} onClick={() => { setDiscard(null); setError(""); }}>取消</button>
                            </div>
                          </fieldset>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
        {page !== "samples" && (
          <>
            <section className={card} aria-labelledby="xhs-stage-title">
              <h2 id="xhs-stage-title" className="text-base font-semibold">{phase.label}</h2>
              <p className="mt-1 text-sm text-slate-600">{simulatedSource ? "比较同一产品的模拟 7 日曝光、互动与询单。" : historicalSource ? "核对各轮历史曝光、点击和点击率。" : `${phase.handoff}。`}</p>
              {stageSample ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field label="来源样本">
                    <select className={field} disabled={saving} value={stageSample.id} onChange={(event) => { setStageSampleId(event.target.value); setStageRunId(""); }}>
                      {eligibleSamples.map((sample) => <option key={sample.id} value={sample.id}>{sample.title}</option>)}
                    </select>
                  </Field>
                  {page !== "decode" && activeRun && (
                    <Field label={simulatedSource ? "模拟笔记" : historicalSource ? "回放记录" : "笔记版本"}>
                      <select className={field} disabled={saving} value={activeRun.id} onChange={(event) => setStageRunId(event.target.value)}>
                        {stageRuns.map((run, index) => <option key={run.id} value={run.id}>{run.metricSource ? run.draft.title || `回放记录 ${index + 1}` : `${run.draft.title || `未命名草稿 ${index + 1}`} · ${run.publication.state === "published" ? "已发布" : run.publication.state === "finalized" ? "已定稿" : "草稿"}`}</option>)}
                      </select>
                    </Field>
                  )}
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                  <p>{activeProduct ? `当前产品没有可用于「${phase.label}」的记录。` : "请先创建或选择产品。"}</p>
                  <button type="button" className={secondary} onClick={activeProduct ? () => navigate(xhsStages[phaseIndex - 1]?.id ?? "samples") : openProducts}>
                    {activeProduct ? `打开${xhsStages[phaseIndex - 1]?.label ?? "找爆款"}` : "打开产品档案"}
                  </button>
                </div>
              )}
            </section>
            {historicalRuns.length > 1 && (page === "backfill" || page === "diagnose") && (
              <section className={`${card} overflow-x-auto`} aria-labelledby="xhs-replay-comparison">
                <h2 id="xhs-replay-comparison" className="text-base font-semibold">{simulatedSource ? "模拟笔记 7 日对比" : "首轮观察与再推流留出验证"}</h2>
                <table className="mt-2 w-full border-collapse text-left text-sm text-slate-800">
                  <thead><tr className="border-b border-slate-200"><th scope="col" className="p-2">记录</th><th scope="col" className="p-2">曝光</th><th scope="col" className="p-2">{simulatedSource ? "阅读" : "点击"}</th><th scope="col" className="p-2">点击率</th>{simulatedSource && <><th scope="col" className="p-2">收藏</th><th scope="col" className="p-2">询单</th></>}</tr></thead>
                  <tbody>{historicalRuns.map((run) => run.metrics && (
                    <tr key={run.id} className={run.id === activeRun?.id ? "bg-slate-100" : "border-b border-slate-100"}>
                      <th scope="row" className="p-2 font-medium"><button type="button" className="text-left text-sky-800 underline" aria-pressed={run.id === activeRun?.id} disabled={saving} onClick={() => openStage(page, run.sampleId, run.id)}>{run.draft.title || run.id}</button></th>
                      <td className="p-2 tabular-nums">{run.metrics.exposure.toLocaleString("zh-CN")}</td>
                      <td className="p-2 tabular-nums">{run.metrics.views.toLocaleString("zh-CN")}</td>
                      <td className="p-2 tabular-nums">{historicalClickThrough(run.metrics)}</td>
                      {simulatedSource && <><td className="p-2 tabular-nums">{run.metrics.collections.toLocaleString("zh-CN")}</td><td className="p-2 tabular-nums">{run.metrics.leads.toLocaleString("zh-CN")}</td></>}
                    </tr>
                  ))}</tbody>
                </table>
              </section>
            )}
            {activeProduct && stageSample && activeRun && (
              page === "decode" || page === "rewrite" ? (
                <XhsAnalysisStages key={`${page}-${activeRun.id}`} page={page} sample={stageSample} product={activeProduct} run={activeRun}
                  rules={state.settings.rules[page]} ruleHistory={repeatedXhsRules(runs)} saving={saving} onSave={saveRun}
                  modelEnabled={!demoWorkbench}
                  onNext={() => openStage(page === "decode" ? "rewrite" : "publish", stageSample.id, activeRun.id)}
                  onNewVariant={page === "rewrite" ? () => void newVariant(activeRun) : undefined} />
              ) : page === "publish" || page === "backfill" || page === "diagnose" ? (
                <XhsDeliveryStages key={`${page}-${activeRun.id}`} page={page} sample={stageSample} product={activeProduct} run={activeRun}
                  saving={saving} onSave={saveRun} thresholds={state.settings.thresholds} onSaveThresholds={saveThresholds}
                  modelEnabled={!demoWorkbench} demo={!!demoWorkbench}
                  ruleHistory={xhsRuleResults(runs.filter((run) => !run.metricSource || isDemoXhsMetricSource(run.metricSource)), state.settings.thresholds)}
                  onNavigate={(next) => openStage(next, stageSample.id, activeRun.id)} />
              ) : null
            )}
          </>
        )}
            <nav className="flex flex-wrap justify-between gap-2" aria-label="流程上下游">
              {xhsStages[phaseIndex - 1] && <button type="button" className={secondary} disabled={saving} onClick={() => navigate(xhsStages[phaseIndex - 1]!.id)}>上一步 · {xhsStages[phaseIndex - 1]!.label}</button>}
              <button type="button" className={`${secondary} ml-auto`} disabled={saving} onClick={() => navigate(xhsStages[phaseIndex + 1]?.id ?? "samples")}>
                {xhsStages[phaseIndex + 1] ? `下一步 · ${xhsStages[phaseIndex + 1]!.label}` : "回到找爆款，开始下一轮"}
              </button>
            </nav>
          </div>
          {historicalSource ? <aside aria-label={simulatedSource ? "演示数据来源" : "历史数据来源"} className={card}>
            <h2 className="text-sm font-semibold text-slate-900">来源与口径</h2>
            {simulatedSource ? <>
              <p className="mt-2 break-words text-sm">{historicalSource.title}</p>
              <p className="mt-2 text-sm text-slate-600">模拟第七日运营数据。点击率按阅读量除以曝光量计算。</p>
            </> : <>
              <p className="mt-2 break-words text-sm"><a className="text-sky-800 underline" href={historicalSource.url} target="_blank" rel="noreferrer">{historicalSource.title}</a></p>
              <p className="mt-2 text-sm text-slate-600">CTR 以推荐位点击除以曝光计算。对照记录来自同一活动的历史日志。</p>
            </>}
          </aside> : <XhsStageContext stage={phase.id} product={activeProduct} sample={stageSample} modelEnabled={!demoWorkbench}>
            <XhsStageRules key={phase.id} stage={phase.id} rules={state.settings.rules[phase.id]} notes={notesByStage[phase.id]} saving={saving}
              onSave={(rules) => save({ ...state, settings: { ...state.settings, rules: { ...state.settings.rules, [phase.id]: rules } } }, "已保存阶段规则。")} />
          </XhsStageContext>}
        </div>}
        </div>
      </div>
    </section>
  );
}
