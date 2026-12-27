/** @vitest-environment happy-dom */
import { statSync } from "node:fs";
import { URL } from "node:url";
import { afterEach, expect, it, vi } from "vitest";
import { catalog, localizedCopy } from "./data";
import { amazonCatalog } from "./amazonCatalog";
import { generateBoard, makeDraft, readyForVideo } from "./draft";
import {
  accept, approve, enqueue, followUp, loadDemo, present, progress, publish,
  rate, regeneration, reject, seed, storageKey, type Demo,
} from "./service";
import type { Draft, Translate } from "./types";

const zh: Translate = text => text;
const en: Translate = (_, text) => text;
const now = Date.UTC(2026, 11, 14, 3);
const products = catalog(zh);

function strategy(state: Demo, id: string) {
  return present(state, zh).strategies.find(item => item.id === id)!;
}
function alertFor(state: Demo, id: string) {
  return present(state, zh).alerts.find(item => item.id === id)!;
}
function reviewShots(board: Draft): Draft {
  return { ...board, shots: board.shots.map(shot => ({ ...shot, reviewed: true })) };
}
function draft(productId: string, options: Partial<Draft> = {}) {
  const product = products.find(p => p.id === productId)!;
  const input = makeDraft(product, options, zh);
  return input.kind === "video" ? reviewShots(generateBoard(product, input, zh)) : input;
}
function produce(state: Demo, strategyId: string, jobId: string, options: Partial<Draft> = {}) {
  const item = strategy(state, strategyId);
  const input = draft(item.productId, { strategyId, language: item.language, channel: item.channel, ...options });
  const queued = enqueue(state, input, jobId, now);
  return approve(queued, jobId, now + queued.jobs[0].duration);
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("restores adopted Amazon styles and their assets without expanding the seed gallery", () => {
  const state = seed(now, zh);
  const product = amazonCatalog([], zh)[0];
  const plan = { ...present(state, zh).strategies[0], id: "amazon-plan", productId: product.id, channel: "Amazon" };
  const draft = makeDraft(product, { channel: "Amazon", strategyId: plan.id, kind: "image", variant: "detail" }, zh);
  const next = enqueue({ ...state, amazonPlans: [plan] }, draft, "amazon-job", now);
  localStorage.setItem("extended", JSON.stringify(next));
  const restored = present(loadDemo("extended", zh), zh);
  expect(restored.products).toHaveLength(products.length + 1);
  expect(restored.assets).toHaveLength(111);
  expect(restored.strategies[0].productId).toBe(product.id);
  expect(restored.tasks[0].result.url).toBe(product.imageUrl);
  const expanded = amazonCatalog(restored.products, zh);
  expect(expanded).toHaveLength(amazonCatalog(products, zh).length);
  for (const p of amazonCatalog([], zh)) {
    for (const url of [p.imageUrl, p.productUrl]) {
      expect(statSync(new URL("../../../public" + url, import.meta.url)).size).toBeGreaterThan(1000);
    }
  }
});

it("seeds Ruihe products, assets, tasks, listing strategies and alerts with valid references", () => {
  const state = seed(now, zh);
  const { products, assets, tasks, strategies, alerts } = present(state, zh);
  expect(products).toHaveLength(12);
  expect(new Set(products.map(p => p.category))).toEqual(new Set(["furniture", "home", "rug", "mat"]));
  expect(tasks).toHaveLength(12);
  expect(assets).toHaveLength(111);
  const assetIds = new Set(assets.map(a => a.id));
  expect(assetIds.size).toBe(assets.length);
  expect(assets.filter(a => a.kind === "clip").map(a => a.clipStart)).toEqual([42, 148, 286]);
  expect(strategies).toHaveLength(11);
  expect(strategies.filter(s => s.stage === "pending")).toHaveLength(6);
  expect(alerts).toHaveLength(5);
  expect(alerts.every(a => strategies.some(s => s.id === a.strategyId))).toBe(true);
  expect([...state.favorites, ...strategies.flatMap(s => s.assetIds)].every(id => assetIds.has(id))).toBe(true);
  for (const task of tasks) expect(assetIds.has(task.result.id)).toBe(task.outcome === "done");
});

it("contains every product photo, detail, localized poster, video and copy with valid local downloads", () => {
  const { assets } = present(seed(now, zh), zh);
  const urls = new Set<string>();
  for (const product of products) {
    const items = assets.filter(a => a.productId === product.id);
    const media = items.filter(a => a.kind === "product" || a.kind === "scene");
    const expected = [
      product.productUrl, product.imageUrl, `/marketing/${product.id}-detail.webp`,
      ...["ja", "th", "vi", "en"].map(lang => `/marketing/${product.id}-poster-${lang}.webp`),
    ];
    expect(media.map(asset => asset.url).sort()).toEqual(expected.sort());
    expect(media.every(asset => asset.poster === asset.url)).toBe(true);
    for (const poster of media.filter(asset => asset.url.includes("-poster-"))) {
      expect(poster.url).toContain(`-poster-${poster.language}.webp`);
    }
    expect(items.filter(a => a.kind === "video").map(a => a.url)).toEqual([product.videoUrl]);
    const copy = items.filter(a => a.kind === "copy");
    expect(copy).toHaveLength(1);
    expect(copy[0].url).toBe("");
    expect(copy[0].copy.trim()).not.toBe("");
  }
  for (const asset of assets) {
    if (asset.kind !== "copy") urls.add(asset.url);
    if (asset.poster) urls.add(asset.poster);
  }
  for (const url of urls) {
    expect(url).toMatch(/^\/marketing\/[\w-]+\.(webp|mp4)$/);
    const file = statSync(new URL("../../../public" + url, import.meta.url));
    expect(file.isFile() && file.size > 0, url).toBe(true);
  }
});

it("uses the same six platform identifiers in the Chinese and English libraries", () => {
  const platforms = ["小红书", "TikTok", "Amazon", "Shopify", "Temu", "Shopee"];
  const state = seed(now, zh);
  const { assets } = present(state, zh);
  expect(assets.filter(a => a.kind === "clip").map(a => a.channel).sort()).toEqual(["小红书", "TikTok", "Shopee"].sort());
  const localized = new Map(present(state, en).assets.map(a => [a.id, a.channel]));
  for (const asset of assets) {
    expect(platforms).toContain(asset.channel);
    expect(localized.get(asset.id)).toBe(asset.channel);
    if (asset.draft) expect(asset.draft.channel).toBe(asset.channel);
  }
  for (const channel of platforms) {
    const matches = assets.filter(a => a.channel === channel);
    expect(matches.filter(a => a.kind === "video"), channel).toHaveLength(2);
    expect(matches.filter(a => a.kind === "product" || a.kind === "scene"), channel).toHaveLength(14);
    expect(matches.filter(a => a.kind === "copy"), channel).toHaveLength(2);
  }
});

it("updates legacy demo platforms without rewriting custom jobs, retries or an active draft", () => {
  const key = storageKey("legacy-platforms");
  const authored = draft("rug", { channel: "Instagram", prompt: "用户自定义文案" });
  const state = enqueue(seed(now, zh), authored, "custom", now);
  const untouched = state.jobs.find(job => job.id === "RH-1268")!;
  untouched.draft = draft("rug", { channel: "Instagram" });
  const retried = state.jobs.find(job => job.id === "RH-1264")!;
  retried.retries = 1;
  retried.draft = draft("sofa", { kind: "video", channel: "SHEIN", prompt: "保留重试提示词" });
  localStorage.setItem(key, JSON.stringify(state));
  const loaded = loadDemo(key, zh);
  expect(loaded.jobs.find(job => job.id === untouched.id)?.draft.channel).toBe("Amazon");
  expect(loaded.jobs.find(job => job.id === retried.id)?.draft).toEqual(retried.draft);
  expect(loaded.jobs.find(job => job.id === "custom")?.draft).toEqual(authored);
  expect(loaded.draft).toEqual(authored);
});

it("adds each newly approved output once even when it reuses a sample file", () => {
  let state = seed(now, zh);
  for (const [kind, variant] of [["image", "poster"], ["video", "feature"], ["copy", "points"]] as const) {
    const before = present(state, zh).assets;
    const id = "fresh-" + kind;
    const input = draft("rug", { kind, variant, language: "vi", channel: "Shopify", referenceId: "scene-rug" });
    state = enqueue(state, input, id, now);
    expect(present(state, zh).assets).toHaveLength(before.length);
    state = approve(state, id, now + state.jobs[0].duration);
    const after = present(state, zh).assets;
    expect(after).toHaveLength(before.length + 1);
    expect(after.filter(a => a.id === "asset-" + id)).toEqual([
      expect.objectContaining({ productId: "rug", channel: "Shopify", draft: expect.objectContaining({ kind, variant, language: "vi" }) }),
    ]);
    expect(after.find(a => a.id === "scene-rug")?.channel).toBe("Amazon");
    expect(approve(state, id, now + 10000)).toBe(state);
  }
});

it("preserves old favorites, listing links and saved video references when seed outputs move into the catalog", () => {
  const key = storageKey("legacy");
  const oldId = "asset-RH-1265";
  const newId = "poster-entry-en";
  const original = seed(now, zh);
  const state = enqueue(original, draft("entry", { kind: "video", referenceId: oldId }), "user-job", now);
  state.feedback = { [oldId + "@0"]: "up" };
  state.favorites = [oldId, newId, "product-entry", "scene-entry"];
  state.changes.entry = { assetIds: [oldId, "scene-entry"] };
  localStorage.setItem(key, JSON.stringify(state));
  const migrated = loadDemo(key, en);
  expect(migrated.favorites).toEqual([newId, "product-entry", "scene-entry"]);
  expect(migrated.changes.entry.assetIds).toEqual([newId, "scene-entry"]);
  expect(migrated.draft?.referenceId).toBe(newId);
  expect(readyForVideo(migrated.draft!)).toBe(true);
  expect(migrated.draft?.shots).toEqual(state.draft?.shots);
  expect(migrated.jobs[0].draft.referenceId).toBe(newId);
  const { assets, tasks } = present(migrated, en);
  const entry = tasks.find(task => task.id === "RH-1265")!.result;
  expect(entry.id).toBe(newId);
  expect(assets.find(a => a.id === newId)).toMatchObject({
    productId: "entry", url: entry.url, language: "en", feedbackId: entry.feedbackId,
  });
  expect(migrated.feedback).toEqual({ [entry.feedbackId!]: "up" });
});

it("uses the same timing and shot order in the reference preview and the generated board", () => {
  const { assets, tasks } = present(seed(now, zh), zh);
  for (const video of assets.filter(a => a.kind === "video")) {
    const reference = video.draft!;
    const generated = draft("rug", { kind: "video", videoReferenceId: video.id, referenceFormat: reference.variant });
    const pacing = (d: Draft) => d.shots.map(s => [s.title, s.seconds]);
    expect(pacing(reference)).toEqual(pacing(generated));
    expect(readyForVideo(reference)).toBe(true);
  }
  for (const task of tasks.filter(job => job.outcome === "done")) {
    expect(assets.find(a => a.id === task.result.id)).toEqual(task.result);
  }
});

it("keeps legacy photos, copy and three-shot videos independent when their catalog replacements differ", () => {
  const key = storageKey("historical-edits");
  const state = seed(now, zh);
  const photo = state.jobs.find(job => job.id === "RH-1265")!;
  photo.draft = draft("entry", { variant: "scene", language: "en" });
  const copy = state.jobs.find(job => job.id === "RH-1261")!;
  copy.draft = { ...copy.draft, copyText: "Saved custom wording" };
  const video = state.jobs.find(job => job.id === "RH-1259")!;
  video.draft.shots = video.draft.shots.slice(0, 3).map(s => ({ ...s, seconds: 5 }));
  const oldId = "asset-" + photo.id;
  state.favorites = [oldId];
  state.changes.entry = { assetIds: [oldId] };
  state.draft = draft("entry", { kind: "video", referenceId: oldId });
  localStorage.setItem(key, JSON.stringify(rate(state, oldId + "@0", "down")));
  const saved = loadDemo(key, en);
  expect(saved.favorites).toEqual([oldId]);
  expect(saved.changes.entry.assetIds).toEqual([oldId]);
  expect(saved.draft?.referenceId).toBe(oldId);
  const { assets, tasks } = present(saved, en);
  for (const job of [photo, copy, video]) {
    const result = tasks.find(item => item.id === job.id)!.result;
    expect(result.id).toBe("asset-" + job.id);
    expect(assets.filter(a => a.id === result.id)).toEqual([result]);
  }
  const poster = assets.find(a => a.id === "poster-entry-en")!;
  expect(assets.find(a => a.id === oldId)?.url).not.toBe(poster.url);
  expect(saved.feedback?.[oldId + "@0"]).toBe("down");
  expect(saved.feedback?.[poster.feedbackId!]).toBeUndefined();
});

it("separates votes across retries and shares only an approved version with the asset library", () => {
  let state = enqueue(seed(now, zh), draft("rug"), "new", now);
  const original = present(state, zh).tasks[0].result;
  state = rate(state, original.feedbackId!, "down");
  state = enqueue(state, draft("rug", { variant: "white" }), "new", now + 6000);
  const retry = present(state, zh).tasks[0].result;
  expect(retry.feedbackId).not.toBe(original.feedbackId);
  expect(state.feedback?.[retry.feedbackId!]).toBeUndefined();
  state = approve(rate(state, retry.feedbackId!, "up"), "new", now + 12000);
  const approved = present(state, zh).assets.find(a => a.id === retry.id)!;
  expect(state.feedback?.[approved.feedbackId!]).toBe("up");
  expect(state.feedback?.[original.feedbackId!]).toBe("down");
});

it("keeps copy in the campaign language when switching UI locale", () => {
  for (const product of products) {
    const copy = (["ja", "th", "vi", "en"] as const).map(language => localizedCopy(product.id, language));
    expect(new Set(copy).size).toBe(4);
    expect(copy.every(text => text.length && !text.includes("undefined"))).toBe(true);
  }
  let state = seed(now, zh);
  for (const language of ["ja", "th", "vi", "en"] as const) {
    const input = draft("rug", { language, kind: "copy" });
    state = approve(enqueue(state, input, language, now), language, now + 3000);
  }
  const cn = present(state, zh).assets;
  const english = present(state, en).assets;
  for (const language of ["ja", "th", "vi", "en"] as const) {
    const id = "asset-" + language;
    const asset = cn.find(a => a.id === id)!;
    expect(asset).toMatchObject({ kind: "copy", language, url: "", copy: localizedCopy("rug", language) });
    expect(english.find(a => a.id === id)).toMatchObject({ copy: asset.copy, title: expect.stringContaining("Cloud pile rug") });
  }
});

it.each(["copy", "image", "video"] as const)("keeps authored copy in the %s task and approved asset across reloads", kind => {
  const key = storageKey("authored-copy");
  const copyText = "やさしい足ざわり。\n光と影で表情が変わるラグ。";
  const input = draft("rug", { kind, language: "ja", copyText, sellingPoint: "光影下的绒纹层次" });
  const state = enqueue(seed(now, zh), input, "authored", now);
  localStorage.setItem(key, JSON.stringify(state));
  const restored = loadDemo(key, en);
  expect(present(restored, en).tasks[0].result.copy).toBe(copyText);
  const approved = approve(restored, "authored", now + restored.jobs[0].duration);
  expect(present(approved, zh).assets.find(a => a.id === "asset-authored")).toMatchObject({
    copy: copyText, draft: expect.objectContaining({ copyText, sellingPoint: input.sellingPoint }),
  });
});

it.each([5, 6] as const)("requires fresh approval of all %i shots, including after restoring a partial review", count => {
  const product = products.find(p => p.id === "rug")!;
  const input = makeDraft(product, {
    kind: "video", shotCount: count === 5 ? 5 : undefined, referenceId: "scene-rug",
    videoReferenceId: "video-bath", referenceFormat: "feature",
  }, zh);
  const state = seed(now, zh);
  expect(input.shots).toEqual([]);
  expect(enqueue(state, input, "video", now)).toBe(state);
  const board = generateBoard(product, input, zh);
  expect(board.boardKey).toBeTruthy();
  expect(board.shots).toHaveLength(count);
  expect(board.shots.reduce((total, shot) => total + shot.seconds, 0)).toBe(15);
  expect(board.shots.every(shot => !shot.reviewed)).toBe(true);
  const partial = reviewShots(board);
  partial.shots[2] = { ...partial.shots[2], title: "自定义镜头", reviewed: false };
  const key = storageKey("partial-review");
  localStorage.setItem(key, JSON.stringify({ ...state, draft: partial }));
  const restored = loadDemo(key, en);
  expect(restored.draft).toEqual(partial);
  expect(readyForVideo(restored.draft!)).toBe(false);
  expect(enqueue(restored, restored.draft!, "video", now)).toBe(restored);
  const reviewed = reviewShots(restored.draft!);
  expect(readyForVideo(reviewed)).toBe(true);
  expect(enqueue(restored, reviewed, "video", now).jobs[0].id).toBe("video");
  expect(generateBoard(product, reviewed, zh).shots.every(shot => !shot.reviewed)).toBe(true);
});

it("rejects stale inputs, incomplete shots and invalid timings even when enqueue is called directly", () => {
  const board = draft("rug", {
    kind: "video", style: "warm", copyText: "柔软的立体绒纹", referenceId: "scene-rug",
    videoReferenceId: "video-bath", referenceFormat: "feature",
  });
  const state = seed(now, zh);
  const rejectDraft = (change: Partial<Draft>) => {
    const input = { ...board, ...change };
    expect(readyForVideo(input)).toBe(false);
    expect(enqueue(state, input, "unreviewed", now)).toBe(state);
  };
  for (const change of [
    { prompt: "换个角度" }, { style: "minimal" }, { copyText: "新文案" }, { sellingPoint: "易打理" },
    { referenceId: "product-rug" }, { videoReferenceId: "video-oak" }, { referenceFormat: "showcase" },
    { boardKey: undefined }, { shotCount: 5 }, { shots: board.shots.slice(1) },
  ] as const) rejectDraft(change);
  const [first, second, ...tail] = board.shots;
  for (const invalid of [{ title: " " }, { prompt: " " }, { caption: " " }, { reviewed: false }, { seconds: first.seconds + 1 }]) {
    rejectDraft({ shots: [{ ...first, ...invalid }, second, ...tail] });
  }
  for (const seconds of [0, -1, 1.5]) {
    // Even when the total is still fifteen seconds, every shot needs a positive whole duration.
    rejectDraft({ shots: [{ ...first, seconds }, { ...second, seconds: first.seconds + second.seconds - seconds }, ...tail] });
  }
});

it("preserves three-shot history and a saved draft but requires manual regeneration and review", () => {
  const product = products.find(p => p.id === "rug")!;
  const legacy = makeDraft(product, { kind: "video", shots: [1, 2, 3].map(i => ({
    title: "旧镜头 " + i, seconds: 5, prompt: "手动修改的构图 " + i, caption: "旧字幕 " + i,
  })) }, zh);
  const state = seed(now, zh);
  state.draft = legacy;
  state.jobs.unshift({ id: "legacy", draft: legacy, outcome: "done", retries: 0, created: now, duration: 9000 });
  const key = storageKey("legacy-shots");
  localStorage.setItem(key, JSON.stringify(state));
  const restored = loadDemo(key, zh);
  expect(restored.draft?.shots).toEqual(legacy.shots);
  expect(present(restored, zh).tasks[0].result.draft?.shots).toEqual(legacy.shots);
  expect(enqueue(restored, reviewShots(restored.draft!), "new", now)).toBe(restored);
  const updated = generateBoard(product, restored.draft!, zh);
  expect(enqueue(restored, updated, "new", now)).toBe(restored);
  expect(enqueue(restored, reviewShots(updated), "new", now).jobs[0].id).toBe("new");
});

it("resumes a queued job by timestamp and isolates favorites and drafts between accounts", () => {
  const key = storageKey("operator-a");
  const input = draft("rug", { kind: "video", prompt: "柔和日光", variant: "animate", referenceId: "scene-rug" });
  const state = enqueue(seed(now, zh), input, "local-video", now);
  state.favorites = ["scene-bath"];
  localStorage.setItem(key, JSON.stringify(state));
  const restored = loadDemo(key, zh);
  const job = restored.jobs[0];
  expect(restored.favorites).toEqual(state.favorites);
  expect(restored.draft).toMatchObject(input);
  expect(progress(job, now)).toEqual({ status: "queued", progress: 0 });
  expect(progress(job, now + job.duration / 2)).toEqual({ status: "running", progress: 50 });
  expect(progress(job, now + job.duration)).toEqual({ status: "review", progress: 100 });
  const other = loadDemo(storageKey("operator-b"), zh);
  expect(other.jobs.some(j => j.id === job.id)).toBe(false);
  expect(other.favorites).not.toEqual(state.favorites);
});

it("recovers from a corrupt demo, unknown product or unavailable local storage", () => {
  const key = storageKey("operator");
  localStorage.setItem(key, "{");
  expect(loadDemo(key, zh).jobs).toHaveLength(12);
  const invalid = seed(now, zh);
  invalid.jobs[0].draft.productId = "deleted";
  localStorage.setItem(key, JSON.stringify(invalid));
  expect(present(loadDemo(key, zh), zh).tasks).toHaveLength(12);
  vi.stubGlobal("localStorage", { getItem: () => { throw new Error("Storage unavailable"); } });
  expect(loadDemo(key, zh).jobs).toHaveLength(12);
});

it("regenerates a pending result in place and shares its three-attempt limit with edits", () => {
  let state = enqueue(seed(now, zh), draft("rug", { kind: "copy", copyText: "ふんわり" }), "pending", now);
  const count = state.jobs.length;
  const failed = state.jobs.find(job => job.outcome === "failed")!;
  expect(regeneration(state, failed.id, false, now)).toBeUndefined();
  expect(regeneration(state, "missing", false, now)).toBeUndefined();
  let time = now;
  for (let attempt = 1; attempt <= 3; attempt++) {
    expect(regeneration(state, "pending", false, time)).toBeUndefined();
    time += state.jobs[0].duration;
    const edit = attempt === 2;
    const plan = regeneration(state, "pending", edit, time);
    if (!plan || plan.mode === "active") throw new Error("Expected a pending revision");
    expect(plan.mode).toBe(edit ? "edit" : "submit");
    expect(plan.draft.redoId).toBe("pending");
    const next = edit ? { ...plan.draft, copyText: "やわらか" } : plan.draft;
    expect(enqueue(state, next, "unrelated", time)).toBe(state);
    state = enqueue(state, next, "pending", time);
    expect(state.jobs).toHaveLength(count);
    expect(state.jobs[0]).toMatchObject({ id: "pending", retries: attempt });
    expect(state.jobs[0].draft.copyText).toBe(attempt === 1 ? "ふんわり" : "やわらか");
    expect(enqueue(state, next, "pending", time)).toBe(state);
  }
  time += state.jobs[0].duration;
  expect(regeneration(state, "pending", true, time)).toBeUndefined();
  expect(regeneration(state, "pending", false, time)).toBeUndefined();
  expect(regeneration(approve(state, "pending", time), "pending", false, time)?.mode).toBe("submit");
});

it("keeps a listed task, its feedback and its asset intact when duplicating its settings", () => {
  let state = seed(now, zh);
  state = produce(accept(state, strategy(state, "rug")), "rug", "original", { variant: "poster", spec: "120 × 180 cm" });
  state = rate(publish(state, "rug"), "asset-original@0", "up");
  const listing = strategy(state, "rug");
  const original = state.jobs[0];
  const time = now + original.duration;
  const plan = regeneration(state, original.id, false, time);
  if (plan?.mode !== "submit") throw new Error("Expected a new job");
  expect(plan.draft.redoId).toBeUndefined();
  expect(plan.draft).toEqual(original.draft);
  expect(enqueue(state, plan.draft, original.id, time, original.id)).toBe(state);
  state = enqueue(state, plan.draft, "duplicate", time, original.id);
  expect(state.jobs[1]).toBe(original);
  expect(state.jobs[0]).toMatchObject({ id: "duplicate", retries: 0, draft: { strategyId: "rug" } });
  expect(regeneration(state, original.id, false, time + 1000)).toEqual({ mode: "active", id: "duplicate" });
  expect(enqueue(state, plan.draft, "third", time, original.id)).toBe(state);
  expect(present(state, zh).assets.some(asset => asset.id === "asset-duplicate")).toBe(false);
  state = approve(state, "duplicate", time + state.jobs[0].duration);
  expect(strategy(state, "rug")).toEqual(listing);
  const assets = present(state, zh).assets;
  expect(assets.find(a => a.id === "asset-original")?.feedbackId).toBe("asset-original@0");
  expect(assets.find(a => a.id === "asset-duplicate")?.feedbackId).toBe("asset-duplicate@0");
  expect(state.feedback).toEqual({ "asset-original@0": "up" });
});

it.each([5, 6] as const)("reuses %i approved shots only for unchanged video settings", shotCount => {
  const initial = draft("rug", { kind: "video", shotCount, boardId: "old", referenceId: "scene-rug",
    messages: [{ request: "暖调", reply: "完成", vote: "up" }] });
  const pending = enqueue(seed(now, zh), initial, "movie", now);
  const time = now + pending.jobs[0].duration;
  const done = approve(rate(pending, "old", "up"), "movie", time);
  for (const state of [pending, done]) {
    const direct = regeneration(state, "movie", false, time);
    const edit = regeneration(state, "movie", true, time);
    if (direct?.mode !== "submit" || edit?.mode !== "edit") throw new Error("Expected both regeneration options");
    expect(direct.draft.redoId).toBe(state === pending ? "movie" : undefined);
    expect(direct.draft.boardId).toBeUndefined();
    expect(readyForVideo(direct.draft)).toBe(true);
    expect(edit.draft.referenceId).toBe("scene-rug");
    expect(edit.draft.boardId).toBeUndefined();
    expect(edit.draft.messages?.[0]?.vote).toBeUndefined();
    expect(edit.draft.shots.every(shot => !shot.reviewed)).toBe(true);
    expect(readyForVideo(reviewShots(edit.draft))).toBe(true);
    expect(enqueue(state, edit.draft, edit.draft.redoId ?? "new", time)).toBe(state);
    expect(readyForVideo(state.jobs[0].draft)).toBe(true);
    expect(state.jobs[0].draft.messages?.[0]?.vote).toBe("up");
    for (const invalid of [{ ...initial, shots: initial.shots.slice(0, 3) }, { ...initial, prompt: "已变更" }]) {
      const stale = { ...state, jobs: [{ ...state.jobs[0], draft: invalid }] };
      expect(regeneration(stale, "movie", false, time)).toMatchObject({ mode: "edit", draft: { boardId: undefined } });
    }
  }
});

it("shares three attempts across retry and redo, rejects duplicate submissions and locks approved tasks", () => {
  let state = seed(now, zh);
  const failed = state.jobs.find(j => j.outcome === "failed")!;
  expect(readyForVideo(failed.draft)).toBe(true);
  expect(approve(state, failed.id, now)).toBe(state);
  expect(enqueue(state, { ...failed.draft, prompt: "修改后尚未重新审核" }, failed.id, now)).toBe(state);
  expect(enqueue(state, draft("rug"), failed.id, now)).toBe(state);
  for (const kind of ["image", "copy"] as const) {
    const wrongKind = draft(failed.draft.productId, { kind, redoId: failed.id });
    expect(enqueue(state, wrongKind, failed.id, now)).toBe(state);
  }
  let at = now;
  for (let i = 1; i <= 3; i++) {
    const next = i === 1 ? failed.draft : draft(failed.draft.productId, { ...failed.draft, redoId: failed.id, prompt: "修改 " + i });
    state = enqueue(state, next, failed.id, at);
    const job = state.jobs[0];
    expect(job).toMatchObject({ id: failed.id, retries: i });
    expect(job.draft.redoId).toBeUndefined();
    expect(enqueue(state, next, failed.id, at)).toBe(state);
    expect(approve(state, failed.id, at)).toBe(state);
    at += job.duration;
  }
  expect(enqueue(state, failed.draft, failed.id, at)).toBe(state);
  state = approve(state, failed.id, at);
  expect(approve(state, failed.id, at)).toBe(state);
  expect(present(state, zh).assets.filter(a => a.id === "asset-" + failed.id)).toHaveLength(1);
  const done = state.jobs.find(job => job.outcome === "done" && job.retries === 0)!;
  expect(enqueue(state, done.draft, done.id, at)).toBe(state);
});

it.each(["image", "video"] as const)("keeps a new listing in production until an approved %s accompanies the copy", kind => {
  let state = seed(now, zh);
  const item = strategy(state, "rug");
  const copyText = "光で表情が変わる、立体的な毛並み。";
  state = produce(accept(state, item), item.id, "text", { kind: "copy", copyText });
  expect(strategy(state, item.id)).toMatchObject({ stage: "making", assetIds: ["asset-text"] });
  expect(publish(state, item.id)).toBe(state);
  state = produce(state, item.id, "visual", { kind, copyText });
  expect(strategy(state, item.id)).toMatchObject({ stage: "ready", assetIds: ["asset-visual", "asset-text"] });
  expect(strategy(publish(state, item.id), item.id).stage).toBe("listed");
});

it("publishes only approved, linked assets and protects listed and rejected strategies", () => {
  let state = seed(now, zh);
  const bath = { ...strategy(state, "bath"), point: "吸水条纹", price: "฿429" };
  state = accept(state, bath);
  expect(strategy(state, "bath")).toMatchObject({ stage: "making", point: bath.point, price: bath.price });
  expect(publish(state, "bath")).toBe(state);
  state = produce(state, "bath", "photo");
  state = produce(state, "bath", "film", { kind: "video", variant: "animate", referenceId: "asset-photo" });
  expect(strategy(state, "bath")).toMatchObject({ stage: "ready", assetIds: ["asset-film", "asset-photo"] });
  state = publish(state, "bath");
  expect(alertFor(state, "ctr-rug")).toBeUndefined();
  const listed = strategy(state, "bath");
  expect(listed.stage).toBe("listed");
  expect(strategy(produce(state, "bath", "remix"), "bath")).toEqual(listed);
  state = reject(state, "oak");
  expect(strategy(produce(state, "oak", "late"), "oak")).toMatchObject({ stage: "rejected", assetIds: [] });
});

it("opens a single CTR warning for the cream rug, resolved only on republishing the approved fix", () => {
  let state = seed(now, zh);
  state = accept(state, strategy(state, "rug"));
  state = produce(state, "rug", "hero");
  expect(alertFor(state, "ctr-rug")).toBeUndefined();
  state = publish(state, "rug");
  const alert = alertFor(state, "ctr-rug");
  expect(alert).toMatchObject({ status: "open", type: "ctr", strategyId: "rug" });
  expect(alert.values).toHaveLength(7);
  state = followUp(state, strategy(state, "rug"), alert, false);
  state = produce(state, "rug", "unrelated");
  expect(strategy(state, "rug").stage).toBe("fix");
  state = produce(state, "rug", "revised", { alertId: alert.id, prompt: alert.advice });
  expect(strategy(state, "rug")).toMatchObject({ stage: "ready", assetIds: ["asset-revised", "asset-hero"] });
  expect(alertFor(state, alert.id).status).toBe("fixing");
  state = publish(state, "rug");
  expect(alertFor(state, alert.id).status).toBe("resolved");
  expect(strategy(state, "rug").stage).toBe("listed");
  expect(present(publish(state, "rug"), zh).alerts.filter(a => a.id === alert.id)).toHaveLength(1);
});

it("requires revised copy for compliance and keeps simultaneous alerts separate", () => {
  let state = seed(now, zh);
  const compliance = alertFor(state, "compliance");
  const stock = alertFor(state, "stock");
  const item = strategy(state, compliance.strategyId);
  expect(followUp(state, item, compliance, true)).toBe(state);
  state = followUp(state, item, compliance, false);
  state = followUp(state, strategy(state, stock.strategyId), stock, false);
  state = produce(state, item.id, "wrong", { kind: "copy", alertId: stock.id });
  expect(strategy(state, item.id).stage).toBe("fix");
  state = produce(state, item.id, "fixed", { kind: "copy", alertId: compliance.id });
  expect(strategy(state, item.id).stage).toBe("ready");
  expect(alertFor(state, compliance.id).status).toBe("fixing");
  state = publish(state, item.id);
  expect(alertFor(state, compliance.id).status).toBe("resolved");
  expect(alertFor(state, stock.id).status).toBe("fixing");
  state = followUp(state, strategy(state, stock.strategyId), stock, true);
  expect(alertFor(state, stock.id).status).toBe("resolved");
});
