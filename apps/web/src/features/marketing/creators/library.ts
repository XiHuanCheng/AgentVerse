import { generateBoard, makeDraft } from "../draft";
import { loadDemo, present, storageKey } from "../service";
import type { Asset, Product, Translate } from "../types";
import type { Creator } from "./campaign";
import { pricing } from "./economics";
import type { Sku } from "./bundles";

export type Item = "wagon" | "throw";
type Offer = { product: Product; price: number; assets: Asset[] };

// Keep the campaign-only SKU out of the original catalog and its listing plans.
function wagonOffer(t: Translate): Offer {
  const camp = "/marketing/creators/wagon.webp";
  const soccer = "/marketing/creators/soccer.webp";
  const product: Product = {
    id: "wagon", name: t("户外折叠推车", "Folding utility wagon"), category: "home", scene: "entry",
    sellingPoint: t("折叠收纳，方便搬运营地装备和球具", "Folds for storage and carries camping or sports gear"),
    imageUrl: camp, productUrl: camp, videoUrl: "", stock: 240,
  };
  const scene = (id: string, title: string, url: string): Asset => ({
    id, title, productId: product.id, kind: "scene", language: "en", channel: "TikTok",
    url, poster: url, prompt: title, copy: "",
  });
  return {
    product, price: pricing.wagon.price,
    assets: [
      scene("wagon-camp", t("户外露营", "Campsite"), camp),
      scene("wagon-soccer", t("家庭球赛", "Soccer sidelines"), soccer),
    ],
  };
}

export function library(scopeKey: string, t: Translate): Record<Sku, Offer> {
  const { products, assets } = present(loadDemo(storageKey(scopeKey), t), t);
  // The workbench lists approved jobs before its samples. Keep the first copy
  // of each photo so the operator gets their own approved version when available.
  function fromStudio(id: Exclude<Sku, "wagon">): Offer {
    const product = products.find(p => p.id === id)!;
    const photos = new Map<string, Asset>();
    for (const asset of assets) {
      if (asset.productId !== product.id || (asset.kind !== "product" && asset.kind !== "scene")) continue;
      if (asset.draft?.variant !== "poster" && !photos.has(asset.url)) photos.set(asset.url, asset);
    }
    const references = [...photos.values()].sort((a, b) => Number(b.kind === "scene") - Number(a.kind === "scene"));
    return { product, price: pricing[id].price, assets: references };
  }
  return {
    wagon: wagonOffer(t), throw: fromStudio("throw"), chair: fromStudio("chair"),
    pillow: fromStudio("pillow"), oak: fromStudio("oak"), vase: fromStudio("vase"),
  };
}

// Use the studio's five-shot timing and copy distribution. These are English
// directions for the US creator, independent of the operator's interface locale.
export function shootingBrief(product: Product, creator: Creator, t: Translate): string {
  const wagon = product.id === "wagon";
  const lines = [
    wagon ? "#ad · Show the gear you need to move." : "#ad · Start with a wide shot before adding the throw.",
    wagon ? "Cut to the folded utility wagon beside the gear." : "Unfold the fringed knit throw on camera.",
    creator.angleEn,
    wagon ? "Show the empty wagon folding down in one continuous shot." : "Pan across the chunky knit and fringed edge.",
    wagon ? 'Close on the wagon with “See the product link”.' : 'Close on the throw with “See the product link”.',
  ];
  const draft = makeDraft(product, {
    kind: "video", variant: "feature", referenceFormat: "feature", shotCount: 5,
    channel: "TikTok", language: "en", prompt: creator.angleEn, copyText: lines.join("\n"),
  }, t);
  const board = generateBoard(product, draft, t);
  let start = 0;
  return board.shots.map(({ seconds, caption }) => {
    const end = start + seconds;
    const line = `${start}–${end}s  ${caption}`;
    start = end;
    return line;
  }).join("\n");
}
