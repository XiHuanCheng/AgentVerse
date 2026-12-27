/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configApi } from "../../lib/config-api/client";
import type { SessionConversationDto, SessionKind, SessionListResponseDto } from "../../lib/config-api/types";
import * as transport from "./general-chat";
import { useGeneralChat, type GeneralChat } from "./use-general-chat";

const identity = vi.hoisted(() => ({ scopeKey: "alice", authHeaders: { "X-CSRF-Token": "alice-test" } }));
vi.mock("../../workbench/identity", () => ({ useDataTaskIdentity: () => identity }));

const model = { id: "model-1", name: "Workspace model", description: "", enabled: true };
const session = (id: string, sessionKind?: SessionKind) => ({ id, threadId: id, sessionKind, title: id });
function conversation(id: string, contentText: string, sessionKind: SessionKind = "general"): SessionConversationDto {
  return {
    sessionId: id, sessionKind, runEventRefs: [], toolCalls: [],
    messages: [{
      id: "stored-1", messageId: "answer-1", runId: "run-1", position: 2,
      source: "agent", role: "assistant", createdAt: "2026-12-13T02:00:00Z", contentText,
    }],
  };
}

function deferred<T>() {
  let resolve!: (result: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { resolve, reject, promise };
}

let chat: GeneralChat;
let root: Root;
function Harness() {
  chat = useGeneralChat(false);
  return null;
}

async function mount(user = "alice") {
  identity.scopeKey = user;
  // DataTaskWorkspace remounts the shell when its identity scope changes.
  await act(async () => root.render(createElement(Harness, { key: user })));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected network access")));
  vi.spyOn(configApi, "listSessions").mockResolvedValue({ sessions: [] });
  root = createRoot(document.createElement("div"));
});

