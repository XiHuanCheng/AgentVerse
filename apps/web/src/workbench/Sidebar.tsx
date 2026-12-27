"use client";

import { createContext, useContext, useEffect, useId, useState, type ReactNode, type RefObject } from "react";
import { BookOpen, Check, ChevronDown, ChevronRight, FolderOpen, ListFilter, Plug, Puzzle, Search, SquarePen, X } from "lucide-react";
import type { GeneralChat } from "../features/chat";
import { useLocale } from "../i18n/locale-context";
import type { ShellProps, WorkspaceShortcut } from "./contract";
import type { useChatGroups } from "./chat-groups";
import { ChatHistory, type ChatFilter, type DataHistoryPane } from "./ChatHistory";
import { visibleModules, type View } from "./navigation";
import { MarketingMenu } from "./MarketingMenu";
import { BizPilotMenu } from "./BizPilotMenu";
import { usePopupMenu } from "./use-popup-menu";

const shortcuts = [
  ["files", FolderOpen, "sidebar.fileLibrary"],
  ["kb", BookOpen, "sidebar.knowledgeBase"],
  ["skill", Puzzle, "sidebar.skills"],
  ["mcp", Plug, "sidebar.mcpConnectors"],
] as const;

type Nav = Pick<ShellProps, "dataSessions" | "openShortcut" | "unavailableShortcuts"> & {
  view: View;
  go(view: View): void;
  newChat(): void;
  dataOpen: boolean;
  toggleDataMenu(): void;
  query: string;
  find(): void;
  filter: ChatFilter;
  setFilter(value: ChatFilter): void;
  searchBox: ReactNode;
  chat: GeneralChat;
  folders: ReturnType<typeof useChatGroups>;
  openData(id: string): void;
};
export const Navigation = createContext<Nav | null>(null);

export function useDataLabActive() {
  return useContext(Navigation)?.view === "datalab";
}

// Measure the guide only while its targets are visible in DataLab.
export function DataLabGuide({ children }: { children: ReactNode }) {
  return useDataLabActive() ? children : null;
}

export function ModuleLinks({ children, activeShortcut }: { children?: ReactNode; activeShortcut?: WorkspaceShortcut }) {
  const nav = useContext(Navigation);
  const { locale, t } = useLocale();
  const [expanded, setExpanded] = useState(true);
  const { open, close, triggerProps, menuProps } = usePopupMenu("right");
  const branchId = useId();
  const inData = nav?.view === "datalab";
  const dataOpen = inData && nav.dataOpen;
  useEffect(() => {
    if (inData) setExpanded(true);
  }, [inData]);
  if (!nav) return null;
  const en = locale === "en";
  const general = t("sidebar.general");
  const business = t("sidebar.businessModules");
  const filterLabel = en ? "Filter chats" : "筛选会话";
  return <div className="av-links">
    <div className="av-brand">
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
        AgentVerse <ChevronDown size={14} strokeWidth={1.6}/>
      </button>
      <button type="button" title={filterLabel} aria-pressed={nav.filter !== "all"} {...triggerProps}><ListFilter/></button>
      <button type="button" title={en ? "Search chats" : "搜索会话"} onClick={nav.find}><Search/></button>
    </div>
    {open && <div className="av-popup av-history-menu" aria-label={filterLabel} {...menuProps}>
      {([["all", en ? "All chats" : "全部对话"], ["pinned", en ? "Pinned only" : "仅看置顶"],
        ["general", en ? "General chats" : "普通对话"], ["data", en ? "DataLab chats" : "DataLab 数据对话"]] as const)
        .map(([id, label]) => <button key={id} type="button" role="menuitemradio" tabIndex={-1}
          aria-checked={nav.filter === id} onClick={() => { nav.setFilter(id); close(); }}>
          {label}{nav.filter === id && <Check className="ml-auto" aria-hidden/>}
        </button>)}
    </div>}
    {expanded && <>
      <nav className="av-nav-list" aria-label={general}>
        <h3>{general}</h3>
        <button type="button" onClick={nav.newChat}><SquarePen/>{t("sidebar.newChat")}</button>
        {nav.openShortcut && shortcuts.map(([target, Icon, label]) => {
          const disabled = nav.unavailableShortcuts?.includes(target);
          return <button key={target} type="button" data-shortcut={target} disabled={disabled}
            aria-current={inData && activeShortcut === target ? "page" : undefined}
            onClick={() => nav.openShortcut?.(target)}>
            <Icon aria-hidden/>{t(label)}
            {disabled && <small>{t("sidebar.unavailable")}</small>}
          </button>;
        })}
      </nav>
      <nav className="av-nav-list" aria-label={business}>
        <h3>{business}</h3>
        {visibleModules.map(({ id, icon: Icon, name, en: title }) =>
          id === "marketing" ? <MarketingMenu key={id} en={en} view={nav.view} go={nav.go}/> :
          id === "bizpilot" ? <BizPilotMenu key={id} en={en} view={nav.view} go={nav.go}/> :
          <button key={id} type="button" data-module={id} aria-current={nav.view === id && !activeShortcut ? "page" : undefined}
            aria-expanded={id === "datalab" ? dataOpen : undefined}
            aria-controls={id === "datalab" && children ? branchId : undefined}
            onClick={() => id === "datalab" && inData ? nav.toggleDataMenu() : nav.go(id)}>
            <Icon/>{en ? title : name}
            {id === "datalab" && <ChevronRight className="av-disclosure" aria-hidden/>}
          </button>)}
      </nav>
    </>}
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
    <input autoFocus ref={inputRef} aria-label={label} placeholder={label} value={query}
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

// Both sidebars read the same live sessions. DataLab keeps its own row renderer
// so selecting or organizing a chat never replaces an in-flight conversation.
export function History({ dataPane }: { dataPane?: DataHistoryPane }) {
  const nav = useContext(Navigation);
  if (!nav || Boolean(dataPane) !== (nav.view === "datalab")) return null;
  return <>
    {nav.searchBox}
    <ChatHistory query={nav.query} filter={nav.filter} dataPane={dataPane}
      folders={nav.folders} chat={nav.chat} home={nav.view === "home"} onOpen={() => nav.go("home")}
      dataSessions={nav.dataSessions} openData={nav.openData}/>
  </>;
}
