import { catalog, localizedCopy, productChannels, recommendations, trafficAlert, warnings } from "./data";
import { currentBoard, generateBoard, makeDraft, readyForVideo, variantLabel } from "./draft";
import { candidates, planFor, type Tier } from "./selection";
import { imageOutput } from "./imageOutput";
import { amazonCatalog } from "./amazonCatalog";
import type { AmazonBatch, AmazonView } from "./amazonTypes";
import type { Alert, Asset, Draft, Language, Product, Strategy, Task, Translate, Vote } from "./types";

type Job = Pick<Task, "id" | "draft" | "retries" | "created" | "duration"> & {
  outcome?: "done" | "failed";
  regeneratedFrom?: string;
};
type ListingEdit = Partial<Pick<Strategy, "stage" | "assetIds" | "channel" | "point" | "offer" | "price" | "language">> & { alertId?: string };
export interface Demo {
  amazonBatch?: AmazonBatch;
  amazonView?: AmazonView;
  amazonPlans?: Strategy[];
  jobs: Job[];
  favorites: string[];
  changes: Record<string, ListingEdit>;
  alerts: Record<string, Alert["status"]>;
  draft?: Draft;
  picks?: Record<string, Tier>;
  feedback?: Record<string, Vote>;
}
const languages: Language[] = ["ja", "th", "vi", "en"];
// Each sample has a home style and a video format.
type Template = [style: string, video: "lifestyle" | "feature" | "animate" | "showcase"];
const templates: Record<string, Template> = {
  rug: ["warm", "lifestyle"], bath: ["minimal", "feature"],
  oak: ["natural", "showcase"], entry: ["natural", "animate"],
  sofa: ["warm", "animate"], pillow: ["warm", "feature"],
  night: ["natural", "lifestyle"], runner: ["minimal", "feature"],
  chair: ["minimal", "animate"], jute: ["natural", "showcase"],
  vase: ["minimal", "lifestyle"], throw: ["warm", "showcase"],
};

// These six already-approved seed jobs are existing catalog items, not extra copies.
const seedOutputs = new Map([
  ["RH-1265", "poster-entry-en"], ["RH-1261", "copy-runner"], ["RH-1260", "detail-chair"],
  ["RH-1259", "video-jute"], ["RH-1258", "poster-vase-vi"], ["RH-1257", "video-throw"],
]);
// Earlier demos used the same job IDs for different photos and three-shot videos.
// Only collapse an output into the catalog if the actual media and captions still match.
function seedAliases(jobs: Job[], samples: Asset[]) {
  const aliases = new Map<string, string>();
  for (const { id, outcome, retries, draft } of jobs) {
    const target = seedOutputs.get(id);
    if (!target || outcome !== "done" || retries !== 0) continue;
    const sample = samples.find(item => item.id === target)?.draft;
    if (!sample || sample.productId !== draft.productId || sample.kind !== draft.kind
      || sample.variant !== draft.variant || sample.language !== draft.language
      || sample.channel !== draft.channel || sample.copyText !== draft.copyText
      || sample.shots.length !== draft.shots.length || sample.shots.some((shot, index) =>
        shot.seconds !== draft.shots[index].seconds || shot.caption !== draft.shots[index].caption)) continue;
    aliases.set("asset-" + id, target);
  }
  return aliases;
}

function assetFor(product: Product, d: Draft, id: string, t: Translate): Asset {
  const kind = d.kind === "image" ? d.variant === "white" || d.variant === "detail" ? "product" : "scene" : d.kind;
  const poster = d.kind === "image" ? imageOutput(product, d.variant, d.language) : product.imageUrl;
  const title = [product.name, d.spec, variantLabel(d, t)].filter(Boolean).join(" · ");
  return { id, title, kind, poster, productId: d.productId, language: d.language, channel: d.channel,
    url: d.kind === "video" ? product.videoUrl : d.kind === "copy" ? "" : poster,
    copy: d.copyText?.trim() || localizedCopy(product.id, d.language, d.variant), prompt: d.prompt, draft: d };
}

// Only pre-existing sample outputs have already been reviewed.
function sampleDraft(product: Product, input: Partial<Draft>, t: Translate) {
  const draft = makeDraft(product, input, t);
  if (draft.kind !== "video") return draft;
  const board = generateBoard(product, draft, t);
  return { ...board, shots: board.shots.map(shot => ({ ...shot, reviewed: true })) };
}

