"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { GeneralPane, useGeneralChat } from "../features/chat";
import { useLocale } from "../i18n/locale-context";
import type { ShellProps } from "./contract";
import { DataTaskUserBar, useDataTaskIdentity } from "./identity";
import { findDestination, resolveView, type View } from "./navigation";
import { History, ModuleLinks, Navigation, SidebarSearch } from "./Sidebar";
import { useChatGroups } from "./chat-groups";
import type { ChatFilter } from "./ChatHistory";
import { ComposerGroup } from "./ComposerGroup";
import { WindowBar } from "./WindowBar";

const ModuleContent = dynamic(() => import("./ModuleContent"), { ssr: false });

const narrowScreen = () => window.matchMedia?.("(max-width: 550px)")?.matches ?? false;

export function AgentVerseShell({ children, sidebarWidth, dataSessions, onDataSession, toggleData, dataSearch, leaveData, openShortcut, unavailableShortcuts, ...props }: ShellProps) {
  const { locale } = useLocale();
  const en = locale === "en";
  const { scopeKey } = useDataTaskIdentity();
  const folders = useChatGroups(scopeKey);
  const chat = useGeneralChat(en);
  const [view, setView] = useState(() => resolveView(location.pathname, location.hash));
  const [creatorActions, setCreatorActions] = useState<HTMLDivElement | null>(null);
  const [collapsed,setCollapsed] = useState(narrowScreen);
  const [dataOpen, setDataOpen] = useState(true);
  const [query,setQuery] = useState("");
  const [searching,setSearching] = useState(false);
  const [filter, setFilter] = useState<ChatFilter>("all");
  const search = useRef<HTMLInputElement>(null);
  const data = view === "datalab";
  const current = findDestination(view);
  useEffect(() => {
    const change = () => setView(resolveView(location.pathname, location.hash));
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => { if (!data) leaveData(); }, [data, leaveData]);
  const go = (target: View, expandDataMenu = true) => {
    if (target === "datalab") setDataOpen(expandDataMenu);
    if (narrowScreen()) setCollapsed(true);
    if (view !== target) {
      location.hash = target;
      setView(target);
    }
  };
  const resetHistory = () => { setFilter("all"); setQuery(""); setSearching(false); };
  function newChat() { chat.start(); go("home"); resetHistory(); }
  const revealSidebar = () => data ? dataSearch() : setCollapsed(false);
  const find = () => {
    revealSidebar(); setSearching(true);
    requestAnimationFrame(() => search.current?.focus());
  };
  const configure = () => { go("datalab"); props.configure(); };
  const toggle = () => data ? toggleData() : setCollapsed(s => !s);
  return <Navigation.Provider value={{
    view, go, newChat, chat, filter, query, find,
    setFilter: value => { revealSidebar(); setFilter(value); },
    dataOpen, toggleDataMenu: () => setDataOpen(open => !open),
    searchBox: searching && <SidebarSearch inputRef={search} query={query} onChange={setQuery} onClose={() => setSearching(false)}/>,
    folders, dataSessions, openData: id => { onDataSession(id); go("datalab", false); },
    openShortcut: openShortcut && (target => {
      if (target === "task") resetHistory();
      openShortcut(target); go("datalab", false);
    }), unavailableShortcuts,
  }}>
    <div className="av-shell">
      <WindowBar actions={{toggle, newChat, search: find, data: () => go("datalab"), home: () => go("home"), models: configure}}/>
      <div className="av-body">
        <div hidden={data || collapsed} className="av-side" style={{ width: sidebarWidth }}>
          <div className="av-data-scroll">
            <ModuleLinks/>
            <History/>
          </div>
          <DataTaskUserBar onOpenSettings={configure}/>
        </div>
        <div className="av-page" hidden={view !== "home"}>
          <GeneralPane {...props} chat={chat} configure={configure} visible={view === "home"}
            openData={() => go("datalab")}
            openNewDataTask={() => {
              resetHistory();
              openShortcut?.("task");
              go("datalab", false);
            }}
            groupControl={<ComposerGroup key={chat.id} chatKey={`general:${chat.id}`} folders={folders}
              draft={!chat.sessions.some(session => session.id === chat.id)}/>}/>
        </div>
        {view !== "datalab" && view !== "home" && <div className="av-page">
          <header className="av-heading">
            <b>{en ? current?.en : current?.name}</b>
            {view === "marketing-creators" && <div ref={setCreatorActions} className="av-actions" />}
          </header>
          <div className="av-preview"><ModuleContent module={view} locale={locale} scopeKey={scopeKey} creatorActions={creatorActions} /></div>
        </div>}
        <div className="av-datalab" hidden={!data} inert={!data}>{children}</div>
      </div>
    </div>
  </Navigation.Provider>;
}
