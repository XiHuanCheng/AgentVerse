"use client";

import { useEffect, useState } from "react";
import { usePopupMenu } from "./use-popup-menu";
import { Check, ChevronDown, Folder, FolderMinus, FolderPlus } from "lucide-react";
import { useLocale } from "../i18n/locale-context";
import { ChatGroupDialog } from "./ChatGroupDialog";
import type { ChatKey, useChatGroups } from "./chat-groups";

export function ComposerGroup({ chatKey, folders, draft = false }: {
  chatKey: ChatKey;
  folders: ReturnType<typeof useChatGroups>;
  draft?: boolean;
}) {
  const en = useLocale().locale === "en";
  const label = en ? "Choose group" : "选择分组";
  const { open, close, triggerProps, menuProps } = usePopupMenu("left");
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const current = folders.groups.find(group => pending ? group.id === pending : group.members.includes(chatKey));

  // Drafts have IDs before they appear in history. Only persist a membership
  // once the first message creates a session, so abandoned drafts leave no rows.
  useEffect(() => {
    if (draft || !pending) return;
    folders.move([chatKey], pending);
    setPending(null);
  }, [draft, pending, chatKey, folders]);

  const choose = (destination: string | null) => {
    if (draft) setPending(destination);
    else folders.move([chatKey], destination);
    close();
  };

  return <>
    <div className="av-anchor av-composer-group">
      <button type="button" className="av-icon" title={current?.name ?? label}
        aria-label={current ? label + " · " + current.name : label} {...triggerProps}>
        <Folder aria-hidden/><span>{current?.name ?? label}</span><ChevronDown aria-hidden/>
      </button>
      {open && <div aria-label={label} className="av-popup" {...menuProps}>
        {folders.groups.map(group => <button key={group.id} type="button" role="menuitemradio" tabIndex={-1}
          aria-checked={current === group} title={group.name} onClick={() => choose(group.id)}>
          <Folder aria-hidden/><span>{group.name}</span>{current === group && <Check className="ml-auto" aria-hidden/>}
        </button>)}
        {current && <button type="button" role="menuitem" tabIndex={-1} onClick={() => choose(null)}>
          <FolderMinus aria-hidden/>{en ? "Remove from group" : "移出分组"}
        </button>}
        <button type="button" role="menuitem" tabIndex={-1} onClick={() => { close(); setCreating(true); }}>
          <FolderPlus aria-hidden/>{en ? "New group" : "新建分组"}
        </button>
      </div>}
    </div>
    {creating && <ChatGroupDialog action={{ kind: "create" }} entries={[]} onClose={() => setCreating(false)}
      folders={{ ...folders, create(name) {
        const groupId = folders.create(name, draft ? [] : [chatKey]);
        if (draft) setPending(groupId);
        return groupId;
      } }}/>}
  </>;
}
