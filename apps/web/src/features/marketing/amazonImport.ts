import type { AmazonSample, AmazonSite } from "./amazonTypes";
export { importLimit, parseAmazonImport, productUrl } from "@datafoundry/contracts/amazon";

// Samples deliberately have no navigable URLs or real product identifiers.
export function exampleSamples(site: AmazonSite): AmazonSample[] {
  const rows = site === "US" ? [
    ["Coir front doormat 18 × 30 in", "Coconut fiber, removes dirt", "Scrapes mud off shoes", "Too thick under my door"],
    ["Low profile entryway door mat 45 × 75 cm", "Dirt trapping surface", "Cleans my shoes easily", "It catches on the door"],
    ["Washable bath mat", "Absorbent with non-slip backing", "Soft and dries quickly", "Slips on tile"],
    ["Non slip bathroom rug", "Water absorbent", "Soaks up water", "Takes too long to dry"],
    ["Kitchen runner mat", "Cushioned, long floor mat", "Comfortable while standing", "Too short"],
    ["Round wood side table", "Small spaces, rounded edge", "Perfect for my small apartment", ""],
  ] : [
    ["玄関マット ココヤシ 45×75cm", "泥落とし 天然繊維", "靴の砂がよく落ちる", "ドアに引っかかる"],
    ["薄型 玄関マット 45×75cm", "泥落とし", "汚れを落とす", "厚すぎてドアに引っかかる"],
    ["吸水バスマット", "吸水 滑り止め", "吸水性が良い", "滑りやすい"],
    ["浴室マット", "吸水 速乾", "柔らかい", "乾きにくい"],
    ["キッチンマット", "ロング クッション", "長さが良い", "短い"],
    ["木製サイドテーブル", "丸型 コンパクト", "省スペース", ""],
  ];
  return rows.map(([title, bullet, good, bad], i) => ({
    site, title, asin: "DEMO-" + (i + 1), url: "", capturedAt: "",
    price: (site === "US" ? [18.99, 21, 16, 18.99, 28, 49] : [2490, 1980, 2180, 2380, 3280, 6990])[i],
    bullets: [bullet], positive: [good], negative: bad ? [bad] : []
  }));
}
