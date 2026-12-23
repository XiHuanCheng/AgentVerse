import { requestEnvelope } from "../../lib/config-api/client";
import type { GeneratedListing } from "./amazonTypes";
import type { listingInput } from "./amazonListing";

export function requestAmazonListing(input: ReturnType<typeof listingInput>, signal: AbortSignal) {
  return requestEnvelope<GeneratedListing>("/api/v1/marketing/amazon-listing", {
    method: "POST", body: JSON.stringify(input), signal,
  });
}
