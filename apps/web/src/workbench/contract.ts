import type { ReactNode } from "react";
import type { ChatSession, WorkspaceConfigItem } from "./workspace-state";

export type Models = {
  models: WorkspaceConfigItem[];
  modelId: string | null;
  onModel(id: string): void;
  configure(): void;
  loading: boolean;
};
export type WorkspaceShortcut = "task" | "files" | "kb" | "skill" | "mcp";

export type ShellProps = Models & {
  children: ReactNode;
  sidebarWidth: number;
  openShortcut?(target: WorkspaceShortcut): void;
  unavailableShortcuts?: WorkspaceShortcut[];
  dataSessions: ChatSession[];
  onDataSession(id: string): void;
  toggleData(): void;
  dataSearch(): void;
  leaveData(): void;
};
