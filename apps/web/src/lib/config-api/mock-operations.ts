export type MockOperationsAction = "start" | "confirm_report" | "execute" | "replay";

export type MockOperationsMetrics = {
  sales: number;
  views: number;
  likes: number;
  shares: number;
};

export type MockOperationsReportDto = {
  id: string;
  title: string;
  storeName: string;
  summary: string;
  filename: string;
  html: string;
  current: MockOperationsMetrics;
};

export type MockOperationsState = {
  status: "report_ready" | "report_confirmed" | "executed" | "reviewed";
  report: MockOperationsReportDto;
  strategy: {
    productName: string;
    planName: string;
    beforeCreative: string;
    afterCreative: string;
  };
  execution?: { id: string; executedAt: string; currentCreative: string };
  review?: { periodLabel: string; summary: string; metrics: MockOperationsMetrics };
};

export type MockOperationsResponse = { state: MockOperationsState | null };
