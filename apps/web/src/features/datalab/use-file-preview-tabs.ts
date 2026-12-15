import { useCallback, useState } from "react";
import type { WorkspacePreviewTab } from "./components/task-console/WorkspaceFilePreview";

type PreviewSession = { tabs: WorkspacePreviewTab[]; activeId: string | null; isOpen: boolean };
const emptyPreview: PreviewSession = { tabs: [], activeId: null, isOpen: false };

export function useFilePreviewTabs(sessionId: string | undefined) {
  const [bySession, setBySession] = useState<Record<string, PreviewSession>>({});
  const current = (sessionId ? bySession[sessionId] : undefined) ?? emptyPreview;

  const setSidebarOpen = useCallback((isOpen: boolean) => {
    if (!sessionId) return;
    setBySession((sessions) => {
      const group = sessions[sessionId] ?? emptyPreview;
      if (group.isOpen === isOpen) return sessions;
      return { ...sessions, [sessionId]: { ...group, isOpen } };
    });
  }, [sessionId]);

  const openTabs = useCallback((tabs: WorkspacePreviewTab[]) => {
    const active = tabs.at(-1);
    if (!sessionId || !active) return;
    setBySession((sessions) => {
      const next = new Map(sessions[sessionId]?.tabs.map((tab) => [tab.id, tab]));
      for (const tab of tabs) next.set(tab.id, tab);
      return { ...sessions, [sessionId]: { tabs: [...next.values()], activeId: active.id, isOpen: true } };
    });
  }, [sessionId]);

  const activate = useCallback((id: string) => {
    if (!sessionId) return;
    setBySession((sessions) => {
      const group = sessions[sessionId];
      if (!group?.tabs.some((tab) => tab.id === id) || group.activeId === id) return sessions;
      return { ...sessions, [sessionId]: { ...group, activeId: id } };
    });
  }, [sessionId]);

  const closeTab = useCallback((id: string) => {
    if (!sessionId) return;
    setBySession((sessions) => {
      const group = sessions[sessionId];
      if (!group) return sessions;
      const index = group.tabs.findIndex((tab) => tab.id === id);
      if (index === -1) return sessions;
      const tabs = group.tabs.filter((tab) => tab.id !== id);
      if (!tabs.length) return { ...sessions, [sessionId]: emptyPreview };
      const activeId = group.activeId === id ? tabs[Math.min(index, tabs.length - 1)].id : group.activeId;
      return { ...sessions, [sessionId]: { ...group, tabs, activeId } };
    });
  }, [sessionId]);

  const clearSession = useCallback((id: string) => {
    setBySession((sessions) => {
      if (!sessions[id]) return sessions;
      const next = { ...sessions };
      delete next[id];
      return next;
    });
  }, []);

  return { current, openTabs, activate, closeTab, setSidebarOpen, clearSession };
}
