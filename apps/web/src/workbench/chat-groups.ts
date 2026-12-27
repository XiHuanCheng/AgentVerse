"use client";

import { useEffect, useState } from "react";
import { createClientId } from "./workspace-state";

export type ChatKey = `general:${string}` | `data:${string}`;
export type ChatGroup = { id: string; name: string; collapsed: boolean; members: ChatKey[] };

function isChatKey(value: unknown): value is ChatKey {
  return typeof value === "string" && /^(general|data):\S/.test(value);
}

function groupName(value: unknown, groups: ChatGroup[], except?: string) {
  if (typeof value !== "string") return "";
  const name = value.trim().slice(0, 40).trimEnd();
  return groups.some(g => g.id !== except && g.name.toLowerCase() === name.toLowerCase()) ? "" : name;
}

// Session lists load separately. Keep references to chats that haven't arrived yet.
function loadGroups(key: string): ChatGroup[] {
  const groups: ChatGroup[] = [];
  const assigned = new Set<ChatKey>();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(saved)) return [];
    for (const item of saved) {
      if (typeof item?.id !== "string" || !item.id.trim() || !Array.isArray(item.members)) continue;
      const name = groupName(item.name, groups);
      if (!name || groups.some(g => g.id === item.id)) continue;
      const members: ChatKey[] = [];
      for (const member of item.members) {
        if (!isChatKey(member) || assigned.has(member)) continue;
        assigned.add(member);
        members.push(member);
      }
      groups.push({ id: item.id, name, members, collapsed: item.collapsed === true });
    }
  } catch { /* Storage may be unavailable or corrupt. */ }
  return groups;
}

function moveChats(groups: ChatGroup[], keys: ChatKey[], dest: string | null) {
  const moving = new Set(keys.filter(isChatKey));
  if (!moving.size) return groups;
  return groups.map(group => {
    const remaining = group.members.filter(member => !moving.has(member));
    return group.id === dest
      ? { ...group, collapsed: false, members: [...moving, ...remaining] }
      : { ...group, members: remaining };
  });
}

export function useChatGroups(scopeKey: string) {
  const key = "agentverse:chat-groups:v1:" + scopeKey;
  const initial = () => ({ key, groups: loadGroups(key), changed: false });
  const [state, setState] = useState(initial);
  const [saveFailed, setSaveFailed] = useState(false);
  if (state.key !== key) {
    setState(initial());
    setSaveFailed(false);
  }

  useEffect(() => {
    if (!state.changed) return;
    try {
      localStorage.setItem(state.key, JSON.stringify(state.groups));
      setSaveFailed(false);
    } catch { setSaveFailed(true); }
  }, [state]);

  function update(target: string | null, change: (groups: ChatGroup[]) => ChatGroup[]) {
    setState(current => {
      if (current.key !== key) return current;
      if (target !== null && !current.groups.some(g => g.id === target)) return current;
      const groups = change(current.groups);
      return groups === current.groups ? current : { key, groups, changed: true };
    });
  }

  return {
    groups: state.groups,
    saveFailed,
    create(value: string, members: ChatKey[] = []) {
      const id = createClientId("group");
      update(null, groups => {
        const name = groupName(value, groups);
        if (!name) return groups;
        return moveChats([{ id, name, collapsed: false, members: [] }, ...groups], members, id);
      });
      return id;
    },
    rename(id: string, value: string) {
      update(id, groups => {
        const name = groupName(value, groups, id);
        return name ? groups.map(g => g.id === id ? { ...g, name } : g) : groups;
      });
    },
    remove(id: string) {
      update(id, groups => groups.filter(g => g.id !== id));
    },
    toggle(id: string) {
      update(id, groups => groups.map(g => g.id === id ? { ...g, collapsed: !g.collapsed } : g));
    },
    move(keys: ChatKey[], dest: string | null) {
      update(dest, groups => moveChats(groups, keys, dest));
    },
  };
}
