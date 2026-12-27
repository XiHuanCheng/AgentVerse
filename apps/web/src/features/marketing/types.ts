import type { Translate } from "../../workbench/previews/shared";
export type { Translate };
import type { Tier } from "./selection";
import type { AmazonListing, AmazonPick, AmazonSample, AmazonSite, AmazonSku } from "./amazonTypes";
export type Vote = "up" | "down";
export type Kind = "image" | "video" | "copy";
export type AssetKind = "product" | "scene" | "video" | "copy" | "clip";
export type Language = "ja" | "vi" | "th" | "en";
export type Category = "furniture" | "home" | "rug" | "mat";
export type Scene = "living" | "bedroom" | "entry" | "bath" | "kitchen";
export type Tab = "overview" | "assets" | "studio" | "tasks" | "listings" | "alerts";
export interface Product {
  id: string; name: string; category: Category; scene: Scene; imageUrl: string;
  productUrl: string; videoUrl: string; sellingPoint: string; stock: number;
}
// The original workbench's shot and storyboard fields are kept editable.
export interface Shot { title: string; prompt: string; caption: string; seconds: number; reviewed?: boolean }
export interface Draft {
  amazonEdits?: { format: string; copies: Record<string, string>; prompts: Partial<Record<Kind, string>> };
  productId: string; kind: Kind; variant: string; channel: string; language: Language;
  messages?: { request: string; reply: string; vote?: Vote }[];
  spec?: string; boardId?: string; sellingPoint?: string; copyText?: string;
  videoReferenceId?: string; referenceFormat?: string; shotCount?: 5 | 6; boardKey?: string;
  prompt: string; style: string; shots: Shot[]; referenceId?: string; strategyId?: string; alertId?: string; redoId?: string;
}
export type Status = "queued" | "running" | "review" | "done" | "failed";
export interface Task {
  id: string; draft: Draft; created: number; duration: number; retries: number;
  status: Status; progress: number; title: string; result: Asset;
}
export interface Asset {
  feedbackId?: string;
  // Finished edits have their own timing, independent of the editable storyboard.
  renderedSeconds?: number;
  id: string; productId: string; title: string; kind: AssetKind; channel: string; language: Language;
  url: string; poster: string; prompt: string; copy: string; clipStart?: number; draft?: Draft;
}
export type Stage = "pending" | "making" | "ready" | "listed" | "fix" | "rejected";
export interface Strategy {
  amazonBrief?: { pick: AmazonPick; sku: AmazonSku; site: AmazonSite; samples: AmazonSample[] };
  amazonListing?: AmazonListing;
  tier?: Tier; stock?: number; sku?: string; spec?: string;
  id: string; productId: string; market: string; channel: string; language: Language;
  reason: string; point: string; price: string; offer: string; stage: Stage; assetIds: string[];
}
export interface Alert {
  id: string; strategyId: string; title: string; advice: string; metric: string; values: number[]; unit: string;
  level: "high" | "medium"; type: "ctr" | "conversion" | "stock" | "rating" | "compliance";
  status: "open" | "fixing" | "resolved";
}
export interface Workspace {
  t: Translate; products: Product[]; assets: Asset[]; tasks: Task[]; strategies: Strategy[]; alerts: Alert[];
  favorites: string[]; draft: Draft;
  feedback?: Record<string, Vote>; rate?(id: string, vote: Vote): void;
  setDraft(next: Draft): void;
  create(input: Partial<Draft>): void;
  submit(draft: Draft): void;
  viewAsset(id: string): void; favorite(id: string): void;
  review(id: string): void; retry(id: string): void; redo(id: string): void;
  regenerate?(taskId: string, edit: boolean): void;
  accept(strategy: Strategy): void; reject(id: string): void; publish(id: string): void;
  fix(id: string): void; resolve(id: string): void;
}
