"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { GeneralPane, useGeneralChat } from "../features/chat";
import { useLocale } from "../i18n/locale-context";
import type { ShellProps } from "./contract";
import { DataTaskUserBar, useDataTaskIdentity } from "./identity";
import { findDestination, resolveView, type View } from "./navigation";
import { History, ModuleLinks, Navigation, SidebarSearch } from "./Sidebar";
import { WindowBar } from "./WindowBar";

const ModuleContent = dynamic(() => import("./ModuleContent"), { ssr: false });

export function AgentVerseShell({ children, sidebarWidth, dataSessions, onDataSession, toggleData, dataSearch, leaveData, ...props }: ShellProps) {
  const { locale } = useLocale();
  const en = locale === "en";
  const { scopeKey } = useDataTaskIdentity();
  const chat = useGeneralChat(en);
  const [view, setView] = useState(() => resolveView(location.pathname, location.hash));
  const [creatorActions, setCreatorActions] = useState<HTMLDivElement | null>(null);
  const [collapsed,setCollapsed] = useState(false);
  const [query,setQuery] = useState("");
  const [searching,setSearching] = useState(false);
  const [pinsOnly,setPinsOnly] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const data = view === "datalab";
  const current = findDestination(view);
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
