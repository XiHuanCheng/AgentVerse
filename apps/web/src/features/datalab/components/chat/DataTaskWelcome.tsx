"use client";

import { useT } from "../../../../i18n/locale-context";
import { ChartNoAxesColumn, ReceiptText, Store, TrendingUp } from "lucide-react";
import { PlatformIcon } from "../../operations/PlatformIcon";

function DatabaseIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      className={className}
      aria-hidden
    >
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
      <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
    </svg>
  );
}

export type UseExamplePrompt = (prompt: string, template?: "tiktok-sql" | "shop-review-demo") => void;

export function DataTaskWelcomeScreen({
  onUsePrompt,
  tikTokAvailable,
  tikTokSelected,
  shopReviewSelected,
}: {
  onUsePrompt?: UseExamplePrompt;
  tikTokAvailable?: boolean;
  tikTokSelected?: boolean;
  shopReviewSelected?: boolean;
}) {
  const t = useT();
  const examplePrompts = [
    {
      title: t("welcome.channelSales"),
      icon: ChartNoAxesColumn,
      prompt: tikTokSelected ? t("welcome.tkChannelPrompt") : t("welcome.channelSalesPrompt"),
    },
    {
      title: t("welcome.analyzeTrends"),
      icon: TrendingUp,
      prompt: tikTokSelected ? t("welcome.tkTrendsPrompt") : t("welcome.analyzeTrendsPrompt"),
    },
    {
      title: t("welcome.productRefunds"),
      icon: ReceiptText,
      prompt: tikTokSelected ? t("welcome.tkRefundPrompt") : t("welcome.productRefundsPrompt"),
    },
  ];

  return (
    <div className="av-blank flex min-w-0 flex-1 flex-col items-center px-5 pt-8 text-center">
      <div className="av-welcome">
        <div>
          <img src="/agentverse.svg" alt="" width={44} height={44} />
          <h1>DataLab</h1>
        </div>
        <p>{t("welcome.title")}</p>
      </div>
      <div className="av-prompts" role="group" aria-label={t("welcome.useThisPrompt")}>
        {examplePrompts.map(({ title, prompt, icon: Icon }) => (
          <button
            key={title}
            type="button"
            title={prompt}
            onClick={() => onUsePrompt?.(prompt)}
            disabled={!onUsePrompt}
          >
            <Icon aria-hidden />
            {title}
          </button>
        ))}
      </div>
      <div className="av-prompts" role="group" aria-label={t("welcome.taskTemplates")}>
        {tikTokAvailable && (
          <button type="button" disabled={!onUsePrompt} title={t("welcome.tkSqlPrompt")}
            onClick={() => onUsePrompt?.(t("welcome.tkSqlPrompt"), "tiktok-sql")}>
            <PlatformIcon platform="tiktok" />{t("welcome.tkTask")}
          </button>
        )}
        <button type="button" disabled={!onUsePrompt} title={t("shopReviewDemo.prompt")}
          aria-pressed={shopReviewSelected}
          onClick={() => onUsePrompt?.(t("shopReviewDemo.prompt"), "shop-review-demo")}>
          <Store aria-hidden />{t("shopReviewDemo.title")}
        </button>
      </div>
      {shopReviewSelected ? (
        <p className="mt-5 mb-4 text-xs leading-5 text-muted">
          {t("welcome.demoHint")}{" "}
          <button type="button" className="underline" onClick={() => onUsePrompt?.("")}>
            {t("welcome.returnToChat")}
          </button>
        </p>
      ) : (
        <p className="mt-5 mb-4 text-xs leading-5 text-muted">
          {t("welcome.footerBeforeAt")}{" "}
          <kbd className="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[11px]">
            @
          </kbd>{" "}
          {t("welcome.footerAfterAt")}
        </p>
      )}
    </div>
  );
}

export function DatasourceChip({ datasourceId }: { datasourceId: string }) {
  return (
    <span className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted shadow-[var(--shadow-card)]">
      <DatabaseIcon className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate font-mono">{datasourceId}</span>
    </span>
  );
}

export function ChatInitializingState() {
  const t = useT();

  return (
    <div className="grid flex-1 place-items-center px-6">
      <div className="text-center">
        <div className="mx-auto mb-3 h-8 w-8 animate-pulse rounded-full bg-surface-subtle ring-1 ring-border" />
        <p className="text-sm text-muted">{t("chat.initializingSession")}</p>
      </div>
    </div>
  );
}
