import type { ReactNode } from "react";
import type { ChatSession, WorkspaceConfigItem } from "./workspace-state";

export type Models = {
  models: WorkspaceConfigItem[];
  modelId: string | null;
  onModel(id: string): void;
  configure(): void;
  loading: boolean;
};
export type ShellProps = Models & {
  children: ReactNode;
  sidebarWidth: number;
  dataSessions: ChatSession[];
  onDataSession(id: string): void;
  toggleData(): void;
  dataSearch(): void;
  leaveData(): void;
};
