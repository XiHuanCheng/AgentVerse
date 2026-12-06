"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { configApi, ConfigApiError } from "../../../lib/config-api";
import type { XhsDiscoveryConfigDto, XhsDiscoveryNoteDto, XhsDiscoverySearchDto } from "../../../lib/config-api";

type Props = {
  keyword: string;
  category: string;
  saving: boolean;
  onKeywordChange: (keyword: string) => void;
  isSaved: (note: XhsDiscoveryNoteDto) => boolean;
  onSave: (note: XhsDiscoveryNoteDto) => Promise<void>;
};

const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-sky-700 focus:outline-1 focus:outline-sky-700";
const button = "inline-flex min-h-9 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${button} bg-slate-900 text-white hover:bg-slate-700`;
const secondary = `${button} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100`;
const metricFields = [
  ["followers", "粉丝"], ["likes", "点赞"], ["collections", "收藏"], ["comments", "评论"],
] as const;

export function xhsNoteUrlKey(value: string): string {
  try {
    const url = new URL(value);
    const longLink = url.hostname === "xiaohongshu.com" || url.hostname.endsWith(".xiaohongshu.com");
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password || url.port || (!longLink && url.hostname !== "xhslink.com")) return "";
    const context = url.pathname.replace(/\/+$/u, "");
    const noteId = /\/(?:explore|discovery\/item|note)\/([a-z0-9_-]+)$/iu.exec(context)?.[1];
    if (noteId && longLink) {
      return `note:${noteId}`;
    }
    return `${url.hostname}${context}`;
  } catch {
    return "";
  }
}

export function isXhsLowFanHighLike(followers: number | null, likes: number | null): boolean {
  return followers !== null && likes !== null && followers < 5_000 && likes >= 1_000;
}

function uniqueNotes(notes: XhsDiscoveryNoteDto[]) {
  const ids = new Set<string>();
  const urls = new Set<string>();
  return notes.filter((note) => {
    const url = xhsNoteUrlKey(note.url);
    if (ids.has(note.id) || (url && urls.has(url))) return false;
    ids.add(note.id);
    if (url) urls.add(url);
    return true;
  });
}

function searchError(error: unknown): string {
  if (error instanceof ConfigApiError) {
    if (error.status === 401) return "登录已失效，请重新登录后搜索。";
    if (error.status === 402) return "Qovia 余额不足，请检查服务额度。";
    if (error.status === 403) return "搜索授权失败，请检查 Qovia 密钥的小红书读取权限。";
    if (error.status === 422) return "Qovia API Key 无效或已失效，请更新搜索凭据。";
    if (error.status === 429) return "搜索请求过多或服务额度已用完，请稍后重试。";
    if (error.status === 504) return "Qovia 搜索超时，请稍后重试。";
    if (error.status === 400 || error.status === 409) return "请检查搜索关键词和 Qovia 配置。";
  }
  return "暂时无法取得搜索结果，请稍后重试。";
}

