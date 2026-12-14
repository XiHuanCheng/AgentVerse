import { catalog, channels, localizedCopy, recommendations, trafficAlert, warnings } from "./data";
import { makeDraft, variantLabel } from "./draft";
import { imageOutput } from "./imageOutput";
import type { Alert, Asset, AssetKind, Draft, Language, Product, Strategy, Task, Translate } from "./types";

type Job = Pick<Task, "id" | "draft" | "retries" | "created" | "duration"> & { outcome?: "done" | "failed" };
type ListingEdit = Partial<Pick<Strategy, "stage" | "assetIds" | "channel" | "point" | "offer" | "price" | "language">> & { alertId?: string };
export interface Demo {
  jobs: Job[];
  favorites: string[];
  changes: Record<string, ListingEdit>;
  alerts: Record<string, Alert["status"]>;
  draft?: Draft;
}
const languages: Language[] = ["ja", "th", "vi", "en"];
const kinds: AssetKind[] = ["scene", "product", "video", "copy"];

function assetFor(product: Product, d: Draft, id: string, t: Translate): Asset {
  const kind = d.kind === "image" ? d.variant === "white" || d.variant === "detail" ? "product" : "scene" : d.kind;
  const poster = d.kind === "image" ? imageOutput(product, d.variant, d.language) : product.imageUrl;
  const title = product.name + " · " + variantLabel(d, t);
  return { id, title, kind, poster, productId: d.productId, language: d.language, channel: d.channel,
    url: d.kind === "video" ? product.videoUrl : d.kind === "copy" ? "" : poster,
    copy: localizedCopy(product.id, d.language, d.variant), prompt: d.prompt, draft: d };
}

function gallery(products: Product[], t: Translate): Asset[] {
  const assets: Asset[] = [];
  for (let round = 0; round < 4; round++) {
    products.forEach((p, i) => {
      const kind = kinds[(i + round) % kinds.length];
      const d = makeDraft(p, {
        language: languages[i % 4], channel: channels[i % channels.length],
        kind: kind === "video" || kind === "copy" ? kind : "image",
        variant: kind === "product" ? "white" : undefined,
      }, t);
      const asset = assetFor(p, d, kind + "-" + p.id, t);
      delete asset.draft;
      assets.push(asset);
      if (i === 4 && round < 3) {
        const item = products[round];
        const clip = makeDraft(item, { kind: "video", channel: "TikTok", language: languages[round] }, t);
        assets.push({ ...assetFor(item, clip, "clip-" + item.id, t), draft: undefined, kind: "clip",
          title: item.name + " · " + t("直播高光", "Live highlights"), clipStart: [42, 148, 286][round],
          prompt: [t("近景展示高低绒纹与踩踏回弹。", "Close-up on sculpted pile and bounce."),
            t("展示浴缸旁地垫的吸水条纹。", "Show absorbent ribs beside the tub."),
            t("从桌面移到桌腿，展示原木纹理。", "Move from tabletop to fluted base.")][round] });
      }
    });
  }
  return assets;
}

export function seed(now: number, t: Translate): Demo {
  const products = catalog(t);
  const jobs: Job[] = products.map((p, i) => {
    const kind = (["image", "video", "copy", "image", "video"] as const)[i % 5];
    const variant = i === 3 ? "poster" : i === 8 ? "detail" : i === 10 ? "poster" : undefined;
    const draft = makeDraft(p, { kind, variant, channel: channels[i % 6], language: languages[i % 4] }, t);
    return {
      id: "RH-" + (1268 - i), draft, retries: 0,
      created: now - [22000, 26000, 210000, 370000, 440000, 620000, 720000, 820000, 920000, 970000, 1180000, 1380000][i],
      duration: i < 2 ? [78000, 48000][i] : 6000,
      outcome: i === 4 ? "failed" : i === 3 || i > 6 ? "done" : undefined,
    };
  });
  return { jobs, favorites: ["scene-rug", "scene-oak"], changes: {}, alerts: {} };
}

export function storageKey(scopeKey: string) {
  return "agentverse:marketing:v1:" + scopeKey;
}
export function loadDemo(key: string, t: Translate): Demo {
  try {
    const value = localStorage.getItem(key);
    if (value) {
      const state: Demo = JSON.parse(value);
      const ids = new Set(catalog(t).map(p => p.id));
      const validDraft = (d: Draft) => ids.has(d.productId) && ["video","image","copy"].includes(d.kind)
        && languages.includes(d.language) && Array.isArray(d.shots) && typeof d.prompt === "string";
      if (state.changes && state.alerts && Array.isArray(state.favorites) && Array.isArray(state.jobs)
        && state.jobs.every(j => validDraft(j.draft)) && (!state.draft || validDraft(state.draft))) return state;
    }
  } catch { /* unavailable or corrupt storage: keep the demo usable */ }
  return seed(Date.now(), t);
}

