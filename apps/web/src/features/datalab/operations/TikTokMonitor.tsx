"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { X } from "lucide-react";
import type { ChatSession } from "../../../workbench/workspace-state";
import { useLocale } from "../../../i18n/locale-context";
import type { OperationsNav, OpsLocation } from "./Navigation";
import { PlatformIcon } from "./PlatformIcon";
import { tkAnalysis } from "./tiktok-data";
import css from "./TikTokMonitor.module.css";

const stages = ["alert", "reviewed", "fixed", "relisted", "verified"] as const;
export const monitorSteps = ["异常预警", "复盘", "整改", "重新上架", "七天复验"];
const actions = ["生成复盘", "确认整改", "重新上架", "七天复验", "查看结果"];
type Timeline = { times: string[]; read: boolean; title?: string; pinnedAt?: number; deleted?: boolean };
const incidentId = "local-tk-th-bath-20261213";
type Monitor = {
  session: ChatSession | null;
  rename: (title: string) => void;
  togglePin: () => void;
  remove: () => void;
  index: number;
  stage: typeof stages[number];
  action: string;
  times: string[];
  unread: boolean;
  inChat: boolean;
  showAnalysis: boolean;
  open: (where: NonNullable<OpsLocation["monitor"]>) => void;
  advance: () => void;
  replay: () => void;
};
const Context = createContext<Monitor | null>(null);
export const useTikTokMonitor = () => useContext(Context);
export const TikTokMonitorProvider = Context.Provider;

function start(read = false): Timeline {
  return { times: [new Date().toISOString()], read };
}
function loadTimeline(key: string): Timeline {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(saved?.times) && saved.times.length && saved.times.length <= stages.length &&
        saved.times.every((time: unknown) => typeof time === "string" && Number.isFinite(Date.parse(time)))) {
      return {
        times: saved.times, read: saved.read === true, deleted: saved.deleted === true,
        title: typeof saved.title === "string" ? saved.title : undefined,
        pinnedAt: Number.isFinite(saved.pinnedAt) ? saved.pinnedAt : undefined,
      };
    }
  } catch { /* Keep the demo usable without persistent browser storage. */ }
  return start();
}

// The workspace is keyed by identity. Project one alert into both histories, without
// registering it with the remote chat runtime or exposing automatic report threads.
export function useTikTokIncident(scope: string, nav: OperationsNav): Monitor | null {
  const en = useLocale().locale === "en";
  const id = "av.tk.tiktok-th.bath.20261213.v1:" + scope;
  const [timeline, setTimeline] = useState(() => loadTimeline(id));
  const inChat = nav.location?.monitor === "chat";
  const index = timeline.times.length - 1;
  useEffect(() => {
    if (inChat && (!timeline.read || timeline.deleted)) setTimeline(old => ({ ...old, read: true, deleted: false }));
  }, [inChat, timeline.read, timeline.deleted]);
  useEffect(() => {
    if (!tkAnalysis.triggered) return;
    try { localStorage.setItem(id, JSON.stringify(timeline)); } catch { /* Session memory only. */ }
  }, [id, timeline]);

  if (!tkAnalysis.triggered) return null;
  const unread = !timeline.read && !inChat;
  const latest = Date.parse(timeline.times[index]!);
  return {
    session: timeline.deleted ? null : {
      id: incidentId, threadId: incidentId, unread,
      title: timeline.title || (en ? "TikTok · Thailand conversion alert" : "TikTok · 泰国店转化预警"),
      createdAt: Date.parse(timeline.times[0]!), updatedAt: latest, lastMessageAt: latest,
      pinned: !!timeline.pinnedAt, pinnedAt: timeline.pinnedAt,
    },
    rename: title => { if (title.trim()) setTimeline(old => ({ ...old, title: title.trim() })); },
    togglePin: () => setTimeline(old => ({ ...old, pinnedAt: old.pinnedAt ? undefined : Date.now() })),
    remove: () => setTimeline({ ...start(true), deleted: true }),
    index, stage: stages[index]!, times: timeline.times, action: actions[index]!,
    unread, inChat,
    showAnalysis: nav.location?.monitor === "analysis" || nav.location?.monitor === "ask",
    open: monitor => nav.open({ view: "tiktok", shopId: "tiktok-th", productId: "bath", monitor }),
    advance: () => {
      const time = new Date().toISOString();
      setTimeline(old => old.times.length === index + 1 && index < stages.length - 1
        ? { ...old, read: true, times: [...old.times, time] } : old);
    },
    replay: () => setTimeline({ ...timeline, ...start(true) }),
  };
}

export function MonitorNotice() {
  const monitor = useTikTokMonitor();
  const en = useLocale().locale === "en";
  const [dismissed, dismiss] = useState(false);
  const visible = monitor?.unread && !dismissed;
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => dismiss(true), 12000);
    return () => clearTimeout(timer);
  }, [visible]);
  if (!monitor || !visible) return null;
  return <aside className={css.notice} role="status">
    <button type="button" onClick={() => monitor.open("chat")}>
      <strong><PlatformIcon platform="tiktok"/>TikTok Shop · {en ? "Thailand · Demo" : "泰国店 · 演练预警"}</strong>
      {en ? "Bath mat conversion" : "浴室吸水地垫 · 点击成交率"} {tkAnalysis.previous.clickConversion}% → {tkAnalysis.current.clickConversion}%
      <span>{en ? "Open monitoring chat" : "查看监控消息"} →</span>
    </button>
    <button type="button" aria-label={en ? "Dismiss alert" : "收起预警"} onClick={() => dismiss(true)}><X size={15}/></button>
  </aside>;
}
