import type { ModelRoute } from "@datafoundry/contracts";
import type { Product } from "./types";

export type AmazonSite = "US" | "JP";

// Version 1 of the collector's interchange format. Keep marketplace identity separate
// from the operator's language and from the local catalog's SKU.
export interface AmazonSample {
  site: AmazonSite;
  asin: string;
  title: string;
  url: string;
  capturedAt: string;
  price?: number;
  sourcePrice?: number;
  currency?: "USD" | "JPY";
  rating?: number;
  reviewCount?: number;
  bullets: string[];
  positive: string[];
  negative: string[];
}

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
  limit: 10 | 20;
}
