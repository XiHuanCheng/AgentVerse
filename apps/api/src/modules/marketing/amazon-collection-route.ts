import type { IncomingMessage } from "node:http";
import { importLimit, parseAmazonImport } from "@datafoundry/contracts/amazon";
import { fail, methodNotAllowed, ok } from "../../routes/results.js";
import type { ConfigApiResponse } from "../../routes/types.js";
import { AmazonCollections } from "./amazon-collections.js";
import type { Owner } from "./store.js";

let library: AmazonCollections | undefined;
export async function closeAmazonCollections() {
  const old = library;
  library = undefined;
  await old?.close();
}

const invalid = () => fail(400, "BAD_REQUEST", "请核对采集资料、站点和商品编号。");
const unavailable = () => fail(503, "INTERNAL_ERROR", "竞品库暂时不可用，请检查 PostgreSQL 连接后重试。");

// Only this endpoint accepts collector files up to 2 MiB. Keep the ordinary
// configuration and model request limits unchanged.
async function receive(request: IncomingMessage, owner: Owner, store: AmazonCollections) {
  if (request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json") return invalid();
  const body: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > importLimit) return fail(413, "BAD_REQUEST", "竞品批次超过 2 MB，请分批保存。");
    body.push(bytes);
  }
  let parsed: ReturnType<typeof parseAmazonImport>;
  try {
    parsed = parseAmazonImport(JSON.parse(Buffer.concat(body).toString("utf8")));
  } catch {
    return invalid();
  }
  // A storage receipt must never silently acknowledge a partial import.
  if (parsed.rejected) return invalid();
  return ok(await store.save(owner, parsed.samples));
}

export async function amazonCollectionRoute(
  request: IncomingMessage,
  rest: string[],
  owner: Owner
): Promise<ConfigApiResponse> {
  if (!owner.userId || !owner.workspaceId) return fail(403, "BAD_REQUEST", "需要有效的账号和工作区。");
  const [id] = rest;
  if (rest.length > 1 || (id && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))) return invalid();
  if (request.method !== "GET" && (id || request.method !== "POST")) return methodNotAllowed();

  const url = process.env.AV_AMAZON_POSTGRES_URL || process.env.AV_POSTGRES_URL;
  if (!url) return fail(503, "INTERNAL_ERROR", "竞品库未连接 PostgreSQL，请配置 AV_AMAZON_POSTGRES_URL 或 AV_POSTGRES_URL。");
  try {
    const store = library ??= new AmazonCollections(url, process.env.AV_PG_SCHEMA);
    if (request.method === "POST") return await receive(request, owner, store);
    if (id) {
      const batch = await store.read(owner, id);
      return batch ? ok(batch) : fail(404, "RESOURCE_NOT_FOUND", "找不到该竞品批次。");
    }
    const params = new URL(request.url ?? "/", "http://localhost").searchParams;
    const site = params.get("site") || null;
    const q = params.get("q")?.trim() ?? "";
    const offset = params.get("offset") ?? "0";
    if ((site !== null && site !== "US" && site !== "JP") || q.length > 100 || /[\0\r\n]/.test(q)
        || !/^\d{1,9}$/.test(offset)) return invalid();
    return ok(await store.list(owner, { site, q, offset: Number(offset) }));
  } catch {
    // Neither gateway errors nor connection strings belong in responses.
    return unavailable();
  }
}
