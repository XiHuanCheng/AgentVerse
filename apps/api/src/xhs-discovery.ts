import { createErrorResult, createSuccessResult, type AppErrorCode } from "@datafoundry/contracts";

import type { ConfigApiContext, ConfigApiResponse } from "./routes/types.js";

type DiscoveryContext = Pick<Required<ConfigApiContext>, "metadataStore" | "userId" | "workspaceId">;

type XhsDiscoveryNote = {
  id: string;
  title: string;
  url: string;
  author: string;
  authorId: string;
  publishedOn: string;
  likes: number | null;
  collections: number | null;
  comments: number | null;
  followers: number | null;
  sourceText?: string;
};

const QOVIA_ORIGIN = "https://api.qovia.ai";
const QOVIA_SEARCH = "/v1/raw/xiaohongshu/search";
const QOVIA_AUTHOR = "/v1/raw/xiaohongshu/user";
const QOVIA_KEY_PATTERN = /^sk-qovia-[A-Za-z0-9]{43}$/u;
const SEARCH_LIMIT = 10;
const AUTHOR_CONCURRENCY = 3;
const MAX_QOVIA_RESPONSE_BYTES = 2 * 1024 * 1024;
const activeSearches = new Set<string>();

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
const text = (value: unknown, max: number): string => typeof value === "string" ? value.trim().slice(0, max) : "";
const success = (value: unknown): ConfigApiResponse => ({ status: 200, body: createSuccessResult(value) });
const failure = (status: number, code: AppErrorCode, message: string, details?: unknown): ConfigApiResponse => ({
  status,
  body: createErrorResult(code, message, details)
});
const configurationScope = (context: DiscoveryContext) => ({
  id: "qovia",
  kind: "xhs-discovery" as const,
  user_id: context.userId,
  workspace_id: context.workspaceId
});

export const getXhsDiscoveryConfig = async (context: DiscoveryContext): Promise<ConfigApiResponse> => {
  const configuration = await context.metadataStore.configResources.find(configurationScope(context));
  return success(configuration?.secret_ref ? { configured: true, provider: "qovia" } : { configured: false });
};

/** Save a replacement credential within the caller's configuration transaction. */
export const saveXhsDiscoveryConfig = async (input: Record<string, unknown>, context: DiscoveryContext): Promise<ConfigApiResponse> => {
  const key = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  if (!QOVIA_KEY_PATTERN.test(key)) {
    return failure(400, "BAD_REQUEST", "请输入有效格式的 Qovia API Key。");
  }
  const scope = configurationScope(context);
  const current = await context.metadataStore.configResources.find(scope);
  const secretRef = await context.metadataStore.secrets.put({
    user_id: scope.user_id,
    workspace_id: scope.workspace_id,
    owner_kind: scope.kind,
    owner_id: scope.id,
    value: { apiKey: key },
    ...(current?.secret_ref ? { secret_ref: current.secret_ref } : {})
  });
  await context.metadataStore.configResources.upsert({
    ...scope,
    name: "Qovia",
    payload: { provider: "qovia" },
    secret_ref: secretRef,
    ...(current ? { expected_revision: current.revision } : {})
  });
  return success({ configured: true, provider: "qovia" });
};

