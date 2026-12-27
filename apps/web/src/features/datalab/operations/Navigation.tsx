"use client";

import type { OpsRecord, OpsView } from "@datafoundry/contracts";
import { ChevronRight, Globe2, Store } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocale } from "../../../i18n/locale-context";
import { PlatformIcon } from "./PlatformIcon";

const views: OpsView[] = ["overview", "amazon", "tiktok", "temu", "shopify"];
export const platformName = {
  overview: "经营总览", amazon: "亚马逊 Amazon", tiktok: "TikTok Shop", temu: "Temu", shopify: "Shopify 独立站",
} as const;
export type OpsLocation = {
  view: OpsView; sessionId?: string; shopId?:string; productId?:string;
  monitor?: "chat" | "analysis" | "ask";
};
export type OperationsNav = {
  location: OpsLocation | null;
  open: (where: OpsLocation) => void;
  xhsActive?: boolean;
  openXhs?: () => void;
};

export function OperationsMenu({ location, open, xhsActive = false, openXhs }: OperationsNav) {
  const id = useId();
  const en = useLocale().locale === "en";
  const board = location?.monitor === "chat" ? null : location;
  const active = Boolean(board) || xhsActive;
  const [expanded, setExpanded] = useState(active);
  useEffect(() => { if (active) setExpanded(true); }, [active, board?.view, board?.sessionId]);
  return (
    <div className="av-ops-tree">
      <button type="button" aria-expanded={expanded} aria-controls={id}
        data-selected={active}
        onClick={() => setExpanded(value => !value)}>
        <Globe2 aria-hidden/>{en ? "Global commerce" : "跨境平台运营"}<ChevronRight className="av-disclosure" aria-hidden/>
      </button>
      <div id={id} hidden={!expanded}>
        {views.map(view => (
          <button key={view} type="button" data-ops={view}
            aria-current={board?.view === view ? "page" : undefined}
            onClick={() => open({view})}>
            <PlatformIcon platform={view}/>
            {en ? ({ overview: "Overview", amazon: "Amazon", shopify: "Shopify" } as Partial<Record<OpsView,string>>)[view] ?? platformName[view] : platformName[view]}
          </button>
        ))}
        {openXhs && (
          <button type="button" data-ops="xhs"
            aria-current={xhsActive ? "page" : undefined}
            onClick={openXhs}>
            <Store aria-hidden/>
            {en ? "Xiaohongshu" : "小红书运营"}
          </button>
        )}
      </div>
    </div>
  );
}

function readLocation(key: string): OpsLocation | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!views.includes(saved?.view)) return null;
    return {view: saved.view,
      ...(saved.view === "tiktok" && ["chat","analysis","ask"].includes(saved.monitor) ? {monitor:saved.monitor} : {}),
      ...(typeof saved.shopId === "string" && typeof saved.productId === "string" ? {shopId:saved.shopId,productId:saved.productId} : {}),
      ...(typeof saved.sessionId === "string" && saved.sessionId ? {sessionId: saved.sessionId} : {})};
  } catch { return null; }
}

// External visits reset the panel. Changes made inside a visit keep the current
// composer and report mounted while updating the sidebar and reload target.
export function useOperationsNavigation(scope: string, remember: (record: OpsRecord) => void) {
  const key = "av.ops.location:" + scope;
  const [location, setLocation] = useState(() => readLocation(key));
  const [visit, setVisit] = useState(0);
  const generation = useRef(0);
  const open = useCallback((next: OpsLocation | null) => {
    setLocation(next);
    setVisit(++generation.current);
  }, []);
  const close = useCallback(() => open(null), [open]);
  const update = useCallback((next: OpsLocation) => {
    if (generation.current === visit) setLocation(next);
  }, [visit]);
  useEffect(() => {
    try {
      if (location) sessionStorage.setItem(key, JSON.stringify(location));
      else sessionStorage.removeItem(key);
    } catch { /* Storage can be disabled in private mode. */ }
  }, [key, location]);
  return { location, open, close, visit, update, remember };
}