export default function XhsDiscoveryPanel({ keyword, category, saving, onKeywordChange, isSaved, onSave }: Props) {
  const [configuration, setConfiguration] = useState<XhsDiscoveryConfigDto>();
  const [configError, setConfigError] = useState("");
  const [configSaving, setConfigSaving] = useState(false);
  const [result, setResult] = useState<(XhsDiscoverySearchDto & { keyword: string }) | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const statusRequest = new AbortController();
    configApi.getXhsDiscoveryConfig(statusRequest.signal).then(setConfiguration).catch(() => {
      if (!statusRequest.signal.aborted) setConfigError("暂时无法读取搜索配置。可以重新保存 Qovia API Key。");
    });
    return () => {
      statusRequest.abort();
      request.current?.abort();
    };
  }, []);

  async function saveConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (configSaving) return;
    const form = event.currentTarget;
    const apiKey = String(new FormData(form).get("apiKey") ?? "").trim();
    if (!apiKey) return;
    setConfigSaving(true);
    setConfigError("");
    try {
      setConfiguration(await configApi.saveXhsDiscoveryConfig(apiKey));
      form.reset();
    } catch (cause) {
      setConfigError(cause instanceof ConfigApiError && cause.status === 400
        ? "请输入 Qovia 控制台生成的 API Key。"
        : "保存失败，请检查 Qovia API Key 和工作区权限。");
    } finally {
      setConfigSaving(false);
    }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = keyword.trim();
    if (!configuration?.configured || !term || request.current) return;
    if (Array.from(term).length > 50) {
      setError("搜索关键词最多 50 个字符。");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setSearching(true);
    setError("");
    try {
      const found = await configApi.searchXhsDiscovery(term, controller.signal);
      setResult({ ...found, notes: uniqueNotes(found.notes), keyword: term });
      setShowAll(false);
    } catch (cause) {
      if (!controller.signal.aborted) setError(searchError(cause));
    } finally {
      request.current = null;
      setSearching(false);
    }
  }

  const matching = result?.notes.filter((note) => isXhsLowFanHighLike(note.followers, note.likes)) ?? [];
  const notes = showAll ? result?.notes ?? [] : matching;
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3" aria-label="关键词搜索">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void search(event)}>
        <label className="min-w-48 flex-1 text-sm font-medium text-slate-800">平台搜索关键词
          <input className={field} maxLength={100} placeholder={category} value={keyword} onChange={(event) => onKeywordChange(event.target.value)} />
        </label>
        <button type="submit" className={primary} disabled={!configuration?.configured || !keyword.trim() || searching || configSaving}>{searching ? "正在搜索…" : "搜索真实笔记"}</button>
        {keyword.trim() && <a className={secondary} target="_blank" rel="noreferrer" href={`https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword.trim())}`}>打开小红书搜索</a>}
      </form>
      <p className="text-sm text-slate-600">每次搜索返回首批笔记。查询笔记和作者粉丝数可能使用多次 Qovia 请求。</p>

      <details className="rounded-lg bg-white p-3" open={!configuration?.configured}>
        <summary className="cursor-pointer text-sm font-medium text-slate-800">Qovia 搜索配置 · {configuration?.configured ? "已配置" : configuration || configError ? "未配置" : "正在读取"}</summary>
        <form autoComplete="off" className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => void saveConfiguration(event)}>
          <label className="min-w-48 flex-1 text-sm font-medium text-slate-800">Qovia API Key
            <input className={field} required name="apiKey" type="password" autoComplete="new-password" aria-describedby="xhs-discovery-secret" maxLength={4096} />
          </label>
          <button type="submit" className={secondary} disabled={configSaving || searching || (!configuration && !configError)}>{configSaving ? "保存中…" : "保存搜索凭据"}</button>
          <p id="xhs-discovery-secret" className="w-full text-sm text-slate-600">凭据由本机服务保管，请使用具备小红书读取权限的密钥。<a className="ml-1 text-sky-800 underline" target="_blank" rel="noreferrer" href="https://www.qovia.ai/zh/console/">Qovia 控制台</a></p>
        </form>
        {configError && <p role="alert" className="mt-2 text-sm text-rose-700">{configError}</p>}
      </details>

      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {result && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-words text-sm text-slate-700" role="status">「{result.keyword}」返回 {result.notes.length} 篇，低粉高赞 {matching.length} 篇。{result.incompleteFollowers > 0 && `有 ${result.incompleteFollowers} 篇粉丝数未知。`}</p>
            <div className="flex flex-wrap gap-2" aria-label="搜索结果范围">
              <button type="button" className={!showAll ? primary : secondary} aria-pressed={!showAll} onClick={() => setShowAll(false)}>低粉高赞</button>
              <button type="button" className={showAll ? primary : secondary} aria-pressed={showAll} onClick={() => setShowAll(true)}>全部结果</button>
            </div>
          </div>
          <p className="text-sm text-slate-600">低粉高赞标准为粉丝少于 5,000、点赞至少 1,000。两项都有数据时才判定。</p>
          {notes.length === 0 ? <p className="text-sm text-slate-600">{result.notes.length ? "当前结果没有符合低粉高赞的笔记。" : "未找到笔记。请尝试更换关键词。"}</p> : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {notes.map((note) => {
                const alreadySaved = isSaved(note);
                const matches = isXhsLowFanHighLike(note.followers, note.likes);
                return (
                  <li key={note.id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 break-words font-semibold text-slate-900">{note.title}</h3>
                      {matches && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-950">低粉高赞</span>}
                      {!matches && (note.followers === null || note.likes === null) && <span className="text-xs text-slate-600">指标待核对</span>}
                    </div>
                    <p className="break-words text-slate-600">{[note.author, note.publishedOn].filter(Boolean).join(" · ")}</p>
                    <dl className="grid grid-cols-2 gap-1">
                      {metricFields.map(([key, label]) => <div className="flex gap-1" key={key}><dt className="text-slate-600">{label}</dt><dd>{note[key] === null ? "未知" : note[key].toLocaleString("zh-CN")}</dd></div>)}
                    </dl>
                    <div className="mt-auto flex flex-wrap gap-2">
                      {xhsNoteUrlKey(note.url) && <a href={note.url} className={secondary} target="_blank" rel="noreferrer">打开笔记</a>}
                      <button type="button" className={secondary} disabled={saving || alreadySaved} onClick={() => void onSave(note)}>{alreadySaved ? "已保存" : "加入候选"}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
