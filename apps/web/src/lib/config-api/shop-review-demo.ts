import type { ShopReviewReport } from "./shop-review";

export type ShopReviewDemoReport = ShopReviewReport & { revision: number };

export type ShopReviewDemoDraft = {
  diagnosis: string;
  action: string;
  replacementCreative: string;
};

type Period = { startDate: string; endDate: string };

export type ShopReviewDemoState = {
  prompt: string;
  promptSentAt?: string;
  report: ShopReviewDemoReport;
  draft: ShopReviewDemoDraft;
  approvedRevision?: number;
  approvedAt?: string;
  approvedBy?: string;
  turns?: Array<{
    id: string;
    user: string;
    assistant: string;
    profileName: string;
    assistantMessageId: string;
    userSentAt?: string;
    assistantRepliedAt?: string;
  }>;
  inspection: {
    toolCallId: string;
    messageId: string;
    repliedAt?: string;
    storeName: string;
    profileName: string;
    baseline: Period;
    comparison: Period;
    summary: string;
    diagnosis: string;
    signal: "decline" | "normal" | "insufficient";
    sales: { baseline: number; current: number; changePercent: number };
    visitors: { baseline: number; current: number };
  };
  execution?: {
    toolCallId: string;
    messageId: string;
    profileName: string;
    beforeCreative: string;
    afterCreative: string;
    executedAt: string;
  };
};

export type ShopReviewDemoResponse = { state: ShopReviewDemoState | null };

export type ShopReviewDemoCommand =
  | { action: "start"; prompt: string; modelProfileId?: string }
  | { action: "chat"; messageId: string; text: string; modelProfileId?: string }
  | { action: "save"; reportId: string; revision: number; draft: ShopReviewDemoDraft }
  | { action: "confirm"; reportId: string; revision: number }
  | { action: "execute"; reportId: string; revision: number; modelProfileId?: string };
