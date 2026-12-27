"use client";

import { useId, useState } from "react";
import { planeTabs } from "../features/plane";
import { GuideWorkspace, guideTabs } from "../features/guide";
import { CreatorWorkspace, Marketing } from "../features/marketing";
import type { BizPilotPage, MarketingPage } from "./navigation";
import { BizPilotWorkspace, bizTabs, type BizRoleId } from "../features/bizpilot";
import css from "./previews/preview.module.css";

const previews = { plane: planeTabs, guide: guideTabs, bizpilot: bizTabs };

type PreviewProps = { module: keyof typeof previews; locale: "zh-CN" | "en" };

const bizpilotRoleByView: Record<BizPilotPage | "bizpilot", BizRoleId> = {
  bizpilot: "sales_b2b",
  "bizpilot-sales": "sales_b2b",
  "bizpilot-supply": "supply_chain",
  "bizpilot-logistics": "logistics_wms",
  "bizpilot-finance": "finance_ops",
};

export default function ModuleContent({ module, locale, scopeKey, creatorActions }: {
  module: PreviewProps["module"] | MarketingPage | BizPilotPage; locale: PreviewProps["locale"]; scopeKey?: string;
  creatorActions?: HTMLDivElement | null;
}) {
  if (module === "marketing-creators") return <CreatorWorkspace toolbar={creatorActions} key={scopeKey} scopeKey={scopeKey ?? "preview"} locale={locale} />;
  if (module === "marketing") return <Marketing key={scopeKey} scopeKey={scopeKey ?? "preview"} locale={locale} />;
  if (module === "guide") return <GuideWorkspace locale={locale} />;
  if (
    module === "bizpilot" ||
    module === "bizpilot-sales" ||
    module === "bizpilot-supply" ||
    module === "bizpilot-logistics" ||
    module === "bizpilot-finance"
  ) {
    const role = bizpilotRoleByView[module];
    return <BizPilotWorkspace key={role} role={role} locale={locale} />;
  }
  return <PreviewTabs key={module} module={module} locale={locale} />;
}

function PreviewTabs({ module, locale }: PreviewProps) {
  const [tab, setTab] = useState(0);
  const id = useId();
  const t = (zh: string, en: string) => locale === "en" ? en : zh;
  const tabs = previews[module](t);
  return (
    <section className={css.preview}>
      <header className={css.header}>
        <div role="tablist" aria-label={t("功能预览", "Preview sections")} className={css.tabs}>
          {tabs.map(([label], index) => (
            <button key={index} type="button" role="tab" id={`${id}-${index}`}
              aria-selected={tab === index} aria-controls={id} tabIndex={tab === index ? 0 : -1}
              onClick={() => setTab(index)}
              onKeyDown={event => {
                const targets: Record<string, number> = {
                  Home: 0, End: tabs.length - 1,
                  ArrowRight: (index + 1) % tabs.length,
                  ArrowLeft: (index + tabs.length - 1) % tabs.length,
                };
                if (!(event.key in targets)) return;
                event.preventDefault();
                setTab(targets[event.key]);
                document.getElementById(`${id}-${targets[event.key]}`)?.focus();
              }}>
              {label}
            </button>
          ))}
        </div>
        <span className={css.disclaimer}>{t("功能预览 · 示例数据", "Preview · Sample data")}</span>
      </header>
      <div key={tab} className={css.viewport} role="tabpanel" tabIndex={0}
        id={id} aria-labelledby={`${id}-${tab}`}>
        <div className={css.content}>{tabs[tab][1]}</div>
      </div>
    </section>
  );
}
