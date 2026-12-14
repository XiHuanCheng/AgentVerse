import { ArrowRight } from "lucide-react";
import { Listings } from "./Listings";
import { Selection } from "./SelectionPage";
import type { Route } from "./Marketing";
import type { Tier } from "./selection";
import type { Stage, Workspace } from "./types";
import css from "./marketing.module.css";

export type ListingStep = "pick" | "strategy" | "production";
const stages: Record<Exclude<ListingStep, "pick">, Stage[]> = {
  strategy: ["pending", "rejected"],
  production: ["making", "ready", "listed", "fix"],
};

export function ListingFlow({ w, route, go, close, add }: {
  w: Workspace; route: Extract<Route, { tab: "listings" }>; go(route: Route): void;
  close(): void; add(picks: Record<string, Tier>): void;
}) {
  const { t, strategies } = w;
  const step = route.step ?? "pick";
  const steps: [ListingStep, string, string][] = [
    ["pick", t("选品分层", "Select products"), t("评估需求、毛利和库存", "Review demand, margin and stock")],
    ["strategy", t("上品策略", "Listing strategy"), t("确认平台、售价和卖点", "Confirm platform, price and benefits")],
    ["production", t("制作上架", "Create & list"), t("审核素材，模拟发布", "Review assets and simulate launch")],
  ];
  function open(id: string) {
    const item = strategies.find(s => s.id === id);
    if (item) go({ tab: "listings", step: stages.strategy.includes(item.stage) ? "strategy" : "production", id });
  }
  return <>
    <nav className={css.steps} aria-label={t("上品流程", "Listing workflow")}>
      {steps.map(([value, label, hint], i) => <button key={value} type="button"
        aria-current={step === value ? "step" : undefined} onClick={() => go({ tab: "listings", step: value })}>
        <span>{i + 1}</span><div><strong>{label}</strong><small>{hint}</small></div>
        {i < steps.length - 1 && <ArrowRight size={16} aria-hidden />}
      </button>)}
    </nav>
    {step === "pick" ? <Selection w={w} back={() => go({ tab: "overview" })} open={open} add={add} />
      : <Listings key={step} w={w} stages={stages[step]}
          strategyId={route.id} filter={route.filter} batch={route.batch} close={close} />}
  </>;
}
