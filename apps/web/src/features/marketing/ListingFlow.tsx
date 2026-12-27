import { ArrowRight } from "lucide-react";
import { Listings } from "./Listings";
import { AmazonSelection, type AmazonSession } from "./AmazonSelection";
import { AmazonListingProduction } from "./AmazonListingEditor";
import type { Route } from "./Marketing";
import type { Stage, Workspace } from "./types";
import css from "./marketing.module.css";

export type ListingStep = "pick" | "strategy" | "production";
const stages: Record<Exclude<ListingStep, "pick">, Stage[]> = {
  strategy: ["pending", "rejected"],
  production: ["making", "ready", "listed", "fix"],
};

export function ListingFlow({ w, route, go, close, amazon }: {
  amazon: AmazonSession;
  w: Workspace; route: Extract<Route, { tab: "listings" }>; go(route: Route): void;
  close(): void;
}) {
  const { t, strategies } = w;
  const step = route.step ?? "pick";
  const producing = step === "production"
    ? strategies.find(s => s.id === route.productionId && s.stage === "making") : undefined;
  const brief = producing?.amazonBrief;
  const steps: [ListingStep, string, string][] = [
    ["pick", t("选品分层", "Select products"), t("选款、定规格和层级", "Choose a product, variant and tier")],
    ["strategy", t("上品策略", "Listing strategy"), t("确认平台、售价和卖点", "Confirm platform, price and benefits")],
    ["production", t("制作上架", "Create & list"), t("生成 Listing，审核上架", "Draft, review and list")],
  ];
  return <>
    <nav className={css.steps} aria-label={t("上品流程", "Listing workflow")}>
      {steps.map(([value, label, hint], i) => <button key={value} type="button"
          aria-current={step === value ? "step" : undefined} onClick={() => {
            if (step !== value) go({ tab: "listings", step: value });
          }}>
        <span>{i + 1}</span><div><strong>{label}</strong><small>{hint}</small></div>
        {i < steps.length - 1 && <ArrowRight size={16} aria-hidden />}
      </button>)}
    </nav>
    {producing && brief ? <AmazonListingProduction key={producing.id} {...brief} t={t}
        pick={{ ...brief.pick, product: { ...brief.pick.product, sellingPoint: producing.point } }}
        onBack={() => go({ tab: "listings", step: "production" })}
        onConfirm={amazonListing => w.accept({ ...producing, amazonListing })}/>
      : step === "pick" ? <AmazonSelection t={t} products={w.products} session={amazon} resume={!route.analyze}
        strategies={strategies} open={item => {
          if (item.stage === "making" && item.amazonBrief) w.accept(item);
          else go({ tab: "listings", step: stages.strategy.includes(item.stage) ? "strategy" : "production", id: item.id });
        }}
        back={() => go({ tab: "overview" })}/>
      : <Listings key={step} w={w} stages={stages[step]}
          strategyId={route.id} filter={route.filter} batch={route.batch} close={close} />}
  </>;
}
