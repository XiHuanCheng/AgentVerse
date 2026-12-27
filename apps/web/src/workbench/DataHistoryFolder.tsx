"use client";

import { ChevronRight, Folder, FolderOpen, Search } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useLocale } from "../i18n/locale-context";

export function DataHistoryFolder({ name, count, open, onToggle, onSearch, actions, children }: {
  name?: string;
  actions?: ReactNode;
  count: number;
  open: boolean;
  onToggle(): void;
  onSearch?(): void;
  children: ReactNode;
}) {
  const id = useId();
  const en = useLocale().locale === "en";
  const title = name ?? (en ? "DataLab chats" : "DataLab 数据对话记录");
  const search = en ? "Search DataLab chats" : "搜索数据对话";
  const FolderIcon = open ? FolderOpen : Folder;
  return <div className="av-data-folder">
    <div className="av-folder-heading">
      <button type="button" className="av-folder-toggle" aria-label={title} title={title}
        aria-controls={id} aria-expanded={open} onClick={onToggle}>
        <FolderIcon aria-hidden className="av-folder-icon"/>
        <span>{title}</span>
        <small>{count}</small>
        <ChevronRight aria-hidden className="av-disclosure"/>
      </button>
      {actions}
      {onSearch && <button type="button" className="av-find-data" title={search}
        aria-label={search} onClick={onSearch}><Search aria-hidden size={14}/></button>}
    </div>
    <div id={id} hidden={!open}>{open && children}</div>
  </div>;
}
