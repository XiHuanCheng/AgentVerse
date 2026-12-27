"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChartNoAxesCombined, Check, Folder, FolderMinus, FolderPlus, MessageSquare, Search, X } from "lucide-react";
import { useLocale } from "../i18n/locale-context";
import type { ChatGroup, ChatKey, useChatGroups } from "./chat-groups";
import type { ChatSession } from "./workspace-state";

export type ChatEntry = { key: ChatKey; session: ChatSession; pinned: boolean; group?: ChatGroup };
export type GroupAction =
  | { kind: "create" }
  | { kind: "rename" | "remove" | "add"; group: ChatGroup }
  | { kind: "move"; chat: ChatEntry };

export function ChatGroupDialog({ action, folders, entries, onClose }: {
  action: GroupAction;
  folders: ReturnType<typeof useChatGroups>;
  entries: ChatEntry[];
  onClose(): void;
}) {
  const en = useLocale().locale === "en";
  const tr = (zh: string, english: string) => en ? english : zh;
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [creating, setCreating] = useState(action.kind === "create" || (action.kind === "move" && !folders.groups.length));
  const [name, setName] = useState(action.kind === "rename" ? action.group.name : "");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ChatKey[]>(() => action.kind === "move" ? [action.chat.key] : []);
  const kind = creating ? "create" : action.kind;
  const group = "group" in action ? action.group : undefined;
  const naming = kind === "create" || kind === "rename";
  const duplicate = naming && folders.groups.some(g => g.id !== group?.id && g.name.toLowerCase() === name.trim().toLowerCase());
  const title = {
    create: tr("新建分组", "New group"),
    rename: tr("重命名分组", "Rename group"),
    remove: tr("删除分组", "Delete group"),
    move: tr("移动到分组", "Move to group"),
    add: tr("添加对话", "Add chats"),
  }[kind];
  const available = entries.filter(item => (!group || item.group !== group) &&
    item.session.title.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    dialog.current?.querySelector<HTMLInputElement>("input")?.select();
  }, [kind]);

  function moveTo(id: string | null) {
    folders.move(selected, id);
    onClose();
  }
  return <dialog ref={dialog} className="av-group-dialog" aria-labelledby={heading} onCancel={() => onClose()}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (naming && (!name.trim() || duplicate)) return;
      if (kind === "create") folders.create(name, selected);
      else if (action.kind === "rename") folders.rename(action.group.id, name);
      else if (action.kind === "remove") folders.remove(action.group.id);
      else if (action.kind === "add") folders.move(selected, action.group.id);
      onClose();
    }}>
      <header>
        <h2 id={heading}>{title}</h2>
        <button type="button" className="av-icon" aria-label={tr("关闭", "Close")} onClick={() => onClose()}><X/></button>
      </header>
      {action.kind === "move" && <div className="av-dialog-context truncate">{action.chat.session.title}</div>}
      {kind === "move" && action.kind === "move" ? <div className="av-group-options">
        {folders.groups.map(g => <button type="button" key={g.id} disabled={g === action.chat.group} onClick={() => moveTo(g.id)}>
          <Folder/><span className="truncate">{g.name}</span>{g === action.chat.group && <Check className="ml-auto"/>}
        </button>)}
        {action.chat.group && <button type="button" onClick={() => moveTo(null)}><FolderMinus/>{tr("移出分组", "Remove from group")}</button>}
        <button type="button" className="av-create-option" onClick={() => setCreating(true)}><FolderPlus/>{tr("新建分组", "New group")}</button>
      </div> : <>
        {naming && <label>{tr("分组名称", "Group name")}
          <input type="text" autoComplete="off" required maxLength={40} value={name}
            placeholder={tr("输入分组名称", "Enter a group name")} aria-invalid={duplicate}
            onChange={event => setName(event.target.value)}/>
          {duplicate && <span role="alert">{tr("已有同名分组", "This name is already in use")}</span>}
        </label>}
        {kind === "remove" && <div className="av-group-warning">
          {en ? `Delete “${group?.name}”? All chats will return to their original lists.`
            : `确定删除“${group?.name}”吗？对话会回到原来的列表，不会被删除。`}
        </div>}
        {(kind === "add" || (action.kind === "create" && entries.length > 0)) && <>
          <div className="av-group-selection">
            <span className="truncate">{group?.name ?? tr("添加对话（可选）", "Add chats (optional)")}</span>
            <small>{en ? `${selected.length} selected` : `已选 ${selected.length} 条`}</small>
          </div>
          <label className="av-group-search"><Search size={15}/>
            <input type="search" placeholder={tr("搜索对话", "Search chats")} aria-label={tr("搜索对话", "Search chats")}
              value={query} onChange={event => setQuery(event.target.value)}/>
          </label>
          <div className="av-group-options">
            {available.length === 0 && <div className="av-dialog-context">{tr("暂无可添加的对话", "No chats available")}</div>}
            {available.map(({ key, session, group: current }) => <label key={key}>
              <input type="checkbox" checked={selected.includes(key)} onChange={event => {
                setSelected(event.target.checked ? [...selected, key] : selected.filter(k => k !== key));
              }}/>
              {key.startsWith("data:") ? <ChartNoAxesCombined aria-label="DataLab"/> : <MessageSquare aria-label={tr("普通对话", "Chat")}/>}
              <span className="truncate" title={session.title}>{session.title}</span>
              {current && <small className="truncate" title={current.name}>{en ? `From ${current.name}` : `来自 ${current.name}`}</small>}
            </label>)}
          </div>
        </>}
        <footer>
          <button type="button" onClick={() => onClose()}>{tr("取消", "Cancel")}</button>
          <button type="submit" className={kind === "remove" ? "av-danger" : "av-confirm"}
            disabled={(naming && (!name.trim() || duplicate)) || (kind === "add" && !selected.length)}>
            {kind === "remove" ? tr("删除分组", "Delete group") : kind === "create" ? tr("创建", "Create")
              : kind === "add" ? tr("添加", "Add") : tr("保存", "Save")}
          </button>
        </footer>
      </>}
    </form>
  </dialog>;
}