afterEach(async () => {
  await act(async () => root.unmount());
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("AgentVerse conversation isolation", () => {
  it("loads all pages and excludes legacy DataLab rows even if their IDs start with av-general-", async () => {
    vi.mocked(configApi.listSessions)
      .mockResolvedValueOnce({
        sessions: [session("av-general-legacy", "datalab"), session("av-general-a", "general")],
        nextCursor: "cursor-2",
      })
      .mockResolvedValueOnce({ sessions: [session("unknown"), session("av-general-b", "general")] });
    await mount();
    expect(configApi.listSessions).toHaveBeenNthCalledWith(2, expect.objectContaining({ kind: "general", cursor: "cursor-2" }));
    expect(chat.sessions.map(s => s.id)).toEqual(["av-general-a", "av-general-b"]);
  });

  it("ignores an older list request that resolves after a manual refresh", async () => {
    const older = deferred<SessionListResponseDto>();
    vi.mocked(configApi.listSessions)
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce({ sessions: [session("new", "general")] });
    await mount();
    await act(() => chat.refresh());
    await act(async () => older.resolve({ sessions: [session("old", "general")], nextCursor: "obsolete" }));
    expect(chat.sessions.map(s => s.id)).toEqual(["new"]);
    expect(configApi.listSessions).toHaveBeenCalledTimes(2);
  });

  it("rejects DataLab details and keeps drafts and late responses bound to the original thread", async () => {
    const slow = deferred<SessionConversationDto>();
    vi.spyOn(configApi, "getSessionConversation")
      .mockResolvedValueOnce(conversation("shop", "private report", "datalab"))
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(conversation("other", "other answer"));
    await mount();
    await act(async () => chat.open("shop"));
    expect(chat.thread.error).toBeTruthy();
    expect(chat.thread.lines).toEqual([]);
    await act(async () => chat.open("slow"));
    act(() => chat.draft("unsent"));
    await act(async () => chat.open("other"));
    await act(async () => slow.resolve(conversation("slow", "late answer")));
    expect(chat.thread.lines.map(l => l.content)).toEqual(["other answer"]);
    expect(chat.thread.draft).toBe("");
    vi.mocked(configApi.getSessionConversation).mockResolvedValueOnce(conversation("slow", "late answer"));
    await act(async () => chat.open("slow"));
    expect(chat.thread.draft).toBe("unsent");
    expect(chat.thread.lines.map(l => l.content)).toEqual(["late answer"]);
  });

  it("does not overwrite a newer answer when the first read of the same conversation returns last", async () => {
    const older = deferred<SessionConversationDto>();
    vi.spyOn(configApi, "getSessionConversation")
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce(conversation("same", "latest"));
    await mount();
    act(() => chat.open("same"));
    await act(async () => chat.open("same"));
    expect(chat.thread.lines[0].content).toBe("latest");
    await act(async () => older.resolve(conversation("same", "stale")));
    expect(chat.thread.lines[0].content).toBe("latest");
  });

  it("ignores a late failed restore after a new request starts on the same thread", async () => {
    const stale = deferred<SessionConversationDto>();
    const task = deferred<void>();
    vi.spyOn(configApi, "listSessions").mockResolvedValue({ sessions: [
      { ...session("same", "general"), lastMessageAt: "2021-01-01T00:00:00Z" },
    ] });
    const run = vi.spyOn(transport, "runGeneral").mockReturnValue(task.promise);
    vi.spyOn(configApi, "getSessionConversation")
      .mockResolvedValueOnce(conversation("same", "prior"))
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(conversation("same", "persisted answer"));
    await mount();
    await act(async () => chat.open("same"));
    act(() => chat.open("same"));
    let sending!: Promise<void>;
    act(() => { sending = chat.send(model, "new question"); });
    expect(chat.sessions[0].lastMessageAt).toBe(Date.parse(chat.thread.lines.at(-1)!.time));
    const request = run.mock.calls[0][0];
    act(() => request.onDelta("answer-1", "still streaming"));
    await act(async () => stale.reject(new Error("stale read")));
    expect(chat.thread.runId).toBe(request.runId);
    expect(chat.thread.error).toBeUndefined();
    expect(chat.thread.lines.at(-1)?.content).toBe("still streaming");
    await act(async () => { task.resolve(); await sending; });
    expect(chat.thread.lines.at(-1)).toMatchObject({ content: "persisted answer", model: model.name });
  });

  it.each(["success", "error"])("isolates a delayed cancel %s from the next run", async outcome => {
    const cancel = deferred<Awaited<ReturnType<typeof configApi.cancelRun>>>();
    const first = deferred<void>();
    const second = deferred<void>();
    vi.spyOn(configApi, "cancelRun").mockReturnValue(cancel.promise);
    vi.spyOn(configApi, "getSessionConversation").mockImplementation(async id => conversation(id, "done"));
    const run = vi.spyOn(transport, "runGeneral")
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await mount();
    let sending!: Promise<void>;
    act(() => { sending = chat.send(model, "first"); });
    const stopping = chat.stop();
    await act(async () => { first.resolve(); await sending; });
    act(() => { sending = chat.send(model, "second"); });
    const current = run.mock.calls[1][0];
    await act(async () => {
      if (outcome === "error") cancel.reject(new Error("already finished"));
      else cancel.resolve({ canceled: true, runId: run.mock.calls[0][0].runId });
      await stopping;
    });
    expect(current.signal.aborted).toBe(false);
    expect(chat.thread.runId).toBe(current.runId);
    expect(chat.thread.error).toBeUndefined();
    await act(async () => { second.resolve(); await sending; });
  });

  it("keeps pins per identity and aborts the old account's pending streams on sign-out", async () => {
    const task = deferred<void>();
    const run = vi.spyOn(transport, "runGeneral").mockReturnValue(task.promise);
    await mount();
    await act(() => chat.change("a", "pin"));
    let sending!: Promise<void>;
    act(() => { sending = chat.send(model, "old account"); });
    const request = run.mock.calls[0][0];
    expect(request.signal.aborted).toBe(false);
    await mount("bob");
    expect(request.signal.aborted).toBe(true);
    expect(chat.pins).toEqual([]);
    await act(() => chat.change("b", "pin"));
    await act(async () => { task.resolve(); await sending; });
    expect(chat.pins).toEqual(["b"]);
    expect(chat.thread.lines).toEqual([]);
    expect(configApi.listSessions).toHaveBeenCalledTimes(2);
    await mount("alice");
    expect(chat.pins).toEqual(["a"]);
  });

  it("deduplicates concurrent sends, combines deltas, and cancels only the active run", async () => {
    const run = vi.spyOn(transport, "runGeneral").mockImplementation(({ signal }) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))));
    const cancel = vi.spyOn(configApi, "cancelRun").mockImplementation(async runId => ({ runId, canceled: true }));
    const remove = vi.spyOn(configApi, "deleteSession");
    await mount();
    const first = chat.id;
    let sending!: Promise<void>;
    act(() => {
      sending = chat.send(model, "  hello  ");
      void chat.send(model, "duplicate");
    });
    expect(run).toHaveBeenCalledTimes(1);
    const request = run.mock.calls[0][0];
    expect(request).toMatchObject({ threadId: first, modelId: model.id, auth: identity.authHeaders, user: { content: "hello" } });
    await act(() => chat.change(first, "delete"));
    expect(remove).not.toHaveBeenCalled();
    act(() => chat.start());
    expect(chat.id).not.toBe(first);
    act(() => {
      request.onDelta("a", "hello");
      request.onDelta("a", " again");
    });
    expect(chat.thread.lines).toEqual([]);
    act(() => chat.open(first));
    expect(chat.thread.lines.map(l => l.content)).toEqual(["hello", "hello again"]);
    await act(async () => { await chat.stop(); await sending; });
    expect(cancel).toHaveBeenCalledWith(request.runId, "user");
    expect(request.signal.aborted).toBe(true);
    expect(chat.thread.runId).toBeUndefined();
    expect(chat.thread.error).toBeUndefined();
  });

  it("offers retry on a failed run and replaces partial output with the server's stable reply", async () => {
    const retry = deferred<void>();
    const run = vi.spyOn(transport, "runGeneral")
      .mockImplementationOnce(async input => {
        input.onDelta("failed", "discarded partial");
        throw new Error("private provider detail");
      })
      .mockImplementationOnce(input => {
        input.onDelta("temp", "draft");
        return retry.promise;
      });
    const saved = vi.spyOn(configApi, "getSessionConversation")
      .mockImplementation(async key => conversation(key, "saved answer"));
    await mount();
    await act(() => chat.send(model, "please retry"));
    expect(chat.thread.error).toBeTruthy();
    expect(chat.thread.error).not.toContain("private provider detail");
    expect(chat.thread.retry).toBe("please retry");
    expect(saved).not.toHaveBeenCalled();
    act(() => chat.draft("unsent next question"));
    let sending!: Promise<void>;
    act(() => { sending = chat.send(model, chat.thread.retry); });
    expect(chat.thread.lines.map(l => l.content)).toEqual(["please retry", "draft"]);
    expect(chat.thread.draft).toBe("unsent next question");
    await act(async () => { retry.resolve(); await sending; });
    expect(run).toHaveBeenCalledTimes(2);
    expect(saved).toHaveBeenCalledWith(chat.id, 200);
    expect(chat.thread.error).toBeUndefined();
    expect(chat.thread.lines.at(-1)).toMatchObject({ id: "answer-1", content: "saved answer" });
  });
});
