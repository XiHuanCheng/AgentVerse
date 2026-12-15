import { useCallback, useEffect, useRef, useState } from "react";
import { configApi } from "../../lib/config-api/client";
import { useDataTaskIdentity } from "../../workbench/identity";
import { createClientId, deriveSnippetTitle, serverSessionDtoToChatSession, type ChatSession, type WorkspaceConfigItem } from "../../workbench/workspace-state";
import { newGeneralId, restoreLines, runGeneral, type ChatLine, type GeneralOptions, type GeneralImage } from "./general-chat";

type Thread = { image?: GeneralImage; retryImage?: GeneralImage; lines: ChatLine[]; draft: string; runId?: string; error?: string; retry?: string; loading?: boolean; loaded?: boolean; readFailed?: boolean; limited?: boolean };
const empty: Thread = { lines: [], draft: "" };

export function useGeneralChat(en: boolean) {
  const { scopeKey, authHeaders } = useDataTaskIdentity();
  const [id, setId] = useState(newGeneralId);
  const [records, setRecords] = useState<Record<string, Thread>>({});
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessions, setActiveSessions] = useState<Set<string>>(() => new Set());
  const [syncError, setSyncError] = useState(false);
  const pending = useRef(new Map<string, AbortController>());
  const revision = useRef(0);
  const restores = useRef(new Map<string, symbol>());
  const pinsKey = "agentverse:pins:" + scopeKey;
  const [pins, setPins] = useState<string[]>(() => {
    try {
      const keys: unknown = JSON.parse(localStorage.getItem(pinsKey) ?? "[]");
      return Array.isArray(keys) ? keys.filter(s => typeof s === "string") : [];
    } catch { return []; }
  });
  const update = useCallback((key: string, fn: (t: Thread) => Thread) => {
    setRecords(prev => ({ ...prev, [key]: fn(prev[key] ?? empty) }));
  }, []);
  const refresh = useCallback(async () => {
    const seq = ++revision.current;
    try {
      let cursor: string | undefined;
      const saved: ChatSession[] = [];
      const active = new Set<string>();
      do {
        const page = await configApi.listSessions({ limit: 100, kind: "general", cursor });
        if (seq !== revision.current) return;
        for (const item of page.sessions) {
          if (item.sessionKind !== "general") continue;
          if (item.activeRun) active.add(item.id);
          saved.push(serverSessionDtoToChatSession({
            ...item, title: item.title?.trim() || (en ? "New chat" : "新对话"),
          }));
        }
        cursor = page.nextCursor;
      } while (cursor);
      setSessions(current => [...current.filter(s => pending.current.has(s.id) && !saved.some(r => r.id === s.id)), ...saved]);
      setActiveSessions(active);
      setSyncError(false);
    } catch { if (revision.current === seq) setSyncError(true); }
  }, [en]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const tasks = pending.current;
    const reads = restores.current;
    return () => {
      revision.current++;
      tasks.forEach(req => req.abort());
      tasks.clear();
      reads.clear();
    };
  }, []);

  const restore = useCallback(async (key: string) => {
    if (pending.current.has(key)) return;
    const token = Symbol(key);
    restores.current.set(key, token);
    update(key, t => ({ ...t, loading: !t.loaded, error: undefined }));
    try {
      const convo = await configApi.getSessionConversation(key, 200);
      if (convo.sessionKind !== "general") throw new Error("Wrong conversation");
      const lines = restoreLines(convo.messages);
      if (restores.current.get(key) !== token) return;
      setActiveSessions(prev => {
        const next = new Set(prev);
        if (convo.activeRun) next.add(key);
        else next.delete(key);
        return next;
      });
      update(key, t => {
        const names = new Map(t.lines.map(line => [line.id, line.model]));
        return { ...t, lines: lines.map(line => ({ ...line, model: names.get(line.id) })),
          runId: convo.activeRun?.activeRunId, loaded: true, loading: false, readFailed: false, limited: convo.messages.length >= 200 };
      });
    } catch {
      if (restores.current.get(key) !== token) return;
      update(key, t => ({ ...t, loading: false, readFailed: true, runId: undefined, error: en ? "Unable to load conversation" : "对话加载失败" }));
    } finally {
      if (restores.current.get(key) === token) restores.current.delete(key);
    }
  }, [en, update]);

  const thread = records[id] ?? empty;
  useEffect(() => {
    if (thread.runId && !pending.current.has(id)) {
      const timer = window.setTimeout(() => void restore(id), 1800);
      return () => window.clearTimeout(timer);
    }
  }, [id, thread, restore]);

  const start = () => {
    if (!thread.lines.length && !thread.draft && !thread.image && !thread.loading && !thread.runId && !sessions.some(s => s.id === id)) return;
    setId(newGeneralId());
  };
  const open = (key: string) => {
    setId(key);
    if (!records[key]?.retry && !pending.current.has(key)) void restore(key);
  };
  const send = async (model: WorkspaceConfigItem, text = thread.draft, options: GeneralOptions = {}) => {
    text = text.trim();
    if (!text || pending.current.has(id) || thread.runId || thread.loading || thread.readFailed) return;
    const controller = new AbortController();
    restores.current.delete(id);
    pending.current.set(id, controller);
    const runId = createClientId();
    const content = options.image ? (en ? "[Image] " : "[图片] ") + text : text;
    const user: ChatLine = { id: createClientId(), time: new Date().toISOString(), content, role: "user" };
    update(id, t => {
      const retrying = t.retry === text;
      const lastUser = retrying ? t.lines.map(line => line.role).lastIndexOf("user") : -1;
      const lines = lastUser < 0 ? t.lines : t.lines.slice(0, lastUser);
      return { lines: [...lines, user], runId, limited: t.limited, image: retrying ? t.image : undefined, draft: retrying ? t.draft : "", loaded: true };
    });
    setSessions(current => [
      current.find(s => s.id === id) ?? { id, threadId: id, title: deriveSnippetTitle(text), createdAt: Date.now() },
      ...current.filter(s => s.id !== id),
    ]);
    let completed = false;
    try {
      await runGeneral({ threadId: id, runId, user, options, modelId: model.id, auth: authHeaders, signal: controller.signal,
        onDelta(lineId, delta) {
          const time = new Date().toISOString();
          update(id, t => {
            const last = t.lines.at(-1);
            const next: ChatLine = { id: lineId, time, role: "assistant", model: model.name, content: delta };
            const lines = last?.id === lineId ? [...t.lines.slice(0, -1), { ...next, content: last.content + delta }] : [...t.lines, next];
            return { ...t, lines };
          });
        },
      });
      completed = true;
    } catch {
      if (!controller.signal.aborted) update(id, t => ({ ...t, error: en ? "Reply failed. Check your model or retry." : "回复失败，请检查模型连接或重试。", retry: text, retryImage: options.image }));
    } finally {
      if (pending.current.get(id) === controller) {
        pending.current.delete(id);
        update(id, t => ({ ...t, runId: undefined }));
        void refresh();
        if (completed) void restore(id);
      }
    }
  };
  const stop = async () => {
    const { runId } = thread;
    if (!runId) return;
    const controller = pending.current.get(id);
    try {
      await configApi.cancelRun(runId, "user");
      if (pending.current.get(id) !== controller) return;
      controller?.abort();
      restores.current.delete(id);
      update(id, t => t.runId === runId ? { ...t, runId: undefined } : t);
    } catch {
      update(id, t => t.runId === runId ? { ...t, error: en ? "Could not stop. Try again." : "停止失败，请重试。" } : t);
    }
  };
  const change = async (key: string, action: "rename" | "delete" | "pin", title?: string) => {
    if (action === "pin") {
      const next = pins.includes(key) ? pins.filter(k => k !== key) : [key, ...pins];
      setPins(next);
      try { localStorage.setItem(pinsKey, JSON.stringify(next)); } catch { /* Keep in memory. */ }
      return;
    }
    if (records[key]?.runId || activeSessions.has(key)) return;
    if (action === "delete") {
      await configApi.deleteSession(key);
      restores.current.delete(key);
      if (id === key) setId(newGeneralId());
      setRecords(old => { const next = { ...old }; delete next[key]; return next; });
    } else if (title?.trim()) await configApi.patchSessionTitle(key, title.trim(), "general");
    void refresh();
  };
  return { id, thread, sessions, syncError, refresh, pins, start, open, send, stop, change,
    attach: (image?: GeneralImage) => update(id, t => ({ ...t, image })),
    draft: (value: string) => update(id, t => ({ ...t, draft: value })),
    running: (key: string) => Boolean(records[key]?.runId || activeSessions.has(key)),
  };
}
export type GeneralChat = ReturnType<typeof useGeneralChat>;
