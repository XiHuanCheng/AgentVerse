"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronRight, Ellipsis, ListFilter, MessageSquare, Pin, Search, SquarePen, X } from "lucide-react";
import { useLocale } from "../../../i18n/locale-context";
import { DataTaskUserBar, useDataTaskIdentity } from "../data-task-identity";
import type { ChatSession, WorkspaceConfigItem } from "../data-task-state";
import { DataHistoryFolder } from "./DataHistoryFolder";
import { GeneralPane } from "./GeneralPane";
import { modules, resolveView, type View } from "./navigation";
import { useGeneralChat, type GeneralChat } from "./use-general-chat";
import { WindowBar } from "./WindowBar";

const Preview = dynamic(() => import("./previews").then(m => m.ModulePreview), { ssr: false });
type Nav = {
  view: View;
  go(view: View): void;
  newChat(): void;
  search(): void;
  filter(): void;
  pinsOnly: boolean;
  chat: GeneralChat;
};
const Navigation = createContext<Nav | null>(null);

export function useDataLabActive() {
  return useContext(Navigation)?.view === "datalab";
}

// Measure the guide only while its targets are visible in DataLab.
export function DataLabGuide({ children }: { children: ReactNode }) {
  return useDataLabActive() ? children : null;
}

export function ModuleLinks({ dataSearch, dataFilter, filtered, children }: {
  dataSearch?: () => void; dataFilter?: () => void; filtered?: boolean;
  children?: ReactNode;
}) {
  const nav = useContext(Navigation);
  const { locale } = useLocale();
  const [expanded, setExpanded] = useState(true);
  const [dataOpen, setDataOpen] = useState(true);
  const branchId = useId();
  const inData = nav?.view === "datalab";
  useEffect(() => {
    if (inData) { setExpanded(true); setDataOpen(true); }
  }, [inData]);
  if (!nav) return null;
  const en = locale === "en";
  return <div className="av-links">
    <div className="av-brand">
      <button aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
        AgentVerse <ChevronDown size={14} strokeWidth={1.6}/>
      </button>
      <button title={en ? "Pinned chats only" : "仅看置顶"} aria-pressed={filtered ?? nav.pinsOnly} onClick={dataFilter ?? nav.filter}><ListFilter/></button>
      <button title={en ? "Search chats" : "搜索会话"} onClick={dataSearch ?? nav.search}><Search/></button>
    </div>
    {expanded && <nav className="av-nav-list" aria-label={en ? "Workspace" : "工作台"}>
      <button onClick={nav.newChat}><SquarePen/>{en ? "New chat" : "新对话"}</button>
      {modules.map(({ id, icon: Icon, name, en: title }) =>
        <button key={id} data-module={id} aria-current={nav.view === id ? "page" : undefined}
          aria-expanded={id === "datalab" ? inData && dataOpen : undefined}
          aria-controls={id === "datalab" && children ? branchId : undefined}
          onClick={() => id === "datalab" && inData ? setDataOpen(open => !open) : nav.go(id)}>
          <Icon/>{en ? title : name}
          {id === "datalab" && <ChevronRight className="av-disclosure" aria-hidden/>}
        </button>)}
    </nav>}
    {children && <div className="av-data-branch" id={branchId} hidden={!expanded || !dataOpen}>{children}</div>}
  </div>;
}

export function SidebarSearch({ inputRef, query, onChange, onClose }: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onChange(value: string): void;
  onClose?(): void;
}) {
  const en = useLocale().locale === "en";
  const label = en ? "Search chats" : "搜索会话";
  const reset = () => {
    onChange("");
    if (onClose) onClose();
    else inputRef.current?.focus();
  };
  return <div className="av-search">
    <Search aria-hidden size={14}/>
    <input ref={inputRef} aria-label={label} placeholder={label} value={query}
      onChange={event => onChange(event.target.value)}
      onKeyDown={event => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) reset();
      }}/>
    {(onClose || query) && <button type="button" onClick={reset}
      aria-label={onClose ? (en ? "Close" : "关闭") : (en ? "Clear search" : "清空搜索")}>
      <X size={14}/>
    </button>}
  </div>;
}