function gallery(products: Product[], t: Translate): Asset[] {
  const assets: Asset[] = [];
  products.forEach((p, i) => {
    const [style, video] = templates[p.id];
    const channel = productChannels[p.id];
    const language = languages[i % languages.length];
    const add = (id: string, input: Partial<Draft>) => {
      const draft = sampleDraft(p, { style, channel, language, ...input }, t);
      assets.push(assetFor(p, draft, id, t));
    };
    add("video-" + p.id, { kind: "video", variant: video, referenceFormat: video, referenceId: "scene-" + p.id });
    add("copy-" + p.id, { kind: "copy", variant: ["points", "description", "title"][i % 3] });
    // Alternate photos with translations so the same poster never fills an entire row.
    const photos = [["scene", "scene"], ["detail", "detail"], ["product", "white"]];
    languages.forEach((locale, index) => {
      const photo = photos[(index + i) % languages.length];
      if (photo) add(photo[0] + "-" + p.id, { variant: photo[1] });
      add("poster-" + p.id + "-" + locale, { variant: "poster", language: locale });
    });
    if (i < 3) {
      const clip = makeDraft(p, { kind: "video", style, channel: ["小红书", "TikTok", "Shopee"][i], language }, t);
      assets.push({ ...assetFor(p, clip, "clip-" + p.id, t), draft: undefined, kind: "clip",
        title: p.name + " · " + t("直播高光", "Live highlights"), clipStart: [42, 148, 286][i],
        prompt: [t("近景展示高低绒纹与踩踏回弹。", "Close-up on sculpted pile and bounce."),
          t("展示浴缸旁地垫的吸水条纹。", "Show absorbent ribs beside the tub."),
          t("从桌面移到桌腿，展示原木纹理。", "Move from tabletop to fluted base.")][i] });
    }
  });
  return assets;
}

export function seed(now: number, t: Translate): Demo {
  const products = catalog(t);
  const samples = new Map(gallery(products, t).map(asset => [asset.id, asset.draft]));
  const jobs: Job[] = products.map((p, i) => {
    const id = "RH-" + (1268 - i);
    const kind = (["image", "video", "copy", "image", "video"] as const)[i % 5];
    const approved = samples.get(seedOutputs.get(id) ?? "");
    const draft = approved ?? sampleDraft(p, { kind, style: templates[p.id][0], channel: productChannels[p.id], language: languages[i % languages.length] }, t);
    return {
      id, draft, retries: 0,
      created: now - [22000, 26000, 210000, 370000, 440000, 620000, 720000, 820000, 920000, 970000, 1180000, 1380000][i],
      duration: i < 2 ? [78000, 48000][i] : 6000,
      outcome: i === 4 ? "failed" : approved ? "done" : undefined,
    };
  });
  return { jobs, favorites: ["scene-rug", "scene-oak", "video-bath"], changes: {}, alerts: {} };
}

