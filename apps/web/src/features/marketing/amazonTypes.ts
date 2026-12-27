import type { ModelRoute } from "@datafoundry/contracts";
import type { Product } from "./types";
import type { Tier } from "./selection";
import type { AmazonSample, AmazonSite } from "@datafoundry/contracts/amazon";
export type { AmazonSample, AmazonSite } from "@datafoundry/contracts/amazon";

export interface AmazonSettings {
  site: AmazonSite;
  minMargin?: number;
  minProfit?: number;
  usdJpy?: number;
}

export interface AmazonTheme {
  name: string;
  mentions: number;
  claims: number;
  positive: number;
  negative: number;
  asins: string[];
}

export interface AmazonSku {
  sku: string;
  spec: string;
  stock: number;
  price: number;
  cost?: number;
  discount: number;
  profit?: number;
  margin?: number;
  listed: boolean;
  eligible: boolean;
  reason: string;
}

export interface AmazonPick {
  families?: string[][];
  breakdown?: { use: number; share: number; demand: number; advantage: number };
  product: Product;
  score: number;
  group: "new" | "live" | "backup" | "cost" | "excluded";
  action: string;
  reason: string;
  matches: string[];
  advantages: string[];
  skus: AmazonSku[];
  asins: string[];
}

export interface AmazonAnalysis {
  families?: string[][];
  themes: AmazonTheme[];
  picks: AmazonPick[];
}

export interface AmazonListing {
  title: string;
  bullets: string[];
  description: string;
  images: string;
  video: string;
}

export type ListingMode = ModelRoute;
export interface GeneratedListing {
  mode: ListingMode;
  model: string;
  listing: AmazonListing;
  evidence: { focus: string; review: string; verify: string };
  sources?: { positive?: string; negative?: string };
}

export interface AmazonBatch {
  samples: AmazonSample[];
  settings: AmazonSettings;
  demo: boolean;
  fromLibrary?: boolean;
  limit: 10 | 20;
}

// View state belongs to one analysis. Keep choices across workflow steps,
// separate from both the market data and the historical snapshots.
export interface AmazonView {
  group?: AmazonPick["group"];
  variants?: Record<string, string>;
  tiers?: Record<string, Tier>;
  adopted?: Record<string, string>;
}