export const searchXhsDiscovery = async (
  input: Record<string, unknown>,
  context: DiscoveryContext,
  fetchImpl: typeof fetch = fetch
): Promise<ConfigApiResponse> => {
  const keyword = typeof input.keyword === "string" ? input.keyword.trim() : "";
  if (!keyword || Array.from(keyword).length > 50 || /\p{Cc}/u.test(keyword)) {
    return failure(400, "BAD_REQUEST", "请输入 1 至 50 个字符的搜索关键词。");
  }
  const scope = configurationScope(context);
  const configuration = await context.metadataStore.configResources.find(scope);
  if (!configuration?.secret_ref) {
    return failure(400, "PROVIDER_CONFIG_MISSING", "请先配置 Qovia API Key。");
  }
  let key: unknown;
  try {
    key = (await context.metadataStore.secrets.get({
      ref: configuration.secret_ref,
      user_id: scope.user_id,
      workspace_id: scope.workspace_id
    })).apiKey;
  } catch {
    return failure(503, "PROVIDER_CONFIG_MISSING", "暂时无法读取已保存的 Qovia 密钥。");
  }
  if (typeof key !== "string" || !QOVIA_KEY_PATTERN.test(key)) {
    return failure(400, "PROVIDER_CONFIG_MISSING", "请重新配置 Qovia API Key。");
  }
  const scopeKey = JSON.stringify([scope.workspace_id, scope.user_id]);
  if (activeSearches.has(scopeKey)) {
    return failure(429, "RATE_LIMITED", "已有一项关键词搜索正在进行。");
  }
  activeSearches.add(scopeKey);
  try {
    const deadline = AbortSignal.timeout(20_000);
    const data = await requestQovia(QOVIA_SEARCH, { keyword, page: "1", sort: "most_liked" }, key, fetchImpl, deadline, 10_000);
    const notes = data === null ? [] : discoveryNotes(data.items);
    const followers = await enrichFollowers(notes, key, fetchImpl, deadline);
    const enriched = notes.map((note) => ({ ...note, followers: followers.get(note.authorId) ?? null }));
    return success({ notes: enriched, incompleteFollowers: enriched.filter((note) => note.followers === null).length });
  } catch (error) {
    return error instanceof QoviaError
      ? error.response
      : failure(502, "PROVIDER_TEST_FAILED", "暂时无法获取小红书搜索结果。");
  } finally {
    activeSearches.delete(scopeKey);
  }
};

class QoviaError extends Error {
  constructor(readonly response: ConfigApiResponse, readonly stopEnrichment = false) {
    super("Qovia request failed.");
  }
}

const qoviaResponseError = (response: Response): QoviaError => {
  const status = response.status;
  if (status === 401) {
    return new QoviaError(failure(422, "PROVIDER_TEST_FAILED", "Qovia API Key 无效、已过期或已撤销。"), true);
  }
  if (status === 403) {
    return new QoviaError(failure(403, "FORBIDDEN", "Qovia 账号或密钥缺少小红书数据权限。"), true);
  }
  if (status === 402) {
    return new QoviaError(failure(402, "BAD_REQUEST", "Qovia 余额不足，请补充余额后再搜索。"), true);
  }
  if (status === 429) {
    const retryAfter = response.headers.get("Retry-After");
    const retryAfterSeconds = retryAfter && /^\d{1,4}$/u.test(retryAfter) ? Number(retryAfter) : undefined;
    return new QoviaError(failure(429, "PROVIDER_RATE_LIMITED", "Qovia 暂时限制请求频率，请稍后重试。",
      retryAfterSeconds ? { retryAfterSeconds } : undefined), true);
  }
  if (status === 504) {
    return new QoviaError(failure(504, "PROVIDER_TEST_FAILED", "Qovia 请求超时，请稍后重试。"));
  }
  return new QoviaError(failure(502, "PROVIDER_TEST_FAILED", "Qovia 暂时无法提供小红书数据。"));
};

const requestQovia = async (
  path: typeof QOVIA_SEARCH | typeof QOVIA_AUTHOR,
  parameters: Record<string, string>,
  key: string,
  fetchImpl: typeof fetch,
  deadline: AbortSignal,
  timeoutMs: number
): Promise<Record<string, unknown> | null> => {
  const url = new URL(path, QOVIA_ORIGIN);
  url.search = new URLSearchParams(parameters).toString();
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(timeoutMs)]);
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: { Accept: "application/json", Authorization: `Bearer ${key}` },
      redirect: "error",
      signal
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw qoviaResponseError(response);
    }
    const envelope = record(await readQoviaJson(response));
    if (record(envelope?.meta)?.empty === true) return null;
    const data = record(envelope?.data);
    if (!data) throw new Error("Invalid provider response.");
    return data;
  } catch (error) {
    if (error instanceof QoviaError) throw error;
    if (signal.aborted) {
      throw new QoviaError(failure(504, "PROVIDER_TEST_FAILED", "Qovia 请求超时，请稍后重试。"));
    }
    throw new QoviaError(failure(502, "PROVIDER_TEST_FAILED", "无法读取 Qovia 的数据响应。"));
  }
};