function History({ chat, query, pinsOnly, onOpen, dataSessions, onDataSession }: {
  chat: GeneralChat; query: string; pinsOnly: boolean; onOpen(): void;
  dataSessions: ChatSession[];
  onDataSession(id: string): void;
}) {
  const { locale } = useLocale();
  const en = locale === "en";
  const term = query.trim().toLowerCase();
  const dataRows = dataSessions.filter(s => (!pinsOnly || s.pinned) && s.title.toLowerCase().includes(term));
  const [folderOpen, setFolderOpen] = useState(false);
  const [hideMatches, setHideMatches] = useState(false);
  const filtering = Boolean(term || pinsOnly);
  useEffect(() => { setHideMatches(false); }, [term, pinsOnly]);
  return <div className="av-history">
    <DataHistoryFolder count={dataRows.length} open={filtering ? !hideMatches : folderOpen}
      onToggle={() => filtering ? setHideMatches(v => !v) : setFolderOpen(v => !v)}>
      <div className="av-session-tree">
        {dataRows.length === 0 && <p>{en ? "No matching data chats" : "暂无匹配的数据对话"}</p>}
        {dataRows.map(session => <button className="av-data-session" type="button" key={session.id}
          title={session.title} onClick={() => onDataSession(session.id)}>
          <MessageSquare aria-hidden/><span className="truncate">{session.title}</span>
          {session.pinned && <Pin className="ml-auto" aria-hidden/>}
        </button>)}
      </div>
    </DataHistoryFolder>
    <GeneralHistory chat={chat} query={query} pinsOnly={pinsOnly} onOpen={onOpen} />
  </div>;
}

// Both sidebars consume the same live chat store. Opening a general thread leaves
// DataLab mounted, preserving its filters, drafts, and in-flight operations.
export function DataSidebarGeneralHistory({query, pinsOnly}: {query:string; pinsOnly:boolean}) {
  const nav = useContext(Navigation);
  if (!nav || nav.view !== "datalab") return null;
  return <div className="av-history av-in-data">
    <GeneralHistory chat={nav.chat} query={query} pinsOnly={pinsOnly} onOpen={() => nav.go("home")} />
  </div>;
}

function GeneralHistory({ chat, query, pinsOnly, onOpen }: {
  chat: GeneralChat; query: string; pinsOnly: boolean; onOpen(): void;
}) {
  const en = useLocale().locale === "en";
  const isHome = useContext(Navigation)?.view === "home";
  const [menu, setMenu] = useState("");
  const [editing, setEditing] = useState("");
  const [error, setError] = useState(false);
  const term = query.trim().toLowerCase();
  const rows = chat.sessions.filter(s => s.title.toLowerCase().includes(term));
  const apply = (key: string, action: "pin" | "rename" | "delete", title?: string) => {
    setMenu(""); setEditing(""); setError(false);
    void chat.change(key, action, title).catch(() => setError(true));
  };
  return <div onKeyDown={e => { if (e.key === "Escape") { setEditing(""); setMenu(""); } }}>
    {chat.syncError && <button onClick={chat.refresh}>{en ? "Reload history" : "重新加载历史对话"}</button>}
    {error && <p role="alert">{en ? "Couldn't update chat" : "更新失败，请重试"}</p>}
    {[true, false].map(pinned => {
      const group = rows.filter(s => chat.pins.includes(s.id) === pinned);
      if (pinned ? !group.length && !pinsOnly : pinsOnly) return null;
      return <section key={String(pinned)}>
        <h3>{pinned ? en ? "Pinned" : "置顶" : en ? "Recent chats" : "最近对话"}</h3>
        {!group.length && <p>{query ? en ? "No matches" : "没有匹配的对话" : en ? "No chats yet" : "暂无对话"}</p>}
        {group.map(s => <div key={s.id} className="av-history-row" data-active={isHome && s.id === chat.id}>
          {editing === s.id ?
            <form onSubmit={e => {e.preventDefault(); apply(s.id,"rename",String(new FormData(e.currentTarget).get("title")));}}>
              <input name="title" autoFocus defaultValue={s.title} required maxLength={80} onBlur={() => setEditing("")}/>
            </form> : <>
            <button title={s.title} onClick={() => { setMenu(""); chat.open(s.id); onOpen(); }}>{chat.running(s.id) && <i/>}{s.title}</button>
            <button title={en ? "Manage chat" : "管理对话"} aria-expanded={menu === s.id} onClick={() => setMenu(menu === s.id ? "" : s.id)}><Ellipsis size={15}/></button>
            {menu === s.id && <div className="av-inline-actions">
              <button onClick={() => apply(s.id,"pin")}>{pinned ? en ? "Unpin" : "取消置顶" : en ? "Pin" : "置顶"}</button>
              <button disabled={chat.running(s.id)} onClick={() => {setEditing(s.id); setMenu("");}}>{en ? "Rename" : "重命名"}</button>
              <button disabled={chat.running(s.id)} onClick={() => {
                if (window.confirm(en ? "Delete this chat?" : "确定删除这条对话吗？")) apply(s.id,"delete");
              }}>{en ? "Delete" : "删除"}</button>
            </div>}
          </>}
        </div>)}
      </section>;
    })}
  </div>;
}

