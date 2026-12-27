import { describe, expect, it } from "vitest";
import { createInitialLiveRun, reduceLiveRunEvent, type LiveRun } from "../live-run-state";
import { activityLines, buildTurnActivity, groupResolvedChecks, separateAnswer, visibleAssistantText, type ActivityCall } from "../turn-activity";

const user = { id: "u", role: "user", content: "What changed?" };
const query = { id: "q", role: "assistant", content: "Looking up conversion.",
  toolCalls: [{ id: "sql", function: { name: "run_sql_readonly" } }] };
const answer = { id: "a", role: "assistant", content: "Orders fell." };
const live: LiveRun = {
  ...createInitialLiveRun(), runStartedAt: 1_000, runStatus: "running",
  toolCalls: [
    { id: "sql", name: "run_sql_readonly", status: "success", result: '{"row_count":30}' },
    { id: "cli", name: "run_data_command", status: "running" },
  ],
};

describe("per-turn activity", () => {
  it("keeps evidence retries available and never folds unresolved checks or unrelated queries", () => {
    const action = (id: string, status: ActivityCall["status"], name = "analysis_requirements_commit") =>
      ({ kind: "action" as const, call: { name, status, id }, details: [] });
    const checks = [
      action("a", "failed"),
      { kind: "note" as const, text: "重新核对依据。" },
      action("b", "failed"),
    ];
    const queryLine = action("query", "success", "run_sql_readonly");
    const fixed = action("c", "success");
    const note = { kind: "note" as const, text: "现在撰写复盘。" };
    expect(groupResolvedChecks(checks)).toEqual(checks);
    expect(groupResolvedChecks([...checks, queryLine, fixed])).toEqual([...checks, queryLine, fixed]);
    expect(groupResolvedChecks([queryLine, ...checks, fixed, note, action("write", "success", "write_file")]))
      .toEqual([queryLine, { kind: "checks", id: "a", failures: 2, steps: [...checks, fixed] },
        note, action("write", "success", "write_file")]);
  });

  it("interleaves public updates with the correct actions even before the chat SDK attaches tool calls", () => {
    let run = reduceLiveRunEvent(createInitialLiveRun(), { type: "RUN_STARTED", runId: "demo" });
    const first = { role: "assistant", id: "first", content: "先查两周订单。" };
    const next = { role: "assistant", id: "next", content: [
      { type: "reasoning", text: "private" }, { type: "text", text: "订单少了 56 单，再复核转化。" },
    ] };
    const start = (id: string, parent: string, tool: string) => {
      run = reduceLiveRunEvent(run, { type: "TOOL_CALL_START", toolCallId: id, parentMessageId: parent, toolCallName: tool });
    };
    start("a", "first", "run_sql_readonly");
    const preview = buildTurnActivity(user.id, [user, first], run, null, true)!;
    expect(preview).toMatchObject({ answering: false, isLatest: true });
    expect(activityLines(preview.items)).toMatchObject([
      { kind: "note", text: first.content }, { kind: "action", call: { id: "a", status: "running" } },
    ]);
    run = reduceLiveRunEvent(run, { type: "TOOL_CALL_RESULT", toolCallId: "a", content: '{"row_count":2}' });
    start("b", "next", "run_data_command");
    const active = buildTurnActivity(user.id, [user, first, next], run, null, true)!;
    const lines = activityLines(active.items);
    expect(lines).toMatchObject([
      { kind: "note", text: first.content }, { kind: "action", call: { id: "a", rows: 2 } },
      { kind: "note", text: next.content[1]!.text }, { kind: "action", call: { id: "b" } },
    ]);
    const restored = buildTurnActivity(user.id, [user, first, next, answer], null, {
      sessionId: "s", runEventRefs: [], messages: [{ id: "u", role: "user", runId: "demo", source: "client",
        contentText: user.content, createdAt: "2026-12-13T12:00:00Z", position: 1 }],
      toolCalls: [
        { runId: "demo", toolCallId: "a", parentMessageId: "first", toolName: "run_sql_readonly", status: "completed", result: { row_count: 2 } },
        { runId: "demo", toolCallId: "b", parentMessageId: "next", toolName: "run_data_command", status: "completed" },
      ],
    }, false)!;
    expect(activityLines(restored.items).map(line => line.kind === "action" ? line.call.id : line.text))
      .toEqual([first.content, "a", next.content[1]!.text, "b"]);
  });

  it("keeps technical notes, commands and receipts behind actions without inventing progress", () => {
    const receipt = "报告已保存为 review.md。";
    const lines = activityLines([
      { kind: "note", text: "核对商品范围。" },
      { kind: "note", text: "SELECT * FROM orders" },
      { kind: "tools", calls: [
        { id: "1", name: "run_sql_readonly", status: "success" },
        { id: "2", name: "run_sql_readonly", status: "success" },
      ] },
      { kind: "note", text: "只涉及这款商品，开始更新复盘。" },
      { kind: "tools", calls: [{ id: "3", name: "write_file", status: "success" }] },
      { kind: "note", text: "游戏规则要求以 task_check 收尾。" },
      { kind: "note", text: receipt },
    ]);
    expect(lines.map(line => line.kind === "note" ? line.text : line.call.id))
      .toEqual(["核对商品范围。", "1", "2", "只涉及这款商品，开始更新复盘。", "3"]);
    expect(lines[1]).toMatchObject({ details: ["SELECT * FROM orders"] });
    expect(lines.at(-1)).toMatchObject({ details: [receipt, "游戏规则要求以 task_check 收尾。"] });
  });

  it("shows the real elapsed source before the first token, then reconciles partial messages and tool events", () => {
    const empty = buildTurnActivity(user.id, [user], { ...live, toolCalls: [] }, null, true);
    expect(empty).toMatchObject({ startedAt: 1000, status: "running", items: [] });
    const data = buildTurnActivity(user.id, [user, query], live, null, true);
    expect(data?.items).toEqual([
      { kind: "note", text: query.content },
      { kind: "tools", calls: [{ id: "sql", name: "run_sql_readonly", status: "success", rows: 30 }] },
      { kind: "tools", calls: [{ id: "cli", name: "run_data_command", status: "running" }] },
    ]);
  });

  it("keeps fragmented SQL in the right row when arguments arrive before message hydration", () => {
    let run = reduceLiveRunEvent(createInitialLiveRun(), { type: "RUN_STARTED", runId: "r" });
    const event = (type: string, toolCallId: string, fields: Record<string, unknown>) => {
      run = reduceLiveRunEvent(run, { type, toolCallId, ...fields });
    };
    event("TOOL_CALL_START", "a", { toolCallName: "run_sql_readonly" });
    event("TOOL_CALL_ARGS", "a", { delta: '{"sql":"SELECT ' });
    event("TOOL_CALL_START", "b", { toolCallName: "run_data_command" });
    event("TOOL_CALL_ARGS", "b", { delta: '{"command":"change 4 7"}' });
    event("TOOL_CALL_ARGS", "a", { delta: 'orders FROM weekly"}' });
    event("TOOL_CALL_RESULT", "a", { content: '{"row_count":2}' });
    const view = buildTurnActivity(user.id, [user], run, null, true);
    expect(view?.items).toMatchObject([
      { calls: [{ command: "SELECT orders FROM weekly", rows: 2 }] },
      { calls: [{ command: "change 4 7", status: "running" }] },
    ]);
  });

  it("enriches each restored call once and never counts overwritten lines as additions", () => {
    const runId = "r";
    const saved = {
      sessionId: "s", runEventRefs: [],
      messages: [{ id: user.id, runId, role: "user" as const, source: "client" as const,
        contentText: user.content, createdAt: "2026-12-13T12:00:00Z", position: 1 }],
      toolCalls: [
        { runId, toolCallId: "sql", name: "run_sql_readonly", status: "completed" as const,
          args: { sql: "SELECT 1" }, result: { row_count: 1 } },
        { runId, toolCallId: "wf", name: "write_file", status: "completed" as const,
          args: { path: "reports/review.md", overwrite: true, writtenLineCount: 28 }, result: "Wrote 122 bytes to reports/review.md" },
      ],
    };
    const view = buildTurnActivity(user.id, [user, query, answer], null, saved, false);
    expect(view?.items).toEqual([
      { kind: "note", text: query.content },
      { kind: "tools", calls: [{ id: "sql", name: "run_sql_readonly", status: "success", command: "SELECT 1", rows: 1 }] },
      { kind: "tools", calls: [{ id: "wf", name: "write_file", status: "success", file: "review.md", lines: 28 }] },
    ]);
  });

  it("uses the command result even when the streamed arguments have not been restored", () => {
    const result = JSON.stringify({ command: "compare 87 1975 31 2557", actualOrderChange: -56 });
    const view = buildTurnActivity(user.id, [user, query, answer], {
      ...live, runStatus: "completed", runFinishedAt: 19_000,
      toolCalls: [live.toolCalls[0]!, { ...live.toolCalls[1]!, status: "success", result }],
    }, null, false);
    expect(view?.items.at(-1)).toMatchObject({ calls: [{ command: "compare 87 1975 31 2557", orderChange: -56 }] });
    expect(view?.finishedAt).toBe(19_000);
    expect(JSON.stringify(view?.items)).not.toContain(answer.content);
  });

  it("restores a long turn, keeps failures separate and resumes after a command without leaking the next run", () => {
    const runId = "review";
    const createdAt = "2026-12-13T12:00:00Z";
    const queryCalls = Array.from({ length: 51 }, (_, i) => ({
      runId, toolCallId: "query-" + i, status: "completed" as const,
      toolName: "run_sql_readonly", result: { row_count: 2 },
    }));
    const turn = buildTurnActivity(user.id, [user, answer, { ...user, id: "follow-up" }], null, {
      sessionId: "demo", runEventRefs: [],
      messages: [{ id: "row", messageId: user.id, role: "user", source: "client", runId, contentText: user.content, createdAt, position: 1 }],
      checkpoints: [{ runId, startedAt: createdAt, finishedAt: "2026-12-13T12:01:07Z", status: "completed" }],
      toolCalls: [
        ...queryCalls,
        { runId, toolCallId: "verify", status: "completed", toolName: "run_data_command",
          args: { command: "compare 87 1975 31 2557" }, result: { ok: true, actualOrderChange: -56 } },
        { runId, toolCallId: "write", status: "failed", toolName: "write_file" },
        { ...queryCalls[0]!, toolCallId: "check" },
        { runId, toolCallId: "retry", status: "completed", toolName: "write_file",
          args: { path: "reports/复盘.md" }, result: { ok: true } },
        { ...queryCalls[0]!, toolCallId: "later", runId: "another-run" },
      ],
    }, false);
    expect(turn?.status).toBe("completed");
    expect(turn!.finishedAt! - turn!.startedAt!).toBe(67_000);
    expect(turn?.items.map(item => item.kind === "tools" ? item.calls.length : 0)).toEqual([51, 1, 1, 1, 1]);
    expect(turn?.items[1]).toMatchObject({ calls: [{ command: "compare 87 1975 31 2557", orderChange: -56 }] });
    expect(turn?.items[2]).toMatchObject({ calls: [{ status: "failed" }] });
    expect(turn?.items[4]).toMatchObject({ calls: [{ file: "复盘.md", status: "success" }] });
  });

  it("does not mix time or tools across turns or display an earlier result on a blank follow-up", () => {
    const second = { ...user, id: "next" };
    const messages = [user, query, answer, second];
    const events: LiveRun = {
      ...live, runHistory: [{ startedAt: 5, finishedAt: 87, status: "completed", toolCallEndIndex: 1, auditEndIndex: 0 }],
    };
    expect(buildTurnActivity(user.id, messages, events, null, true)).toMatchObject({ status: "completed", startedAt: 5, finishedAt: 87 });
    expect(buildTurnActivity(second.id, messages, events, null, true)?.items).toHaveLength(1);
    expect(buildTurnActivity(second.id, messages, { ...events, runStatus: "completed" }, null, false)).toBeNull();
  });

  it("moves a report receipt next to the file operation without hiding a standalone export or a business reference", () => {
    const receipt = "报告已保存为 `这款地垫_两周复盘报告.md`。";
    const business = "先改 Ploy Home 的视频。这条实际少了 56 单。";
    for (const separator of ["\n\n", "_\n", ""]) {
      expect(separateAnswer(receipt + separator + business)).toEqual({ notes: [receipt], answer: business });
    }
    expect(separateAnswer(receipt)).toEqual({ notes: [], answer: receipt });
    expect(separateAnswer("报告已更新完成。\n" + business)).toEqual({ notes: ["报告已更新完成。"], answer: business });
    expect(separateAnswer("报告已更新完成。").answer).toBe("报告已更新完成。");
    const edit = "报告已改好：两周对比改成三列窄表，保留七天复验。";
    expect(separateAnswer(edit + "\n\n" + business)).toEqual({ notes: [edit], answer: business });
    const finding = "报告已更新：订单少了 56 单。\n今天先查支付。";
    expect(separateAnswer(finding).answer).toBe(finding);
    expect(separateAnswer("Report saved as review.md. Fix the checkout.").answer).toBe("Fix the checkout.");
    const link = "详见 [地垫报告](review.md)。";
    expect(separateAnswer(link).answer).toBe(link);
    const report = { ...answer, content: receipt + "\n" + business };
    const view = buildTurnActivity(user.id, [user, query, report], null, null, false);
    expect(view?.items.at(-1)).toEqual({ kind: "note", text: receipt });
  });

  it("keeps activity notes out of the reply and copy text, preserving actual answers and code", () => {
    const text = "游戏规则要求以 task_check 收尾，但我没有该工具。先改这条视频。";
    expect(separateAnswer(text)).toEqual({ notes: ["游戏规则要求以 task_check 收尾，但我没有该工具。"], answer: "先改这条视频。" });
    const code = "~~~\n正在运行 SQL。\n~~~\nThe SQL query failed. I need a new column.";
    expect(separateAnswer(code).answer).toBe(code);
    const visible = visibleAssistantText([{ type: "reasoning", text: "private" }, { type: "text", text: "public" }]);
    expect(visible).toBe("public");
    expect(visibleAssistantText("<think>private</think>public")).toBe("public");
  });
});
