import { requestEnvelope } from "../../lib/config-api/client";
import type { AmazonSample, AmazonSite } from "./amazonTypes";

const path = "/api/v1/marketing/amazon-collections";

export type CollectionSummary = {
  id: string;
  site: AmazonSite;
  title: string;
  count: number;
  capturedAt: string;
  savedAt: string;
  withReviews: number;
};
export type CollectionPage = { batches: CollectionSummary[]; hasMore: boolean };
export type CollectionQuery = { site: AmazonSite | ""; q: string; offset: number };
export type SaveReceipt = { saved: number; created: number };

export function listCollections(query: CollectionQuery, signal: AbortSignal) {
  const params = new URLSearchParams();
  if (query.site) params.set("site", query.site);
  if (query.q) params.set("q", query.q);
  params.set("offset", String(query.offset));
  return requestEnvelope<CollectionPage>(path + "?" + params, { cache: "no-store", signal });
}

export function readCollection(id: string, signal: AbortSignal) {
  return requestEnvelope<{ version: 1; items: AmazonSample[] }>(
    path + "/" + encodeURIComponent(id), { cache: "no-store", signal },
  );
}

export function saveCollection(items: AmazonSample[]) {
  return requestEnvelope<SaveReceipt>(path, {
    method: "POST", body: JSON.stringify({ version: 1, items }), signal: AbortSignal.timeout(15_000),
  });
}
