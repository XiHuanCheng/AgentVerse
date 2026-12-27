import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { trace, SpanStatusCode } from "@opentelemetry/api";
import { createClient } from "redis";
import { createErrorResult, createSuccessResult } from "@datafoundry/contracts";
import type { ConfigApiResponse } from "../../routes/types.js";
import { PosterStore, type Owner } from "./store.js";
import { closeAmazonCollections } from "./amazon-collection-route.js";

export { creatorAssist } from "./creator-assist.js";

let store: PosterStore | undefined;
let publisher: ReturnType<typeof createClient> | undefined;
const channel = "agentverse:posters:ready";
const enabled = () =>
  process.env.AV_POSTER_ENABLED !== "0" && (process.env.AV_WORKER_TOKEN?.length ?? 0) >= 32;
const queue = () => {
  const url = process.env.AV_POSTGRES_URL;
  return (store ??= new PosterStore({
    ...(url ? { url } : {}),
    filename: join(process.env.STORAGE_ROOT_DIR ?? "storage", "metadata", "posters.sqlite")
  }));
};

// Notifications only shorten idle polling. Redis may be down at any time.
let subscriber: typeof publisher;
const waiters = new Set<() => void>();
function wake() {
  for (const resolve of waiters) resolve();
}
function connectNotifications() {
  const url = process.env.AV_REDIS_URL;
  if (!url || publisher) return;
  publisher = createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: 1500 } });
  subscriber = publisher.duplicate();
  for (const c of [publisher, subscriber])
    c.on("error", () => {
      /* polling remains active */
    });
  void publisher.connect().catch(() => {});
  const sub = subscriber;
  void sub
    .connect()
    .then(() => sub.subscribe(channel, wake))
    .catch(() => {});
}
function notify() {
  wake();
  if (publisher?.isReady) void publisher.publish(channel, "ready").catch(() => {});
}
export async function closeMarketingStore() {
  wake();
  for (const c of [publisher, subscriber]) if (c?.isOpen) c.destroy();
  subscriber = publisher = undefined;
  const old = store;
  store = undefined;
  await Promise.all([old?.close(), closeAmazonCollections()]);
}

