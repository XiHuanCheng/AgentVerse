"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChartNoAxesCombined, Ellipsis, FolderInput, FolderPlus, MessageSquare, Pencil, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import type { GeneralChat } from "../features/chat";
import { useLocale } from "../i18n/locale-context";
import { ChatGroupDialog, type ChatEntry, type GroupAction } from "./ChatGroupDialog";
import type { ChatGroup, ChatKey, useChatGroups } from "./chat-groups";
import { DataHistoryFolder } from "./DataHistoryFolder";
import { usePopupMenu } from "./use-popup-menu";
import type { ChatSession } from "./workspace-state";

export type ChatFilter = "all" | "general" | "data" | "pinned";
export type DataHistoryPane = {
  activeId: string | null;
  renderRow(session: ChatSession, onMove: () => void): ReactNode;
};

const recentLimit = 4;
const calendarDay = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
const dragType = "application/x-agentverse-chat";
const timestamp = (s: ChatSession) => s.lastMessageAt ?? s.updatedAt ?? s.createdAt;

function HistoryActions({ label, children }: { label: string; children: ReactNode }) {
  const { open, close, triggerProps, menuProps } = usePopupMenu("right");
  return <>
    <button type="button" className="av-icon" title={label} {...triggerProps}><Ellipsis/></button>
    {open && <div className="av-popup av-history-menu" aria-label={label} onClick={close} {...menuProps}>
      {children}
    </div>}
  </>;
}