export function storageKey(scopeKey: string) {
  return "agentverse:marketing:v1:" + scopeKey;
}
export function loadDemo(key: string, t: Translate): Demo {
  try {
    const value = localStorage.getItem(key);
    if (value) {
      const state: Demo = JSON.parse(value);
      const base = catalog(t);
      const products = amazonCatalog(base, t);
      const ids = new Set(products.map(p => p.id));
      const validDraft = (d: Draft) => ids.has(d.productId) && ["video","image","copy"].includes(d.kind)
        && languages.includes(d.language) && Array.isArray(d.shots) && typeof d.prompt === "string";
      if (state.changes && state.alerts && Array.isArray(state.favorites) && Array.isArray(state.jobs)
        && state.jobs.every(j => validDraft(j.draft)) && (!state.draft || validDraft(state.draft))) {
        // Update only untouched demo jobs. Authored drafts and retries keep their original platform.
        for (const job of state.jobs) {
          const productId = job.draft.productId;
          if (job.retries === 0 && /^RH-12(5[7-9]|6[0-8])$/.test(job.id)
            && job.draft.channel !== productChannels[productId]) {
            const product = products.find(p => p.id === productId)!;
            job.draft = makeDraft(product, { ...job.draft, channel: productChannels[productId], prompt: undefined }, t);
          }
        }
        // Retain favorites, sources, votes and listing links saved by the original gallery.
        const aliases = seedAliases(state.jobs, gallery(base, t));
        const canonicalId = (id: string) => aliases.get(id) ?? id;
        state.favorites = [...new Set(state.favorites.map(canonicalId))];
        for (const listing of Object.values(state.changes)) {
          if (listing.assetIds) listing.assetIds = listing.assetIds.map(canonicalId);
        }
        for (const draft of [state.draft, ...state.jobs.map(j => j.draft)]) {
          const replacement = draft?.referenceId && aliases.get(draft.referenceId);
          if (!draft || !replacement) continue;
          // Only the identifier moved. Keep the user's shot edits and approval state.
          const current = currentBoard(draft);
          draft.referenceId = replacement;
          if (current) {
            const product = products.find(p => p.id === draft.productId)!;
            draft.boardKey = generateBoard(product, draft, t).boardKey;
          }
        }
        const votes = state.feedback;
        if (votes) {
          for (const [from, to] of aliases) {
            if (votes[from + "@0"]) {
              votes[to + "@0"] ??= votes[from + "@0"];
              delete votes[from + "@0"];
            }
          }
        }
        return state;
      }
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

// Only these approved assets have their own edits. Other videos and clips can share a product.
const finishedVideos = new Map([
  ["asset-d65b5081-e1ae-43a4-b1be-110e4828be7c", "rug"],
  ["asset-RH-1259", "jute"],
  ["asset-RH-1257", "throw"],
]);

export function present(state: Demo, t: Translate) {
  const base = catalog(t);
  const samples = gallery(base, t);
  // Keep the seed library intact. Only adopted Amazon styles and authored
  // drafts need to appear outside the Amazon selection workspace.
  const used = new Set([state.draft?.productId, ...(state.amazonPlans ?? []).map(p => p.productId),
    ...state.jobs.map(j => j.draft.productId)]);
  const products = base.concat(amazonCatalog([], t).filter(p => used.has(p.id)));
  const aliases = seedAliases(state.jobs, samples);
  const tasks = state.jobs.map(job => {
    const product = products.find(p => p.id === job.draft.productId)!;
    const id = "asset-" + job.id;
    const result = assetFor(product, job.draft, aliases.get(id) ?? id, t);
    if (job.outcome === "done" && result.kind === "video" && finishedVideos.get(result.id) === product.id) {
      const path = "/marketing/stories/" + product.id;
      result.url = path + ".mp4";
      result.poster = path + ".webp";
      result.renderedSeconds = 20;
    }
    result.feedbackId = result.id + "@" + job.retries;
    return { ...job, title: result.title, result };
  });
  const assets = tasks.filter(job => job.outcome === "done" && !aliases.has("asset-" + job.id)).map(job => job.result);
  assets.push(...samples);
  const picks = state.picks ?? {};
  const pool = new Map(candidates(products, t).map(item => [item.id, item]));
  const selected = Object.entries(picks).flatMap(([id, tier]) => {
    const item = pool.get(id);
    return item && ["A", "B", "C"].includes(tier) ? [planFor(item, tier, t)] : [];
  });
  const amazonPlans = (state.amazonPlans ?? []).filter(s => products.some(p => p.id === s.productId));
  const strategies = [...amazonPlans, ...selected, ...recommendations(products, t)].map(s => ({ ...s, ...state.changes[s.id] }));
  const alerts = warnings(t);
  // The hero product has its own deterministic seven-day simulation after publication.
  if (state.alerts["ctr-rug"]) alerts.unshift(trafficAlert("rug", t));
  const shared = new Set(seedOutputs.values());
  for (const sample of samples) if (shared.has(sample.id)) sample.feedbackId = sample.id + "@0";
  return { products, assets, strategies, tasks, alerts: alerts.map(a => ({ ...a, status: state.alerts[a.id] ?? a.status })) };
}

export function addPicks(state: Demo, picks: Record<string, Tier>): Demo {
  return { ...state, picks: { ...picks, ...state.picks } };
}

export function rate(state: Demo, id: string, vote: Vote): Demo {
  const feedback = { ...state.feedback };
  if (feedback[id] === vote) delete feedback[id];
  else feedback[id] = vote;
  return { ...state, feedback };
}

type Regeneration = { mode: "edit" | "submit"; draft: Draft } | { mode: "active"; id: string };

export function regeneration(state: Demo, id: string, edit: boolean, now: number): Regeneration | undefined {
  const source = state.jobs.find(job => job.id === id);
  if (!source) return;
  const status = progress(source, now).status;
  if (status !== "done" && (status !== "review" || source.retries >= 3)) return;
  const input = source.draft;
  const needsEdit = edit || (input.kind === "video" && !readyForVideo(input));
  if (!needsEdit && status === "done") {
    const active = state.jobs.find(job => job.regeneratedFrom === id
      && ["queued", "running"].includes(progress(job, now).status));
    if (active) return { mode: "active", id: active.id };
  }
  // Keep the original inputs, not the votes or the completed task's identity.
  const draft: Draft = {
    ...input, redoId: status === "review" ? id : undefined, boardId: undefined,
    messages: input.messages?.map(({ request, reply }) => ({ request, reply })),
    shots: input.shots.map(shot => needsEdit ? { ...shot, reviewed: false } : { ...shot }),
  };
  return { mode: needsEdit ? "edit" : "submit", draft };
}

export function enqueue(state: Demo, draft: Draft, id: string, now: number, regeneratedFrom?: string): Demo {
  if (draft.kind === "video" && !readyForVideo(draft)) return state;
  const old = state.jobs.find(j => j.id === id);
  if (draft.redoId && (!old || draft.redoId !== id)) return state;
  if (regeneratedFrom) {
    const plan = regeneration(state, regeneratedFrom, false, now);
    if (old || plan?.mode !== "submit" || plan.draft.redoId) return state;
    draft = plan.draft;
  }
  if (old) {
    const status = progress(old, now).status;
    if (old.retries >= 3 || !["review", "failed"].includes(status)
      || old.draft.productId !== draft.productId || old.draft.kind !== draft.kind) return state;
  }
  const job = { id, draft: { ...draft, redoId: undefined }, created: now, retries: old ? old.retries + 1 : 0, regeneratedFrom,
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
  const stage = listing.stage === "making" && job.draft.kind === "copy" ? "making" : "ready";
  return change(next, link, { stage, assetIds: ["asset-" + id, ...(listing.assetIds ?? [])] });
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
