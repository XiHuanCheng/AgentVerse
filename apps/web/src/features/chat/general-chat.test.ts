import { afterEach, describe, expect, it, vi } from "vitest";
import { newGeneralId, restoreLines, runGeneral } from "./general-chat";

const input = () => ({
  threadId: newGeneralId(), runId: "run-17", modelId: "workspace-model",
  auth: { "X-CSRF-Token": "test-token" },
  user: { id: "q-8", role: "user" as const, content: "翻译邮件", time: "2026-12-13T02:00:00Z" },
  signal: new AbortController().signal,
  onDelta: vi.fn(),
});

const event = (value: object) => "data: " + JSON.stringify(value) + "\r\n\r\n";
const finish = event({ type: "RUN_FINISHED" });

function serve(response: Response) {
  const fetchStub = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchStub);
  return fetchStub;
}

afterEach(() => vi.unstubAllGlobals());

describe("general conversation transport", () => {
  it.each(["standard", "standard-qwen", "advanced", "fast"] as const)("pins %s in the outgoing request", async modelRoute => {
    const stub = serve(new Response(finish));
    await runGeneral({ ...input(), options: { modelRoute } });
    const request = JSON.parse(String(stub.mock.calls[0][1]?.body));
    expect(request.body.forwardedProps.run_config).toMatchObject({ modelRoute, activeLlmProfileId: "workspace-model" });
  });

  it("sends just the current question and model, explicitly excluding DataLab capabilities", async () => {
    const chat = input();
    const fetchStub = serve(new Response(finish));
    await runGeneral(chat);
    expect(chat.threadId).toMatch(/^av-general-.+/);
    expect(chat.threadId).not.toBe(newGeneralId());
    expect(fetchStub).toHaveBeenCalledTimes(1);
    const [url, init] = fetchStub.mock.calls[0];
    expect(url).toBe("/api/copilotkit");
    expect(init?.method).toBe("POST");
    expect(init?.signal).toBe(chat.signal);
    expect(init?.headers).toMatchObject({ Accept: "text/event-stream", ...chat.auth });
    const request = JSON.parse(String(init?.body));
    expect(request).toMatchObject({ method: "agent/run", params: { agentId: "dataFoundry" } });
    expect(request.body).toEqual({
      threadId: chat.threadId, runId: "run-17", tools: [], state: {}, context: [],
      messages: [{ id: "q-8", role: "user", content: "翻译邮件" }],
      forwardedProps: { run_config: {
        sessionKind: "general", activeLlmProfileId: "workspace-model", protocol: { id: "general-task", version: "1" },
        enabledDatasourceIds: [], enabledKnowledgeIds: [], enabledSkillIds: [], enabledMcpServerIds: [],
      } },
    });
  });

  it("sends effort and a single image without leaking its local name", async () => {
    const stub = serve(new Response(finish));
    const image = { name: "private.png", mimeType: "image/png", data: "YWJj" };
    await runGeneral({ ...input(), options: { reasoningEffort:"max", image } });
    const request = JSON.parse(String(stub.mock.calls[0][1]?.body));
    expect(request.body.forwardedProps.run_config.reasoningEffort).toBe("max");
    expect(request.body.messages[0].content[1]).toEqual({type:"binary",mimeType:"image/png",data:"YWJj"});
    expect(JSON.stringify(request)).not.toContain("private.png");
  });

  it("decodes split UTF-8 and SSE frames, suppresses non-text events and stops at RUN_FINISHED", async () => {
    const chat = input();
    const bytes = new TextEncoder().encode([
      ": ping\r\n\r\n",
      event({ type: "RUN_STARTED" }),
      event({ type: "TEXT_MESSAGE_START", messageId: "first" }),
      event({ type: "TEXT_MESSAGE_CONTENT", delta: "你好🌏" }),
      event({ type: "REASONING_MESSAGE_CONTENT", delta: "hidden" }),
      event({ type: "TOOL_CALL_ARGS", delta: "not an answer" }),
      event({ type: "TEXT_MESSAGE_CONTENT", delta: 23 }),
      event({ type: "TEXT_MESSAGE_CONTENT", delta: "，世界" }),
      event({ type: "TEXT_MESSAGE_CONTENT", messageId: "second", delta: "次の質問" }),
      finish,
      event({ type: "TEXT_MESSAGE_CONTENT", delta: "late" }),
    ].join(""));
    const cancel = vi.fn();
    serve(new Response(new ReadableStream({
      start(controller) {
        for (let offset = 0; offset < bytes.length; offset += 3) {
          controller.enqueue(bytes.slice(offset, offset + 3));
        }
        // The socket is deliberately not closed. The terminal event must release the reader.
      },
      cancel,
    })));
    await runGeneral(chat);
    expect(chat.onDelta.mock.calls).toEqual([
      ["first", "你好🌏"], ["first", "，世界"], ["second", "次の質問"],
    ]);
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  });

  it.each([
    ["server error", 503, "private diagnostic", "HTTP 503"],
    ["no body", 204, null, "HTTP 204"],
    ["network EOF", 200, event({ type: "RUN_STARTED" }), "Stream interrupted"],
    ["premature sentinel", 200, "data: [DONE]\n\n", "Stream interrupted"],
    ["agent error", 200, event({ type: "RUN_ERROR", message: "Model unavailable" }) + finish, "Model unavailable"],
    ["no error details", 200, event({ type: "RUN_ERROR" }), "Run failed"],
  ] as const)("rejects %s without reporting success", async (_, status, body, error) => {
    const chat = input();
    serve(new Response(body, { status }));
    await expect(runGeneral(chat)).rejects.toThrow(error);
    expect(chat.onDelta).not.toHaveBeenCalled();
  });

  it("does not merge a malformed event into the preceding answer", async () => {
    const chat = input();
    serve(new Response(event({ type: "TEXT_MESSAGE_CONTENT", delta: "partial" }) + "data: {broken\n\n" + finish));
    await expect(runGeneral(chat)).rejects.toThrow();
    expect(chat.onDelta.mock.calls).toEqual([["run-17", "partial"]]);
  });

  it("restores stable feedback identifiers and timestamps while excluding empty messages", () => {
    const at = "2026-12-13T02:00:00Z";
    const message = { runId: "r", createdAt: at, role: "assistant" as const, source: "agent" as const };
    expect(restoreLines([
      { ...message, position: 1, id: "local", contentText: "hello", role: "user", source: "client" },
      { ...message, position: 2, id: "blank", contentText: "  \n" },
      { ...message, position: 3, id: "db", messageId: "assistant-3", contentText: "  indented\ntext" },
    ])).toEqual([
      { id: "local", time: at, role: "user", content: "hello" },
      { id: "assistant-3", time: at, role: "assistant", content: "  indented\ntext" },
    ]);
  });

  it("restores only visible text parts, never the combined reasoning transcript", () => {
    const message = {
      runId: "r", createdAt: "2026-12-13T02:00:00Z", role: "assistant" as const,
      source: "agent" as const, contentText: "private reasoning and final answer",
    };
    const reasoning = { type: "reasoning" as const, text: "private reasoning" };
    const lines = restoreLines([
      { ...message, position: 1, id: "hidden", contentParts: [reasoning] },
      { ...message, position: 2, id: "mixed", contentParts: [
        reasoning, { type: "text", text: "Hello " }, reasoning, { type: "text", text: "world!" },
      ] },
      { ...message, position: 3, id: "legacy", contentParts: [], contentText: "Legacy text" },
    ]);
    expect(lines.map(l => [l.id, l.content])).toEqual([["mixed", "Hello world!"], ["legacy", "Legacy text"]]);
  });

  it("forwards opt-in knowledge base IDs on text turns, disables them on image turns, and emits tool & memory events", async () => {
    const onToolActivity = vi.fn();
    const onMemoryExtracted = vi.fn();
    const streamBody = [
      event({ type: "RUN_STARTED" }),
      event({ type: "TOOL_CALL_START", toolCallId: "tc-1", toolCallName: "retrieve_knowledge" }),
      event({ type: "TOOL_CALL_ARGS", toolCallId: "tc-1", delta: "{\"collection_id\":\"kb-1\"," }),
      event({ type: "TOOL_CALL_ARGS", toolCallId: "tc-1", delta: "\"query\":\"退货政策\"}" }),
      event({ type: "TOOL_CALL_RESULT", toolCallId: "tc-1", content: JSON.stringify({ chunks: [{ id: "c1" }, { id: "c2" }] }) }),
      event({ type: "TEXT_MESSAGE_START", messageId: "ans-1" }),
      event({ type: "TEXT_MESSAGE_CONTENT", messageId: "ans-1", delta: "根据知识库退货政策…" }),
      event({ type: "CUSTOM", name: "memory.long-term.extracted", value: { count: 2, memory_ids: ["m1", "m2"] } }),
      finish,
    ].join("");
    const stub = serve(new Response(streamBody));
    await runGeneral({
      ...input(),
      options: { enabledKnowledgeIds: ["kb-1"] },
      onToolActivity,
      onMemoryExtracted,
    });
    const reqBody = JSON.parse(String(stub.mock.calls[0][1]?.body));
    expect(reqBody.body.forwardedProps.run_config.enabledKnowledgeIds).toEqual(["kb-1"]);
    expect(onToolActivity).toHaveBeenLastCalledWith({
      toolCallId: "tc-1",
      toolName: "retrieve_knowledge",
      status: "completed",
      collectionId: "kb-1",
      query: "退货政策",
      chunkCount: 2,
    });
    expect(onMemoryExtracted).toHaveBeenCalledWith(2);

    // Image turn automatically suppresses enabledKnowledgeIds
    const stubImg = serve(new Response(finish));
    await runGeneral({
      ...input(),
      options: { enabledKnowledgeIds: ["kb-1"], image: { name: "a.png", mimeType: "image/png", data: "YWJj" } },
    });
    const imgReqBody = JSON.parse(String(stubImg.mock.calls[0][1]?.body));
    expect(imgReqBody.body.forwardedProps.run_config.enabledKnowledgeIds).toEqual([]);
  });
});
