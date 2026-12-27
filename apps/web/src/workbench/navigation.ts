import {
  Boxes,
  Headset,
  Megaphone,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  PanelsTopLeft,
  UsersRound,
  Handshake,
  Factory,
  Truck,
  ReceiptText,
} from "lucide-react";

export const marketingModule = { id: "marketing", name: "内容营销 Agent", en: "Content marketing", icon: Megaphone } as const;
export const marketingPages = [
  { id: "marketing", name: "内容营销工作台", en: "Marketing workspace", icon: PanelsTopLeft },
  { id: "marketing-creators", name: "海外达人营销", en: "Global creator marketing", icon: UsersRound },
] as const;

export const bizpilotModule = { id: "bizpilot", name: "BizPilot", en: "BizPilot", icon: BriefcaseBusiness } as const;
export const bizpilotPages = [
  { id: "bizpilot-sales", name: "B 端销售", en: "B2B Sales", icon: Handshake },
  { id: "bizpilot-supply", name: "供应链采购", en: "Supply Chain", icon: Factory },
  { id: "bizpilot-logistics", name: "物流与海外仓", en: "Logistics & WMS", icon: Truck },
  { id: "bizpilot-finance", name: "财务核算", en: "Finance Ops", icon: ReceiptText },
] as const;

export const modules = [
  { id: "plane", name: "AgentPlane", en: "AgentPlane", icon: Boxes },
  { id: "guide", name: "智能导购助手", en: "Shopping assistant", icon: Headset },
  marketingModule,
  bizpilotModule,
  { id: "datalab", name: "DataLab", en: "DataLab", icon: ChartNoAxesCombined },
] as const;

export const visibleModules = modules.filter(item => item.id !== "plane");

export type MarketingPage = (typeof marketingPages)[number]["id"];
export type BizPilotPage = (typeof bizpilotPages)[number]["id"];
export type View = "home" | MarketingPage | BizPilotPage | (typeof modules)[number]["id"];

export function findDestination(id: string) {
  return (
    marketingPages.find(page => page.id === id) ??
    bizpilotPages.find(page => page.id === id) ??
    modules.find(item => item.id === id)
  );
}

export function resolveView(path: string, hash: string): View {
  const id = hash.slice(1);
  return findDestination(id)?.id ?? (id === "home" || path !== "/data-tasks" ? "home" : "datalab");
}
