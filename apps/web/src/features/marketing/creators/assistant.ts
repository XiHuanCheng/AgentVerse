import { requestEnvelope } from "../../../lib/config-api/client";

export type AssistInput = {
  task: "invite" | "remind" | "review";
  locale: "zh-CN" | "en";
  product: string;
  reference?: string;
  sellingPoint?: string;
  price: number;
  goal: "orders" | "reach";
  creators: Array<{
    name: string;
    topic: string;
    video: string;
    angle?: string;
    fee: number;
    views?: number;
    clicks?: number;
    orders?: number;
    likes?: number;
    returns?: number;
    conversion?: number;
    returnRate?: number;
    strength?: number;
    reviewNote?: string;
    profit?: number;
    commission?: number;
    totalCost?: number;
  }>;
};

type Suggestion = { text: string; translation?: string };

export async function assist(input: AssistInput, signal: AbortSignal): Promise<Suggestion> {
  const result = await requestEnvelope<Suggestion>("/api/v1/marketing/creator-assist", {
    method: "POST",
    body: JSON.stringify(input),
    signal: AbortSignal.any([signal, AbortSignal.timeout(14_000)]),
  });
  if (typeof result?.text !== "string" || !result.text.trim() ||
      (input.task !== "review" && (typeof result.translation !== "string" || !result.translation.trim()))) {
    throw new Error("Invalid creator suggestion");
  }
  return result;
}