// A timestamp is the source of truth for active jobs, including after a reload.
export function progress(job: Job, now: number): Pick<Task, "progress" | "status"> {
  const elapsed = Math.max(0, now - job.created);
  const status = job.outcome ?? (elapsed >= job.duration ? "review" : elapsed < 900 ? "queued" : "running");
  return { status, progress: status === "failed" || status === "queued" ? 0 : Math.min(100, Math.floor(100 * elapsed / job.duration)) };
}

export function present(state: Demo, t: Translate) {
  const products = catalog(t);
  const tasks = state.jobs.map(job => {
    const product = products.find(p => p.id === job.draft.productId)!;
    const result = assetFor(product, job.draft, "asset-" + job.id, t);
    return { ...job, title: result.title, result };
  });
  const assets = [...tasks.filter(j => j.outcome === "done").map(j => j.result), ...gallery(products, t)];
  const strategies = recommendations(products, t).map(s => ({ ...s, ...state.changes[s.id] }));
  const alerts = warnings(t);
  // The hero product has its own deterministic seven-day simulation after publication.
  if (state.alerts["ctr-rug"]) alerts.unshift(trafficAlert("rug", t));
  return { products, assets, strategies, tasks, alerts: alerts.map(a => ({ ...a, status: state.alerts[a.id] ?? a.status })) };
}

export function enqueue(state: Demo, draft: Draft, id: string, now: number): Demo {
  const old = state.jobs.find(j => j.id === id);
  if (old) {
    const status = progress(old, now).status;
    if (old.retries >= 3 || !["review", "failed"].includes(status) || old.draft.productId !== draft.productId) return state;
  }
  const job = { id, draft: { ...draft, redoId: undefined }, created: now, retries: old ? old.retries + 1 : 0,
    duration: { video: 9000, image: 5500, copy: 3000 }[draft.kind] };
  return { ...state, jobs: [job, ...state.jobs.filter(j => j !== old)], draft: job.draft };
}

function change(state: Demo, id: string, patch: ListingEdit): Demo {
  return { ...state, changes: { ...state.changes, [id]: { ...state.changes[id], ...patch } } };
}
export function accept(state: Demo, s: Strategy): Demo {
  const { point, channel, price, offer, language } = s;
  return change(state, s.id, { point, channel, price, offer, language, stage: "making" });
}
export function reject(state: Demo, id: string): Demo {
  return change(state, id, { stage: "rejected" });
}
export function approve(state: Demo, id: string, now: number): Demo {
  const job = state.jobs.find(j => j.id === id);
  if (!job || progress(job, now).status !== "review") return state;
  const draft = state.draft?.redoId === id ? job.draft : state.draft;
  const next: Demo = { ...state, draft, jobs: state.jobs.map(j => j === job ? { ...j, outcome: "done" } : j) };
  const link = job.draft.strategyId;
  if (!link || !state.changes[link]) return next;
  const listing = state.changes[link];
  const fixing = listing.stage === "fix" && listing.alertId === job.draft.alertId
    && job.draft.alertId && state.alerts[job.draft.alertId] === "fixing";
  if (listing.alertId === "compliance" && job.draft.kind !== "copy") return next;
  if (!fixing && listing.stage !== "making" && listing.stage !== "ready") return next;
  return change(next, link, { stage: "ready", assetIds: ["asset-" + id, ...(listing.assetIds ?? [])] });
}
export function publish(state: Demo, id: string): Demo {
  const listing = state.changes[id];
  if (listing?.stage !== "ready" || !listing.assetIds?.length) return state;
  const alerts = { ...state.alerts };
  if (id === "rug" && !alerts["ctr-rug"]) alerts["ctr-rug"] = "open";
  if (listing.alertId) alerts[listing.alertId] = "resolved";
  return change({ ...state, alerts }, id, { stage: "listed", alertId: undefined });
}
export function followUp(state: Demo, s: Strategy, a: Alert, resolve: boolean): Demo {
  if (a.strategyId !== s.id || (a.type === "compliance" && resolve)) return state;
  const next = change(state, s.id, { stage: resolve ? s.stage === "fix" ? "listed" : s.stage : "fix", alertId: resolve ? undefined : a.id, assetIds: s.assetIds });
  return { ...next, alerts: { ...state.alerts, [a.id]: resolve ? "resolved" : "fixing" } };
}
