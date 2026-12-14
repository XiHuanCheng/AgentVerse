"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ChevronDown, Copy, Download, PanelRight, Upload } from "lucide-react";
import { useLocale } from "../../../i18n/locale-context";
import { configApi } from "../../../lib/config-api/client";
import { triggerBlobDownload } from "../artifact-actions";
import { ShopReviewDemoExport } from "../components/chat/ShopReviewDemoExport";
import { restoreLines } from "./general-chat";

export function ContentsIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" aria-hidden>
    <circle cx="3" cy="4.5" r="1.7"/><circle cx="3" cy="11.5" r="1.7"/><path d="M8 4.5h5.5M8 11.5h5.5"/>
  </svg>;
}

export function Popover({ label, icon, children, above = false }: {
  label: string; icon: ReactNode; children: (close: () => void) => ReactNode; above?: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open,set] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (e: Event) => { if (!root.current?.contains(e.target as Node)) set(false); };
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") { set(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("keydown",close);
    return () => { document.removeEventListener("pointerdown",dismiss); document.removeEventListener("keydown",close); };
  }, [open]);
  return <div ref={root} className="av-anchor">
    <button type="button" ref={trigger} aria-controls={open ? id : undefined} className="av-icon" aria-label={label} title={label} aria-expanded={open} onClick={() => set(!open)}>{icon}</button>
    {open && <div id={id} className={"av-popup av-pop" + (above ? " av-above" : "")}>{children(() => { set(false); trigger.current?.focus(); })}</div>}
  </div>;
}

function ShareChat({ name, transcript, threadId, shop, limited, confirmExport }: { confirmExport?(): Promise<boolean>; name: string; limited?: boolean; transcript?: string; threadId?: string; shop?: boolean }) {
  const { locale } = useLocale();
  const en = locale === "en";
  const [message,setMessage] = useState("");
  const share = async (copy: boolean) => {
    try {
      const messages = transcript === undefined && threadId
        ? (await configApi.getSessionConversation(threadId, 200)).messages : [];
      const content = transcript ?? restoreLines(messages).map(row => row.role + "\n" + row.content).join("\n\n");
      if (!content) return setMessage(en ? "No messages yet" : "暂无可分享的记录");
      if (!copy && confirmExport && !await confirmExport()) return;
      if (copy) await navigator.clipboard.writeText(content);
      else triggerBlobDownload(new Blob(["\uFEFF" + content], { type: "text/plain;charset=utf-8" }), name.replace(/[^\p{L}\p{N} -]/gu,"_").slice(0,64) + ".txt");
      const success = copy ? en ? "Copied" : "已复制" : en ? "Exported" : "已导出";
      setMessage(success + (limited || messages.length >= 200 ? en ? " (last 200 messages)" : "（最近 200 条消息）" : ""));
    } catch { setMessage(en ? "Action failed" : "操作失败，请重试"); }
  };
  return <Popover label={en ? "Share" : "分享"} icon={<Upload/>}>{close => <>
    {shop && threadId ? <ShopReviewDemoExport threadId={threadId} className="av-export" onDownloaded={close}/> : <>
      {limited && <p>{en ? "Most recent 200 messages" : "仅包含最近 200 条消息"}</p>}
      <button onClick={() => void share(true)}><Copy/>{en ? "Copy conversation" : "复制对话"}</button>
      <button onClick={() => void share(false)}><Download/>{en ? "Export" : "导出记录"}</button>
      {message && <p role="status">{message}</p>}
    </>}
  </>}</Popover>;
}

type ChatHeaderProps = {
  title: string;
  menu?: (close: () => void) => ReactNode;
  share?: ComponentProps<typeof ShareChat>;
  outputs: ReactNode;
  sideLabel: string;
  sideOpen: boolean;
  onToggleSide: () => void;
};

export function ChatHeader({ title, menu, share, outputs, sideLabel, sideOpen, onToggleSide }: ChatHeaderProps) {
  return (
    <header className="av-heading">
      {menu ? (
        <Popover label={title} icon={<><b>{title}</b><ChevronDown size={13}/></>}>{menu}</Popover>
      ) : <b className="truncate">{title}</b>}
      {share && (
        <div className="av-actions">
          <ShareChat {...share}/>
          {outputs}
          <button type="button" className="av-icon" aria-label={sideLabel} title={sideLabel}
            aria-expanded={sideOpen} onClick={onToggleSide}>
            <PanelRight/>
          </button>
        </div>
      )}
    </header>
  );
}
