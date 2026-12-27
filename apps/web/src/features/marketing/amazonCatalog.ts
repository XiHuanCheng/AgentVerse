import type { Topic } from "./amazonEvidence";
import type { AmazonSite } from "./amazonTypes";
import type { Product, Translate } from "./types";

export type Terms = [price: number, cost?: number, listed?: boolean];
type Size = [width: number, length: number, stock: number, us: Terms, jp: Terms];
type Style = {
  name: [string, string];
  sellingPoint: [string, string];
  features: Topic[];
  profile?: "thin" | "thick";
  sizes: Size[];
};

// Amazon-only test stock. The first feature is the defining need for this
// style. Variant availability and listing status are independent by market.
export const bathStyles = new Map<string, Style>([
  ["bath-cloud", {
    name: ["云朵绒浴垫", "Cloud contour bath mat"],
    sellingPoint: ["云朵轮廓，柔软短绒脚感", "Cloud silhouette with a soft, short pile"],
    features: ["soft", "curves"],
    sizes: [[35, 55, 92, [18, 11], [2280, 1380]], [45, 70, 60, [24, 16], [2980, 1850]]],
  }],
  ["bath-reef", {
    name: ["珊瑚格吸水浴垫", "Coral check bath mat"],
    sellingPoint: ["棋盘格毛圈吸水，撞色包边", "Absorbent checkered loops with contrasting trim"],
    features: ["absorb"],
    sizes: [[40, 60, 85, [16, 10], [1980, 1190]], [50, 75, 36, [22, 15], [2680, 1770]]],
  }],
  ["bath-leaf", {
    name: ["叶脉防滑浴垫", "Leaf grip bath mat"],
    sellingPoint: ["叶脉纹路，点状防滑底", "Leaf motif with a dotted grip backing"],
    features: ["grip"],
    sizes: [[36, 60, 64, [19, 13], [2380, 1540]], [45, 65, 85, [23, 16], [2880, 1860]]],
  }],
  ["bath-wave", {
    name: ["海浪速干浴垫", "Tidal quick-dry bath mat"],
    sellingPoint: ["速干网面，双色波浪图案", "Quick-drying mesh with a two-tone wave pattern"],
    features: ["dry", "curves"],
    sizes: [[40, 60, 145, [18, 12, true], [2190, 1470, true]], [50, 80, 80, [26, 17], [3190, 2080]]],
  }],
  ["bath-arch", {
    name: ["拱门半圆浴垫", "Arched half-moon bath mat"],
    sellingPoint: ["半圆弧形，防滑背衬", "Half-moon shape with a grippy underside"],
    features: ["grip", "curves"],
    sizes: [[35, 70, 78, [21, 13], [2690, 1710]], [40, 80, 46, [25, 16], [3290, 2210]]],
  }],
  ["bath-mist", {
    name: ["雾蓝条纹浴垫", "Mist stripe bath mat"],
    sellingPoint: ["高低条纹吸水面，侧边挂环", "Raised absorbent stripes with a hanging loop"],
    features: ["absorb", "rib"],
    sizes: [[30, 45, 70, [15, 9, true], [1790, 1100]], [40, 60, 118, [19, 13], [2290, 1460]]],
  }],
  ["bath-loft", {
    name: ["奶油厚绒浴垫", "Loft plush bath mat"],
    sellingPoint: ["加厚柔软绒面，方格浮雕", "Thick, soft pile with a raised grid"],
    features: ["thin", "soft"], profile: "thick",
    sizes: [[40, 60, 118, [21, 14], [2580, 1630, true]], [50, 80, 57, [29, 19], [3680, 2390]]],
  }],
  ["bath-pine", {
    name: ["松绿薄边浴垫", "Pine low-profile bath mat"],
    sellingPoint: ["薄型锁边，平织纹理", "Low-profile bound edge and a flat weave"],
    features: ["thin", "woven"], profile: "thin",
    sizes: [[35, 50, 94, [16, 10], [1890, 1220]], [45, 60, 52, [22, 14], [2690, 1800]]],
  }],
  ["bath-knit", {
    name: ["暖沙针织浴垫", "Sand knit bath mat"],
    sellingPoint: ["保暖针织表面，菱形纹路", "Warm knitted surface with a diamond motif"],
    features: ["warm", "woven"],
    sizes: [[40, 65, 52, [23, 16], [2980, 1920, true]], [55, 85, 34, [31, 21], [3980, 2540]]],
  }],
]);

export function amazonCatalog(products: Product[], t: Translate): Product[] {
  const ids = new Set(products.map(p => p.id));
  const extra: Product[] = [];
  for (const [id, style] of bathStyles) {
    if (ids.has(id)) continue;
    extra.push({
      id, category: "mat", scene: "bath", name: t(...style.name), sellingPoint: t(...style.sellingPoint),
      stock: style.sizes.reduce((sum, size) => sum + size[2], 0),
      imageUrl: "/marketing/" + id + ".webp", productUrl: "/marketing/" + id + "-white.webp", videoUrl: "/marketing/bath.mp4",
    });
  }
  return products.concat(extra);
}

export function bathVariants(product: Product, site: AmazonSite) {
  const style = bathStyles.get(product.id);
  if (!style) return;
  let available = product.stock;
  return style.sizes.map(([width, length, inventory, us, jp]) => {
    const stock = Math.min(inventory, available);
    available -= stock;
    return {
      sku: "RH-" + product.id.toUpperCase() + "-" + width + length,
      spec: width + " × " + length + " cm", stock, terms: site === "US" ? us : jp,
    };
  });
}