const readQoviaJson = async (response: Response): Promise<unknown> => {
  if (!response.body) throw new Error("Empty provider response.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let data = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_QOVIA_RESPONSE_BYTES) {
        void reader.cancel().catch(() => undefined);
        throw new Error("Provider response too large.");
      }
      data += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(data + decoder.decode()) as unknown;
  } finally {
    reader.releaseLock();
  }
};

const count = (value: unknown): number | null => {
  const candidate = typeof value === "string" && /^\d+$/u.test(value.trim()) ? Number(value) : value;
  return typeof candidate === "number" && Number.isSafeInteger(candidate) && candidate >= 0 ? candidate : null;
};
const platformId = (value: unknown): string =>
  typeof value === "string" && /^[0-9a-f]{24}$/iu.test(value) ? value.toLowerCase() : "";

const noteUrl = (id: string, token: unknown): string => {
  const url = new URL(`https://www.xiaohongshu.com/explore/${id}`);
  if (typeof token === "string" && /^[A-Za-z0-9_+/=-]{1,220}$/u.test(token)) {
    url.searchParams.set("xsec_token", token);
    url.searchParams.set("xsec_source", "pc_search");
    if (url.href.length > 500) url.search = "";
  }
  return url.href;
};

const publishedOn = (value: unknown): string => {
  const timestamp = count(value);
  if (!timestamp) return "";
  const date = new Date(timestamp * 1_000 + 8 * 60 * 60 * 1_000);
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : "";
};

const discoveryNotes = (items: unknown): XhsDiscoveryNote[] => {
  if (!Array.isArray(items)) throw new Error("Missing provider search items.");
  const notes = new Map<string, XhsDiscoveryNote>();
  for (const item of items) {
    const entry = record(item);
    const note = entry?.model_type === "note" ? record(entry.note) : undefined;
    const id = platformId(note?.id);
    if (!note || !id || notes.has(id)) continue;
    const author = record(note.user);
    const sourceText = text(note.desc, 6_000);
    notes.set(id, {
      id,
      title: text(note.title, 120) || text(sourceText.split(/\r?\n/u, 1)[0], 120),
      url: noteUrl(id, note.xsec_token),
      author: text(author?.nickname, 120),
      authorId: platformId(author?.userid),
      publishedOn: publishedOn(note.timestamp),
      likes: count(note.liked_count),
      collections: count(note.collected_count),
      comments: count(note.comments_count),
      followers: null,
      ...(sourceText ? { sourceText } : {})
    });
  }
  return [...notes.values()].sort((left, right) => (right.likes ?? -1) - (left.likes ?? -1)).slice(0, SEARCH_LIMIT);
};

const enrichFollowers = async (
  notes: XhsDiscoveryNote[], key: string, fetchImpl: typeof fetch, deadline: AbortSignal
): Promise<Map<string, number | null>> => {
  const authors = [...new Set(notes.map((note) => note.authorId).filter(Boolean))];
  const counts = new Map<string, number | null>();
  let next = 0;
  let stopped = false;
  const worker = async (): Promise<void> => {
    while (!stopped && !deadline.aborted && next < authors.length) {
      const id = authors[next++];
      if (!id) continue;
      try {
        const profile = await requestQovia(QOVIA_AUTHOR, { user_id: id }, key, fetchImpl, deadline, 4_500);
        counts.set(id, count(profile?.fans));
      } catch (error) {
        // Keep the notes even when Qovia can't provide the author's follower count.
        if (error instanceof QoviaError && error.stopEnrichment) stopped = true;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AUTHOR_CONCURRENCY, authors.length) }, worker));
  return counts;
};