export function ChatHistory({ chat, home, query, filter, onOpen, dataSessions, openData, folders, dataPane }: {
  chat: GeneralChat; home: boolean; query: string; filter: ChatFilter; onOpen(): void;
  dataSessions: ChatSession[]; openData(id: string): void;
  folders: ReturnType<typeof useChatGroups>; dataPane?: DataHistoryPane;
}) {
  const { locale } = useLocale();
  const en = locale === "en";
  const date = useMemo(() => new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }), [locale]);
  const today = calendarDay(new Date());
  function daysAgo(days: number) {
    if (days === 0) return en ? "Today" : "今天";
    if (days === 1) return en ? "Yesterday" : "昨天";
    return days + (en ? " days ago" : "天前");
  }
  const [action, setAction] = useState<GroupAction | null>(null);
  const [editing, setEditing] = useState("");
  const [error, setError] = useState(false);
  const [over, setOver] = useState("");
  const [dataOpen, setDataOpen] = useState(Boolean(dataPane));
  const [showAll, setShowAll] = useState(false);
  const [hiddenMatches, setHiddenMatches] = useState<string[]>([]);
  const term = query.trim().toLowerCase();
  const filtering = Boolean(term || filter !== "all");
  useEffect(() => { setHiddenMatches([]); }, [term, filter]);
  const toggleMatch = (id: string) => setHiddenMatches(ids => ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id]);

  // Resolve saved keys against live sessions, never against a filtered or stale snapshot.
  const entries = useMemo(() => {
    const lookup = new Map<ChatKey, ChatGroup>();
    for (const group of folders.groups) for (const key of group.members) lookup.set(key, group);
    const pins = new Set(chat.pins);
    const entry = (key: ChatKey, session: ChatSession, pinned: boolean): ChatEntry =>
      ({ key, session, pinned, group: lookup.get(key) });
    return [
      ...dataSessions.map(s => entry(`data:${s.threadId || s.id}`, s, !!s.pinned)),
      ...chat.sessions.map(s => entry(`general:${s.id}`, s, pins.has(s.id))),
    ];
  }, [chat.sessions, chat.pins, dataSessions, folders.groups]);

  const grouped = new Map<string, ChatEntry[]>();
  const dataRows: ChatEntry[] = [];
  const recent: ChatEntry[] = [];
  for (const item of entries) {
    if (filter === "pinned" && !item.pinned) continue;
    if ((filter === "general" || filter === "data") && !item.key.startsWith(filter + ":")) continue;
    if (term && !item.session.title.toLowerCase().includes(term) && !item.group?.name.toLowerCase().includes(term)) continue;
    if (item.group) {
      const id = item.group.id;
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id)!.push(item);
    } else if (item.key.startsWith("data:")) dataRows.push(item);
    else recent.push(item);
  }
  const byActivity = (a: ChatEntry, b: ChatEntry) =>
    Number(b.pinned) - Number(a.pinned) || timestamp(b.session) - timestamp(a.session);
  dataRows.sort(byActivity);
  recent.sort(byActivity);
  const visible = folders.groups.filter(g => !filtering || grouped.has(g.id) ||
    (filter === "all" && g.name.toLowerCase().includes(term)));
  // Keep the selected conversation in view when a long list is folded.
  const folded = recent.slice(0, recentLimit);
  const current = home && recent.find(item => item.session.id === chat.id);
  if (current && !folded.includes(current)) folded[recentLimit - 1] = current;
  const noMatches = filtering && !visible.length && !dataRows.length && !recent.length;
  const newGroup = en ? "New group" : "新建分组";
  const moveLabel = en ? "Move to group" : "移动到分组";

  const apply = (key: string, change: "pin" | "rename" | "delete", title?: string) => {
    setEditing(""); setError(false);
    void chat.change(key, change, title).catch(() => setError(true));
  };
  function renderEntry(item: ChatEntry) {
    const { key, session: s, pinned } = item;
    const move = () => setAction({ kind: "move", chat: item });
    const isData = key.startsWith("data:");
    const active = !isData && home && s.id === chat.id;
    const time = new Date(timestamp(s));
    const age = today - calendarDay(time);
    const recentDate = !item.group && age >= 0 && age < 7;
    return <div key={key} className="av-chat-entry" data-kind={isData ? "data" : "general"} draggable={editing !== key}
      onDragStart={event => {
        event.dataTransfer.setData(dragType, key);
        event.dataTransfer.effectAllowed = "move";
      }} onDragEnd={() => setOver("")}>
      {Number.isFinite(time.getTime()) && <time dateTime={time.toISOString()} data-relative={recentDate ? locale : undefined}>
        {recentDate ? daysAgo(age) : date.format(time)}
      </time>}
      {isData && dataPane ? dataPane.renderRow(s, move) :
        isData ? <div className="av-data-shortcut">
          <button className="av-data-session" type="button" data-unread={s.unread || undefined}
            title={s.title} aria-label={"DataLab · " + s.title} onClick={() => openData(s.id)}>
            <ChartNoAxesCombined aria-hidden/><span className="truncate">{s.title}</span>{pinned && <Pin className="ml-auto" aria-hidden/>}
          </button>
          <button className="av-icon" type="button" title={moveLabel} aria-label={moveLabel + " · " + s.title} onClick={move}><Ellipsis/></button>
        </div> :
        <div className="av-history-row" data-active={active}>
          {editing === key ?
            <form onSubmit={e => {e.preventDefault(); apply(s.id, "rename", String(new FormData(e.currentTarget).get("title")));}}>
              <input name="title" autoFocus defaultValue={s.title} required maxLength={80} onBlur={() => setEditing("")}/>
            </form> : <>
              <button title={s.title} onClick={() => { chat.open(s.id); onOpen(); }}>
                {chat.running(s.id) ? <i/> : item.group && <MessageSquare aria-hidden/>}
                <span className="truncate">{s.title}</span>
                {pinned && <Pin aria-label={en ? "Pinned" : "置顶"}/>}
              </button>
              <HistoryActions label={en ? "Manage chat" : "管理对话"}>
                <button role="menuitem" tabIndex={-1} onClick={() => apply(s.id, "pin")}>
                  {pinned ? <PinOff/> : <Pin/>}{pinned ? en ? "Unpin" : "取消置顶" : en ? "Pin" : "置顶"}
                </button>
                <button role="menuitem" tabIndex={-1} onClick={move}><FolderInput/>{moveLabel}</button>
                <button role="menuitem" tabIndex={-1} disabled={chat.running(s.id)} onClick={() => setEditing(key)}>
                  <Pencil/>{en ? "Rename" : "重命名"}
                </button>
                <button role="menuitem" tabIndex={-1} disabled={chat.running(s.id)} onClick={() => {
                  if (window.confirm(en ? "Delete this chat?" : "确定删除这条对话吗？")) apply(s.id, "delete");
                }}><Trash2/>{en ? "Delete" : "删除"}</button>
              </HistoryActions>
            </>}
        </div>}
    </div>;
  }

  return <div className={dataPane ? "av-history av-in-data" : "av-history"}
    onKeyDown={event => { if (event.key === "Escape") { setEditing(""); } }}>
    <div className="av-group-list">
      {folders.saveFailed && <p role="alert">{en ? "Changes are only saved until reload." : "分组保存失败，刷新后将丢失本次更改"}</p>}
      {chat.syncError && <button onClick={chat.refresh}>{en ? "Reload history" : "重新加载历史对话"}</button>}
      {error && <p role="alert">{en ? "Couldn't update chat" : "更新失败，请重试"}</p>}
      {noMatches && <p>{en ? "No matching chats" : "没有匹配的对话"}</p>}
      {(!filtering || recent.length > 0) && <section className="av-recent" aria-label={en ? "Recent chats" : "最近对话"}>
        <h3>{en ? "Recent chats" : "最近对话"}</h3>
        {!recent.length && <p>{en ? "No recent chats" : "暂无最近对话"}</p>}
        {(filtering || showAll ? recent : folded).map(renderEntry)}
        {!filtering && recent.length > recentLimit && <button className="av-show-more"
          aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? en ? "Show less" : "收起" : (en ? "Show more" : "查看更多") + ` (${recent.length - recentLimit})`}
        </button>}
      </section>}
      {(!filtering || visible.length > 0) && <div className="av-group-title">
        <h3>{en ? "Groups" : "分组"}</h3>
        <button type="button" title={newGroup} onClick={() => setAction({ kind: "create" })}>
          <FolderPlus aria-hidden/>{newGroup}
        </button>
      </div>}
      {visible.map(group => {
        const rows = grouped.get(group.id) ?? [];
        rows.sort(byActivity);
        const open = filtering ? !hiddenMatches.includes(group.id) : !group.collapsed;
        const key = "folder:" + group.id;
        const add = () => setAction({ kind: "add", group });
        return <div key={key} className="av-chat-group" data-over={over === key || undefined}
          onDragOver={event => {
            if (!event.dataTransfer.types.includes(dragType)) return;
            event.preventDefault(); event.dataTransfer.dropEffect = "move"; setOver(key);
          }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(""); }}
          onDrop={event => {
            const item = entries.find(e => e.key === event.dataTransfer.getData(dragType));
            if (!item) return;
            event.preventDefault(); setOver(""); folders.move([item.key], group.id);
          }}>
          <DataHistoryFolder name={group.name} count={rows.length} open={open}
            onToggle={() => filtering ? toggleMatch(group.id) : folders.toggle(group.id)}
            actions={<HistoryActions label={(en ? "Manage group" : "管理分组") + " · " + group.name}>
              <button role="menuitem" tabIndex={-1} onClick={add}><Plus/>{en ? "Add chats" : "添加对话"}</button>
              <button role="menuitem" tabIndex={-1} onClick={() => setAction({ kind: "rename", group })}>
                <Pencil/>{en ? "Rename" : "重命名"}
              </button>
              <button role="menuitem" tabIndex={-1} onClick={() => setAction({ kind: "remove", group })}>
                <Trash2/>{en ? "Delete" : "删除分组"}
              </button>
            </HistoryActions>}>
            <div className="av-session-tree">
              {rows.length ? rows.map(renderEntry) : <button className="av-add-chats" onClick={add}>
                <Plus/>{en ? "Add chats" : "添加对话"}
              </button>}
            </div>
          </DataHistoryFolder>
        </div>;
      })}
      {(!filtering || dataRows.length > 0) && <DataHistoryFolder count={dataRows.length}
        open={filtering ? !hiddenMatches.includes("data") : dataOpen}
        onToggle={() => filtering ? toggleMatch("data") : setDataOpen(open => !open)}>
        <div className="av-session-tree">
          {dataRows.length ? dataRows.map(renderEntry) : <p>{en ? "No data chats yet" : "暂无数据对话"}</p>}
        </div>
      </DataHistoryFolder>}
    </div>
    {action && <ChatGroupDialog action={action} folders={folders} entries={entries} onClose={() => setAction(null)}/>}
  </div>;
}