export type Models = {
  models: WorkspaceConfigItem[];
  modelId: string | null;
  onModel(id: string): void;
  configure(): void;
  loading: boolean;
};
type ShellProps = Models & {
  children: ReactNode;
  sidebarWidth: number;
  dataSessions: ChatSession[];
  onDataSession(id: string): void;
  toggleData(): void;
  dataSearch(): void;
  leaveData(): void;
};
export function AgentVerseShell({ children, sidebarWidth, dataSessions, onDataSession, toggleData, dataSearch, leaveData, ...props }: ShellProps) {
  const { locale } = useLocale();
  const en = locale === "en";
  const { scopeKey } = useDataTaskIdentity();
  const chat = useGeneralChat(en);
  const [view, setView] = useState(() => resolveView(location.pathname, location.hash));
  const [collapsed,setCollapsed] = useState(false);
  const [query,setQuery] = useState("");
  const [searching,setSearching] = useState(false);
  const [pinsOnly,setPinsOnly] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const data = view === "datalab";
  const current = modules.find(m => m.id === view);
  useEffect(() => {
    const change = () => setView(resolveView(location.pathname, location.hash));
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => { if (!data) leaveData(); }, [data, leaveData]);
  const go = (target: View) => {
    if (view !== target) {
      location.hash = target;
      setView(target);
    }
  };
  function newChat() {
    chat.start(); go("home"); setQuery(""); setSearching(false);
  }
  const find = () => {
    if (data) return dataSearch();
    setSearching(true); setCollapsed(false);
    requestAnimationFrame(() => search.current?.focus());
  };
  const configure = () => { go("datalab"); props.configure(); };
  const toggle = () => data ? toggleData() : setCollapsed(s => !s);
  return <Navigation.Provider value={{ view, go, newChat, chat, search: find, filter: () => setPinsOnly(!pinsOnly), pinsOnly }}>
    <div className="av-shell">
      <WindowBar actions={{toggle, newChat, search: find, data: () => go("datalab"), home: () => go("home"), models: configure}}/>
      <div className="av-body">
        <div hidden={data || collapsed} className="av-side" style={{ width: sidebarWidth }}>
          <ModuleLinks/>
          {searching && <SidebarSearch inputRef={search} query={query} onChange={setQuery} onClose={() => setSearching(false)}/>}
          <History chat={chat} query={query} pinsOnly={pinsOnly} onOpen={() => go("home")}
            dataSessions={dataSessions} onDataSession={id => { onDataSession(id); go("datalab"); }}/>
          <DataTaskUserBar onOpenSettings={configure}/>
        </div>
        <div className="av-page" hidden={view !== "home"}>
          <GeneralPane {...props} chat={chat} configure={configure} visible={view === "home"} openData={() => go("datalab")}/>
        </div>
        {view !== "datalab" && view !== "home" && <div className="av-page">
          <header className="av-heading"><b>{en ? current?.en : current?.name}</b></header>
          <div className="av-preview"><Preview module={view} locale={locale} scopeKey={scopeKey}/></div>
        </div>}
        <div className="av-datalab" hidden={!data} inert={!data}>{children}</div>
      </div>
    </div>
  </Navigation.Provider>;
}
