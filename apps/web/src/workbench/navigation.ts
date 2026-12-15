import { Boxes, Headset, Megaphone, BriefcaseBusiness, ChartNoAxesCombined } from "lucide-react";

export const modules = [
  { id: "plane", name: "AgentPlane", en: "AgentPlane", icon: Boxes },
  { id: "guide", name: "智能导购助手", en: "Shopping assistant", icon: Headset },
  { id: "marketing", name: "内容营销 Agent", en: "Content marketing", icon: Megaphone },
  { id: "bizpilot", name: "BizPilot", en: "BizPilot", icon: BriefcaseBusiness },
  { id: "datalab", name: "DataLab", en: "DataLab", icon: ChartNoAxesCombined },
] as const;

export type View = "home" | (typeof modules)[number]["id"];
export function resolveView(path: string, hash: string): View {
  const id = hash.slice(1);
  return modules.find(item => item.id === id)?.id ?? (id === "home" || path !== "/data-tasks" ? "home" : "datalab");
}
