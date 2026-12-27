import type { SessionConversationDto } from "../../lib/config-api/types";
import { dedupeRepeatedText, messageVisibleTextContent } from "./assistant-thought-content";
import { getSegmentToolCallStartIndex, type LiveRun, type LiveRunStatus } from "./live-run-state";
import { parseToolResultRecord } from "./tool-result-normalize";

type TurnMessage = {
  id?: string;
  role?: string;
  content?: unknown;
  toolCalls?: unknown[];
  toolCallId?: string;
};

export type ActivityCall = {
  id: string;
  name: string;
  status: "running" | "success" | "failed" | "unknown";
  rows?: number;
  command?: string;
  orderChange?: number;
  change?: number;
  file?: string;
  target?: string;
  created?: boolean;
  blockedByValidation?: boolean;
  lines?: number;
  diff?: { added: number; removed: number };
  seconds?: number;
};
export type ActivityItem =
  | { kind: "note"; text: string }
  | { kind: "tools"; calls: ActivityCall[] };

export type TurnActivity = {
  items: ActivityItem[];
  status: LiveRunStatus;
  isLatest: boolean;
  startedAt?: number;
  finishedAt?: number;
  answering: boolean;
};

// Keep operational preambles in the expandable activity, including in restored turns.
// Only classify explicit orchestration notes, not business results or fenced code.
const processNote = /^(?:游戏规则要求|(?:现在|接下来)(?:我将|我会|我先|开始)(?:撰写|调用|执行|运行|写入)|(?:我)?(?:已经?|正在)(?:调用|执行|运行)\s*(?:\d+\s*条)?(?:只读\s*)?(?:SQL|工具|命令)|(?:I (?:need to|will|must)|Now I(?:'ll| will)) (?:call|invoke|use) (?:the )?(?:task_check|run_sql_readonly|analysis_requirements_commit)|.{0,30}(?:task_check|analysis_requirements_commit|task_complete|task_write).{0,35}(?:工具|收尾|验收|可用|完成|步骤|unavailable|not available|not enabled))/i;

// A file receipt can be the whole answer to an export request. Only move it
// into the activity when there is a separate, substantive answer to display.
const reportReceipt = /^(?:(?:中文|分析|复盘|完整|分析复盘)?报告(?:文件)?已(?:经)?(?:成功)?(?:保存|写入|生成|更新)(?:为|至|到)?|(?:the )?report (?:has been |was )?(?:saved|written|updated)(?: as| to)?)\s*[:：]?\s*[^。！？\n]{1,260}\.md(?:\x60|\*|\]|\))*(?:[。.!！]|$)/i;

const reportStatus = /^(?:报告已(?:保存|更新|生成|写入)(?:完成|完毕|成功)?|(?:the )?report (?:has been |was )?(?:saved|updated|generated))[。.!！](?=\s|$)/i;

// Editing recaps are useful in the process log. Keep a substantive result
// such as "报告已更新：订单少了 56 单" in the reply.
const editRecap = /^报告已(?:改好|修订|更新|改写|修改|调整)(?:完成)?[：:]\s*(?=[^。！？]*(?:改成|去掉|保留|删除|移到|我写了|排版|字段|三列窄表))[^。！？]*[。！？]$/;

export function separateAnswer(text: string) {
  const notes: string[] = [];
  const body: string[] = [];
  const receipts: string[] = [];
  let fenced = false;
  for (const line of text.split("\n")) {
    if (/^\s*(?:~~~|```)/.test(line)) fenced = !fenced;
    const plain = line.replace(/^[\s>*_`#-]+/, "");
    const receipt = !fenced && (plain.match(reportReceipt)?.[0] ?? plain.match(reportStatus)?.[0] ?? plain.match(editRecap)?.[0]);
    if (receipt) {
      receipts.push(receipt);
      body.push(plain.slice(receipt.length).trimStart().replace(/^_$/, ""));
    } else if (!fenced && processNote.test(plain)) {
      const end = line.search(/[。！？]|\.\s/);
      notes.push((end < 0 ? line : line.slice(0, end + 1)).trim());
      if (end >= 0 && line.slice(end + 1).trim()) body.push(line.slice(end + 1).trimStart());
    } else body.push(line);
  }
  const answer = body.join("\n").trim().replace(/([。！？])_$/, "$1");
  if (receipts.length && !/[\p{L}\p{N}]/u.test(answer)) {
    return { notes, answer: receipts.join("\n") };
  }
  return { notes: notes.concat(receipts), answer };
}

export function visibleAssistantText(content: unknown) {
  return dedupeRepeatedText(messageVisibleTextContent(content)
    .replace(/<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>|$)/gi, ""));
}

// Public progress belongs in the conversation. Keep technical instructions,
// report receipts and copied queries behind the corresponding action.
export function activityLines(items: ActivityItem[]) {
  type Action = { kind: "action"; call: ActivityCall; details: string[] };
  const lines: (Action | { kind: "note"; text: string })[] = [];
  let previous: Action | undefined;
  let details: string[] = [];
  for (const item of items) {
    if (item.kind === "note") {
      const text = item.text.trim();
      if (!/[\p{L}\p{N}]/u.test(text)) continue;
      const receipt = reportReceipt.test(text) || reportStatus.test(text) || editRecap.test(text);
      if (receipt && previous) previous.details.push(text);
      else if (/游戏规则要求|\b(?:task_check|task_write|task_complete|analysis_requirements_commit|run_sql_readonly|run_data_command)\b|^```|^(?:SELECT|WITH)\s+[\s\S]*\bFROM\b/i.test(text)) {
        details.push(text);
      } else lines.push({ kind: "note", text });
      continue;
    }
    for (const call of item.calls) {
      previous = { kind: "action", call, details };
      lines.push(previous);
      details = [];
    }
  }
  if (previous) previous.details.push(...details);
  return lines;
}

type ProgressLine = ReturnType<typeof activityLines>[number];

// A rejected report may involve several attempts to link the same evidence.
// Fold only a resolved sequence, preserving each action and explanation.
export function groupResolvedChecks(lines: ProgressLine[]) {
  const output: (ProgressLine | { kind: "checks"; id: string; failures: number; steps: ProgressLine[] })[] = [];
  let start = -1;
  let failures = 0;
  let resolved = -1;
  function flush(end: number) {
    if (start < 0) return;
    const first = lines[start]!;
    if (first.kind === "action" && failures >= 2 && resolved >= start) {
      output.push({ kind: "checks", id: first.call.id, failures, steps: lines.slice(start, resolved + 1) });
      output.push(...lines.slice(resolved + 1, end));
    } else output.push(...lines.slice(start, end));
    start = resolved = -1;
    failures = 0;
  }
  lines.forEach((line, index) => {
    if (line.kind === "action") {
      const { name, status, blockedByValidation } = line.call;
      if (name === "analysis_requirements_commit" || blockedByValidation) {
        if (status === "failed") {
          if (start < 0) start = index;
          failures++;
          resolved = -1;
        } else if (start >= 0 && status === "success") resolved = index;
      } else if (name !== "list_files" || status !== "success") flush(index);
    }
    if (start < 0) output.push(line);
  });
  flush(lines.length);
  return output;
}

function callDetails(name: string, params: Record<string, unknown>, result: unknown) {
  const info: Omit<ActivityCall, "id" | "name" | "status"> = {};
  const data = parseToolResultRecord(result);
  if (name === "write_file" && parseToolResultRecord(data?.error)?.code === "ANALYSIS_REQUIREMENTS_COMMIT_REQUIRED") {
    info.blockedByValidation = true;
  }
  if (name === "run_sql_readonly" || name === "preview_table") {
    const count = data?.row_count ?? data?.rowCount;
    if (typeof count === "number") info.rows = count;
    else if (Array.isArray(data?.rows)) info.rows = data.rows.length;
    const query = params.sql ?? data?.sql;
    if (typeof query === "string" && query.trim()) info.command = query.trim();
  }
  if (name === "run_data_command" || name === "execute_command") {
    const command = params.command ?? data?.command;
    if (name === "run_data_command") {
      if (typeof data?.actualOrderChange === "number") info.orderChange = data.actualOrderChange;
      if (typeof data?.change === "number") info.change = data.change;
    }
    if (typeof command === "string" && command.trim()
      && (name === "execute_command" || /^[a-z_-]+(?: [\d.+-]+)+$/i.test(command.trim()))) {
      info.command = command.trim();
    }
  }
  if (name === "inspect_schema" || name === "preview_table") {
    const tables = Array.isArray(params.table_names) ? params.table_names.filter(t => typeof t === "string") : [];
    if (tables.length) info.target = tables.join(", ");
    else if (typeof params.table_name === "string") info.target = params.table_name;
    else if (typeof params.datasource_id === "string") info.target = params.datasource_id;
  }
  if (name === "skill" || name === "skill_read") {
    const skill = params.name ?? params.skill_name ?? params.skill_id;
    if (typeof skill === "string") info.target = skill;
  }
  if (name.includes("file") || name === "mkdir") {
    const written = typeof result === "string" ? /^Wrote \d+ bytes to (.+)$/m.exec(result)?.[1] : undefined;
    const path = params.path ?? params.file_path ?? params.filePath ?? data?.path ?? written;
    if (typeof path === "string") info.file = path.split(/[\\/]/).pop();
    if (name === "write_file" || name === "edit_file") {
      if (name === "write_file" && (data?.created === true || params.overwrite === false)) info.created = true;
      const count = params.writtenLineCount ?? data?.writtenLineCount;
      if (typeof count === "number") info.lines = count;
      else if (name === "write_file" && typeof params.content === "string") {
        info.lines = params.content === "" ? 0 : params.content.replace(/\r?\n$/, "").split("\n").length;
      }
      const added = data?.addedLines ?? data?.added_lines;
      const removed = data?.removedLines ?? data?.removed_lines;
      if (typeof added === "number" && typeof removed === "number") info.diff = { added, removed };
      else if (info.created && info.lines != null) info.diff = { added: info.lines, removed: 0 };
    }
  }
  return info;
}

export function buildTurnActivity(
  userId: string,
  messages: TurnMessage[],
  live: LiveRun | null,
  saved: SessionConversationDto | null,
  isRunning: boolean,
): TurnActivity | null {
  const start = messages.findIndex(m => m.role === "user" && m.id === userId);
  if (start < 0) return null;
  const end = messages.findIndex((m, i) => i > start && m.role === "user");
  const turn = messages.slice(start + 1, end < 0 ? undefined : end);
  const current = end < 0;
  const persisted = saved?.messages.find(m => (m.messageId ?? m.id) === userId);
  const checkpoint = persisted && saved?.checkpoints?.find(c => c.runId === persisted.runId);
  const active = current && (live?.runStatus === "running" || (isRunning && (!live || live.runStatus === "idle")));
  const lastAssistant = turn.filter(m => m.role === "assistant").at(-1);
  const tools = live?.toolCalls ?? [];
  const callsById = new Map(tools.map(call => [call.id, call]));
  const persistedCalls = new Map((persisted ? saved?.toolCalls ?? [] : [])
    .filter(call => call.runId === persisted?.runId).map(call => [call.toolCallId, call]));
  const results = new Map(turn.filter(m => m.role === "tool").map(m => [m.toolCallId, m.content]));
  const items: ActivityItem[] = [];
  const seen = new Set<string>();
  function addNote(text: string) {
    const last = items.at(-1);
    if (text && !(last?.kind === "note" && text === last.text)) items.push({ kind: "note", text });
  }
  function addCall(id: string, name?: string, args?: unknown) {
    if (!id || seen.has(id)) return;
    seen.add(id);
    const record = callsById.get(id);
    const hydrated = persistedCalls.get(id);
    const tool = hydrated?.toolName || hydrated?.name || record?.name || name || "tool";
    const output = record?.result ?? results.get(id) ?? hydrated?.result;
    const payload = parseToolResultRecord(output);
    const rejected = hydrated?.status === "failed" || payload?.ok === false || payload?.isError === true;
    const params = {
      ...parseToolResultRecord(record?.argumentText),
      ...parseToolResultRecord(args),
      ...parseToolResultRecord(hydrated?.args),
    };
    const call: ActivityCall = {
      id, name: tool,
      status: rejected ? "failed" : record?.status ?? (output != null ? "success" : active ? "running" : "unknown"),
      ...callDetails(tool, params, output),
    };
    if (call.status === "running" && !active) call.status = "unknown";
    if (record?.startedAtMs && record.finishedAtMs && record.finishedAtMs - record.startedAtMs >= 1000) {
      call.seconds = Math.round((record.finishedAtMs - record.startedAtMs) / 1000);
    }
    const last = items.at(-1);
    if (last?.kind === "tools" && last.calls[0]?.name === tool && last.calls[0].status === "success" && call.status === "success") {
      last.calls.push(call);
    } else items.push({ kind: "tools", calls: [call] });
  }

  const latest = current && live && (active || Boolean(lastAssistant) || Boolean(checkpoint))
    && (!persisted || !live.runId || live.runId === persisted.runId);
  const stream = latest && live.runStatus !== "idle" ? tools.slice(getSegmentToolCallStartIndex(live)) : [];
  // A tool start can precede the SDK attaching toolCalls to its assistant
  // message. Place it after that message immediately, including on replay.
  const linked = new Map<string, Set<string>>();
  function link(parent: string | undefined | null, id: string) {
    if (!parent) return;
    if (!linked.has(parent)) linked.set(parent, new Set());
    linked.get(parent)!.add(id);
  }
  for (const call of persistedCalls.values()) link(call.parentMessageId, call.toolCallId);
  for (const call of stream) link(call.parentMessageId, call.id);
  const closing = lastAssistant && !lastAssistant.toolCalls?.length && !linked.has(lastAssistant.id ?? "")
    ? separateAnswer(visibleAssistantText(lastAssistant.content)) : undefined;
  for (const msg of turn) {
    if (msg.role !== "assistant" || (closing && msg === lastAssistant)) continue;
    const calls = (msg.toolCalls ?? []) as Array<{ id?: string; function?: { name?: string; arguments?: unknown } }>;
    if (!calls.some(c => c.function?.name === "ask_user" || c.function?.name === "submit_plan")) {
      addNote(visibleAssistantText(msg.content));
    }
    for (const call of calls) {
      if (call.id) addCall(call.id, call.function?.name, call.function?.arguments);
    }
    for (const id of linked.get(msg.id ?? "") ?? []) addCall(id);
  }
  for (const id of persistedCalls.keys()) addCall(id);
  for (const call of stream) addCall(call.id, call.name);
  closing?.notes.forEach(addNote);
  if (!items.length && !lastAssistant && !active && !checkpoint) return null;
  const firstIndex = tools.findIndex(call => seen.has(call.id));
  const prior = firstIndex < 0 ? undefined : live?.runHistory?.find(h => firstIndex < h.toolCallEndIndex);
  const restoredStatus = checkpoint?.status === "queued" ? "idle" : checkpoint?.status;
  const status = active ? "running" : latest && live.runStatus !== "idle" ? live.runStatus
    : restoredStatus ?? prior?.status ?? "completed";
  const startedAt = (latest ? live.runStartedAt : undefined) ?? prior?.startedAt ?? Date.parse(checkpoint?.startedAt ?? "");
  const finishedAt = (latest ? live.runFinishedAt : undefined) ?? prior?.finishedAt ?? Date.parse(checkpoint?.finishedAt ?? "");
  return {
    items, status, isLatest: current, answering: Boolean(closing?.answer),
    startedAt: Number.isFinite(startedAt) ? startedAt : undefined,
    finishedAt: Number.isFinite(finishedAt) ? finishedAt : undefined,
  };
}
