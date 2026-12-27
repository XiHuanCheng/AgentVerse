"use client";

import { useEffect, useState, useRef } from "react";
import { ChevronLeft, ChevronRight, Minus, PanelLeft, Square, X } from "lucide-react";
import { useLocale } from "../i18n/locale-context";

declare global {
  interface Window {
    agentVerseWindow?: {
      readonly closeToTray?: boolean;
      minimize(): Promise<void>;
      close(): Promise<void>;
      toggleMaximize(): Promise<void>;
      startDragging(): Promise<void>;
      isMaximized(): Promise<boolean>;
    };
  }
}
type BarActions = {
  toggle: () => void;
  newChat: () => void;
  search: () => void;
  data: () => void;
  models: () => void;
  home: () => void;
};

export function WindowBar({ actions }: { actions?: BarActions }) {
  const { locale, toggleLocale } = useLocale();
  const [native, setNative] = useState<Window["agentVerseWindow"]>();
  const [max, setMax] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [about, setAbout] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const editTarget = useRef<HTMLElement | null>(null);
  const tr = (zh: string, en: string) => locale === "en" ? en : zh;
  useEffect(() => {
    const bridge = window.agentVerseWindow;
    if (!bridge) return;
    setNative(bridge);
    const update = () => { void bridge.isMaximized().then(setMax).catch(() => {}); };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  useEffect(() => {
    const dismiss = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setMenu(null); };
    const press = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("dialog")) return;
      if (e.key === "Escape") { setMenu(null); setAbout(false); }
      if (actions && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === "k" || key === "b" || key === "n") {
          e.preventDefault();
          (key === "b" ? actions.toggle : key === "n" ? actions.newChat : actions.search)();
        }
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", press);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", press); };
  }, [actions]);

  const edit = (command: string) => () => {
    editTarget.current?.focus();
    document.execCommand(command);
  };
  const menus: [string, [string, () => void][]][] = actions ? [
    [tr("文件","File"), [[tr("新对话","New chat"), actions.newChat], ["DataLab", actions.data], [tr("模型设置","Models"), actions.models]]],
    [tr("编辑","Edit"), [[tr("撤销","Undo"),edit("undo")],[tr("重做","Redo"),edit("redo")],[tr("复制","Copy"),edit("copy")],[tr("全选","Select all"),edit("selectAll")],[tr("搜索会话","Search chats"),actions.search]]],
    [tr("视图","View"), [[tr("切换侧栏","Toggle sidebar"),actions.toggle],[tr("回到对话","Chat"), actions.home],[locale === "en" ? "简体中文" : "English",toggleLocale]]],
    [tr("帮助","Help"), [[tr("关于 AgentVerse","About AgentVerse"),() => setAbout(true)]]],
  ] : [];
  if (!actions && !native) return null;
  return <>
    <div ref={root} className="av-bar" data-native={Boolean(native)}>
      {actions && <>
        <button title={tr("切换侧栏","Toggle sidebar")+" (Ctrl+B)"} onClick={actions.toggle}><PanelLeft/></button>
        <button title={tr("后退","Back")} onClick={() => history.back()}><ChevronLeft/></button>
        <button title={tr("前进","Forward")} onClick={() => history.forward()}><ChevronRight/></button>
        {menus.map(([label, items], i) => <div key={label} className="av-anchor">
          <button className="av-menu-title" aria-expanded={menu === i} onMouseDown={e => {
            if (menu === null) editTarget.current = document.activeElement as HTMLElement;
            e.preventDefault();
          }} onClick={() => setMenu(menu === i ? null : i)}>{label}</button>
          {menu === i && <div className="av-popup" role="menu">{items.map(([name, fn]) =>
            <button key={name} role="menuitem" onMouseDown={e => e.preventDefault()} onClick={() => { setMenu(null); fn(); }}>{name}</button>
          )}</div>}
        </div>)}
      </>}
      <div className="av-drag" onMouseDown={e => {
        if (native && e.button === 0) {
          e.preventDefault();
          void (e.detail === 2 ? native.toggleMaximize() : native.startDragging());
        }
      }}/>
      {native && <div className="av-window-actions">
        <button title={tr("最小化","Minimize")} onClick={() => void native.minimize()}><Minus/></button>
        <button title={max ? tr("还原","Restore") : tr("最大化","Maximize")} onClick={() => void native.toggleMaximize()}>{max ? <svg viewBox="0 0 16 16"><rect x="2.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M5 3.6q0-1.1 1.4-1.1h5.7q1.4 0 1.4 1.4v5.7q0 1.4-1.3 1.4"/></svg> : <Square/>}</button>
        <button title={native.closeToTray ? tr("关闭到系统托盘","Hide in system tray") : tr("关闭","Close")} onClick={() => void native.close()}><X/></button>
      </div>}
    </div>
    {about && <div className="av-backdrop" onClick={() => setAbout(false)}>
      <section role="dialog" className="av-about" onClick={e => e.stopPropagation()}>
        <img src="/agentverse.svg" alt="" width="48" height="48"/><h2>AgentVerse 0.3.2</h2>
        <p>{tr("Ctrl+N 新建对话 · Ctrl+K 搜索 · Ctrl+B 切换侧栏", "Ctrl+N New chat · Ctrl+K Search · Ctrl+B Sidebar")}</p>
        <button onClick={() => setAbout(false)}>{tr("关闭","Close")}</button>
      </section>
    </div>}
  </>;
}
