import type { Language, Product } from "./types";

// The scene and product shots are the source photos. Other formats are rendered
// by scripts/marketing-samples.mjs so downloads match the preview offline.
export function imageOutput(product: Product, variant: string, language: Language): string {
  switch (variant) {
    case "white": return product.productUrl;
    case "detail": return `/marketing/${product.id}-detail.webp`;
    case "poster": return `/marketing/${product.id}-poster-${language}.webp`;
    default: return product.imageUrl;
  }
}
