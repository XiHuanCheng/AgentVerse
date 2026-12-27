import type { Language, Product } from "./types";
import { bathStyles } from "./amazonCatalog";

// The scene and product shots are the source photos. Other formats are rendered
// by scripts/marketing-samples.mjs so downloads match the preview offline.
export function imageOutput(product: Product, variant: string, language: Language): string {
  if (bathStyles.has(product.id)) return variant === "white" ? product.productUrl : product.imageUrl;
  switch (variant) {
    case "white": return product.productUrl;
    case "detail": return `/marketing/${product.id}-detail.webp`;
    case "poster": return `/marketing/${product.id}-poster-${language}.webp`;
    default: return product.imageUrl;
  }
}