const valid = (value: unknown, max = 128): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;
const products = new Set([
  "rug",
  "bath",
  "oak",
  "entry",
  "sofa",
  "pillow",
  "night",
  "runner",
  "chair",
  "jute",
  "vase",
  "throw"
]);
const json = (data: unknown): ConfigApiResponse => ({ status: 200, body: createSuccessResult(data) });
const bad = (): ConfigApiResponse => ({
  status: 400,
  body: createErrorResult("BAD_REQUEST", "Invalid poster request")
});
const missing = (): ConfigApiResponse => ({
  status: 404,
  body: createErrorResult("JOB_NOT_FOUND", "Poster not found")
});
const conflict = (): ConfigApiResponse => ({
  status: 409,
  body: createErrorResult("CONFLICT", "Job state or request key conflict")
});
const tracer = trace.getTracer("agentverse.marketing");
async function traced<T>(name: string, action: () => Promise<T>, id?: string) {
  return tracer.startActiveSpan(name, async (span) => {
    if (id) span.setAttribute("job.id", id);
    try {
      const value = await action();
      if (value && typeof value === "object" && "jobId" in value)
        span.setAttribute("job.id", String(value.jobId));
      return value;
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

export async function marketingRoute(
  request: IncomingMessage,
  path: string[],
  owner: Owner,
  read: (req: IncomingMessage) => Promise<Record<string, unknown>>
): Promise<ConfigApiResponse> {
  const [root, id, action] = path;
  if (root !== "jobs" || path.length > 3) return missing();
  if (!enabled())
    return !id && request.method === "GET"
      ? json({ enabled: false, jobs: [] })
      : { status: 503, body: createErrorResult("NOT_ENABLED", "Poster worker is disabled") };
  const jobs = queue();
  if (request.method === "GET") {
    if (!id) return json({ enabled: true, jobs: await jobs.list(owner) });
    if (action === "artifact") {
      const bytes = await jobs.artifact(owner, id);
      return bytes
        ? {
            status: 200,
            body: bytes,
            headers: {
              "Content-Type": "image/jpeg",
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff"
            }
          }
        : missing();
    }
    if (action) return missing();
    const job = await jobs.get(owner, id);
    return job ? json(job) : missing();
  }
  if (request.method !== "POST")
    return { status: 405, body: createErrorResult("BAD_REQUEST", "Method not allowed") };
  const body = await read(request);
  if (!id) {
    const key = body.idempotencyKey;
    const d = body.draft as Record<string, unknown>;
    if (
      !valid(key) ||
      !d ||
      d.kind !== "image" ||
      !valid(d.productId) ||
      !products.has(d.productId) ||
      !valid(d.language) ||
      !["en", "ja", "th", "vi"].includes(d.language) ||
      !["prompt", "style", "channel", "sellingPoint", "copyText"].every(
        (k) => d[k] === undefined || typeof d[k] === "string"
      ) ||
      (typeof d.copyText === "string" && d.copyText.length > 512) ||
      Buffer.byteLength(JSON.stringify(d)) > 65536
    )
      return bad();
    const job = await traced("poster.submit", () => jobs.create(owner, key, d));
    if (!job) return conflict();
    notify();
    return json(job);
  }
  if (action !== "review" && action !== "retry" && action !== "cancel") return missing();
  if (!(await jobs.get(owner, id))) return missing();
  const result = await traced(
    "poster." + action,
    () => jobs.act(owner, id, action, String(body.artifactId ?? "")),
    id
  );
  if (!result) return conflict();
  if (action === "retry") notify();
  return json(result);
}

async function workerBody(req: IncomingMessage) {
  const buffers: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 3 * 1024 * 1024) throw new Error("Too large");
    buffers.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(buffers).toString("utf8"));
  if (typeof data !== "object" || !data) throw new Error("Invalid JSON");
  return data as Record<string, unknown>;
}
export async function handleWorkerRequest(
  req: IncomingMessage,
  res: ServerResponse,
  path: string
): Promise<boolean> {
  if (!path.startsWith("/internal/marketing/")) return false;
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(data));
    return true;
  };
  const expected = Buffer.from("Bearer " + (process.env.AV_WORKER_TOKEN ?? ""));
  const received = Buffer.from(req.headers.authorization ?? "");
  if (!enabled() || received.length !== expected.length || !timingSafeEqual(received, expected))
    return send(401, { ok: false });
  if (req.method !== "POST") return send(405, { ok: false });
  const body = await workerBody(req).catch(() => undefined);
  if (!body || !valid(body.workerId)) return send(400, { ok: false });
  const worker = body.workerId;
  const action = path.slice("/internal/marketing/".length);
  const jobs = queue();
  if (action === "claim") {
    connectNotifications();
    let job = await jobs.claim(worker);
    if (!job && subscriber?.isReady && waiters.size < 64) {
      await new Promise<void>((resolve) => {
        const release = () => {
          clearTimeout(timeout);
          waiters.delete(release);
          resolve();
        };
        const timeout = setTimeout(release, 800);
        waiters.add(release);
      });
      job = await jobs.claim(worker);
    }
    if (job)
      tracer
        .startSpan("poster.claim", { attributes: { "job.id": job.jobId, "job.attempt": job.attempt } })
        .end();
    return send(200, { job });
  }
  const { jobId, leaseToken } = body;
  if (!valid(jobId) || !valid(leaseToken)) return send(400, { ok: false });
  let outcome: Buffer | string | null = null;
  if (action === "complete") {
    if (!valid(body.imageBase64, 2800000)) return send(400, { ok: false });
    outcome = Buffer.from(body.imageBase64, "base64");
    if (
      outcome.length < 4 ||
      outcome.length > 2097152 ||
      outcome.readUInt16BE(0) !== 0xffd8 ||
      outcome.readUInt16BE(outcome.length - 2) !== 0xffd9
    )
      return send(400, { ok: false });
  } else if (action === "fail") {
    outcome = "Poster rendering failed";
  } else if (action !== "heartbeat") return send(404, { ok: false });
  const ok = await traced(
    "poster." + action,
    () => jobs.acknowledge(jobId, worker, leaseToken, outcome),
    jobId
  );
  return send(ok ? 200 : 409, { ok });
}
