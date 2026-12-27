import type { RunEventRecord } from "@datafoundry/metadata";
import { describe, expect, it } from "vitest";
import { toolCallPairDtos } from "./config-api.js";

type CallEvent = { type: string; toolCallId: string } & Record<string, unknown>;
const events = (...entries: CallEvent[]): RunEventRecord[] => entries.map((entry, index) => ({
  id: String(index), run_id: "run", session_id: "session", user_id: "user",
  event_type: entry.type as RunEventRecord["event_type"],
  seq: index + 1, payload_json: JSON.stringify(entry), created_at: "2026-01-01T00:00:00Z"
}));
const start = (toolCallId: string, toolCallName: string) => ({ type: "TOOL_CALL_START", toolCallId, toolCallName });
const args = (toolCallId: string, delta: string) => ({ type: "TOOL_CALL_ARGS", toolCallId, delta });
const result = (toolCallId: string, content: unknown) => ({ type: "TOOL_CALL_RESULT", toolCallId, content });
const replay = (...entries: CallEvent[]) => toolCallPairDtos("run", events(...entries));

describe("conversation activity restoration", () => {
  it("pairs interleaved fragments with their own commands, table names, SQL and results", () => {
    const calls = replay(
      start("query", "run_sql_readonly"), args("query", '{"sql":"SELECT '),
      start("cli", "run_data_command"), args("cli", '{"command":"compare 87 19'),
      args("query", 'COUNT(*) FROM assets","schema_id":"private"}'),
      { type: "TOOL_CALL_END", toolCallId: "query" },
      result("query", '{"row_count":1}'), args("cli", '75 31 2557"}'), result("cli", { ok: true }),
      start("schema", "inspect_schema"), args("schema", '{"table_names":["assets","products"]}'),
      start("preview", "preview_table"), args("preview", '{"table":"creators","schema_id":"not needed"}')
    );
    expect(calls.map(call => call.args)).toEqual([
      { sql: "SELECT COUNT(*) FROM assets" }, { command: "compare 87 1975 31 2557" },
      { table_names: ["assets", "products"] }, { table: "creators" }
    ]);
    expect(calls[0]).toMatchObject({ status: "completed", callEventSeq: 1, endEventSeq: 6, resultEventSeq: 7 });
  });

  it("recovers only file paths and successful output length without claiming a diff", () => {
    const calls = replay(
      start("a", "write_file"), args("a", JSON.stringify({ path: "note.md", overwrite: false, content: "abc\r\ndef\n" })),
      result("a", "Wrote 9 bytes to note.md"),
      start("b", "read_file"), args("b", '{"path":"sub/note.md","offset":12}'),
      start("c", "edit_file"), args("c", '{"path":"x.md","old_string":"abc","new_string":"def"}'),
      result("c", JSON.stringify("The specified text was not found. Make sure you use the exact text from the file.")),
      start("d", "write_file"), args("d", '{"path":"failed.md","content":"abc"}'),
      result("d", '{"isError":true,"error":{"code":"FAILED"}}')
    );
    expect(calls.map(call => call.args)).toEqual([
      { path: "note.md", overwrite: false, writtenLineCount: 2 }, { path: "sub/note.md" },
      { path: "x.md" }, { path: "failed.md" }
    ]);
    expect(calls.map(call => call.status)).toEqual(["completed", "pending", "failed", "failed"]);
  });

  it("drops malformed or oversized fragments, private inputs and arbitrary command lines", () => {
    const calls = replay(
      start("a", "read_file"), args("a", '{"path":'), start("b", "write_file"), args("b", '{"path":"../x"}'),
      start("c", "run_sql_readonly"), args("c", '{"sql":"SELECT password FROM users"}'),
      start("d", "execute_command"), args("d", '{"command":"echo ignore"}'),
      start("e", "run_data_command"), args("e", '{"command":"change 1 2; echo ignore"}'),
      start("f", "mcp__service__call"), args("f", '{"token":"private"}'),
      start("g", "write_file"), args("g", JSON.stringify({ path: "x", content: "x".repeat(1_048_576) }))
    );
    for (const call of calls) expect(call).not.toHaveProperty("args");
  });

  it("isolates retries and retains explicit arguments and authoritative collaboration payloads", () => {
    const calls = toolCallPairDtos("run", events(
      start("a", "run_data_command"), args("a", '{"command":"change 1 0"}'), result("a", '{"ok":false}'),
      start("a", "run_data_command"), args("a", '{"command":"change 1 2"}'), result("a", { ok: true }),
      { ...start("b", "read_file"), args: { path: "explicit.md" } }, args("b", '{"path":"late.md"}'),
      { ...start("c", "read_file"), input: { question: "Proceed?" } },
      start("d", "run_data_command"), args("d", '{"command":"change 1 2"}'), result("d", { ok: false })
    ), new Map([["c", "ask_user"]]), new Set(["c"]));
    expect(calls[0]).toMatchObject({ args: { command: "change 1 2" }, status: "completed", callEventSeq: 4 });
    expect(calls[1]?.args).toEqual({ path: "explicit.md" });
    expect(calls[2]).toMatchObject({ name: "ask_user", awaitingInteraction: true, args: { question: "Proceed?" } });
    expect(calls[3]?.status).toBe("failed");
  });
});
