import { expect, it } from "vitest";
import { catalog } from "./data";
import { amazonCatalog } from "./amazonCatalog";
import { exampleSamples } from "./amazonImport";
import { amazonPayPrice, amazonPriceSummary, analyzeAmazon } from "./amazonMatch";
import type { AmazonSample, AmazonSettings } from "./amazonTypes";
import type { Translate } from "./types";

const zh: Translate = s => s;
const en: Translate = (_, s) => s;
const defaults: AmazonSettings = { site: "US", minMargin: 15, minProfit: 3 };

function sample(title: string, other: Partial<AmazonSample> = {}): AmazonSample {
  return { title, site: "US", asin: "B000000001", url: "", capturedAt: "2026-01-01T00:00:00Z",
    bullets: [], positive: [], negative: [], ...other };
}
function run(samples: AmazonSample[], settings = defaults, t = zh) {
  return analyzeAmazon(samples, catalog(t), settings, t);
}

const inventory = amazonCatalog(catalog(zh), zh);
const japan = { site: "JP", minMargin: 15, minProfit: 300 } as const;
const mats = ["浴室吸水地垫 防滑", "速干浴垫 柔软", "浴垫 厚手", "バスマット 薄手 暖かい"]
  .map((title, i) => sample(title, { site: "JP", asin: "B00000000" + i }));

it.each([
  { name: "US demo", rows: exampleSamples("US"), settings: defaults },
  { name: "JP demo", rows: exampleSamples("JP"), settings: japan },
  { name: "JP specialist catalog", rows: mats, settings: japan },
])("matches seven new and three live styles with distinct inventory for $name", ({ rows, settings }) => {
  const { picks } = analyzeAmazon(rows, inventory, settings, zh);
  expect(picks.filter(p => p.group === "new")).toHaveLength(7);
  expect(picks.filter(p => p.group === "live")).toHaveLength(3);
  expect(new Set(picks.map(p => p.product.imageUrl)).size).toBe(10);
  expect(new Set(picks.flatMap(p => p.skus.map(s => s.sku))).size).toBe(20);
  for (const pick of picks) {
    expect(pick.skus[0].eligible).toBe(true);
    expect(pick.skus.some(s => s.listed)).toBe(pick.group === "live");
    expect(pick.skus.reduce((n, s) => n + s.stock, 0)).toBe(pick.product.stock);
    expect(pick.asins.every(asin => rows.some(s => s.asin === asin))).toBe(true);
  }
});

it("keeps the extended range subject to evidence, available stock and profit floors", () => {
  const matched = (rows: AmazonSample[]) => analyzeAmazon(rows, inventory, japan, zh).picks;
  expect(matched([mats[0], mats[0]]).map(p => p.product.id)).toEqual(["bath"]);
  expect(matched([sample("Mouse mat", { site: "JP" })])).toEqual([]);
  expect(matched(mats.slice(0, 2)).some(p => p.product.id === "bath-knit")).toBe(false);
  expect(matched(mats.slice(0, 3)).filter(p => p.product.id === "bath-loft")).toHaveLength(1);
  expect(matched(mats.slice(0, 3)).some(p => p.product.id === "bath-pine")).toBe(false);
  for (const item of analyzeAmazon(mats, inventory, { ...japan, minProfit: 99999 }, zh).picks) {
    expect(item.group).toBe("excluded");
  }
  const empty = inventory.map(p => ({ ...p, stock: 0 }));
  expect(analyzeAmazon(mats, empty, japan, zh).picks.every(p => p.group === "excluded")).toBe(true);
});

it.each([
  ["Coir Doormat, Heavy Duty Front Door Mat, Non-Slip, Dirt Trapper", "entry"],
  ["室内室外入户地垫 吸水 防滑，低调设计，深灰色 45 × 75 厘米", "entry"],
  ["防滑门垫 可机洗", "entry"],
  ["玄関マット 屋外 薄型 泥落とし ヤシ 60×90cm", "entry"],
  ["Bath Rugs for Bathroom, Super Soft Absorbent Ribbed Bath Mat", "bath"],
  ["浴室防滑垫 吸水速干", "bath"],
  ["バスマット 吸水 速乾 滑り止め", "bath"],
  ["Kitchen Mats for Floor, Cushioned Anti-Fatigue Standing Rugs", "runner"],
  ["キッチンマット ロング 厚手", "runner"],
  ["Decorative throw pillow", "pillow"],
  ["Walnut nightstand with drawer", "night"],
  ["Walnut side table for small spaces", "oak"],
  ["Clay vase for a bedside table", "vase"],
  ["Comfy accent chair with arms", "chair"],
  ["Curved bouclé sofa with soft cushions", "sofa"],
  ["Soft throw blanket for the couch", "throw"],
  ["Soft plush area rug", "rug"],
  ["Round woven jute rug", "jute"],
  ["黄麻编织圆毯", "jute"],
  ["ふわふわ シャギーラグ", "rug"],
  ["Round plush bathroom rug", "bath"],
])("routes %s only to the relevant catalog product", (title, id) => {
  const { picks } = run([sample(title)]);
  expect(picks.map(p => p.product.id)).toEqual([id]);
  expect(picks[0].skus).toHaveLength(2);
  expect(new Set(picks[0].skus.map(s => s.sku)).size).toBe(2);
  expect(picks[0].skus.reduce((sum, s) => sum + s.stock, 0)).toBe(picks[0].product.stock);
});

it("keeps weak evidence in backups and never fills unsupported categories", () => {
  const generic = run([sample("Non-slip, washable floor mats")]);
  expect(generic.picks.length).toBeGreaterThan(0);
  expect(generic.picks.every(p => p.group === "backup")).toBe(true);
  for (const title of ["Non-slip mouse mat", "防滑手机壳", "Kitchen timer", "Sofa covers", "Rug pad for area rugs",
    "Reusable rug grippers for round area rugs", "Carpet cleaner for plush rugs", "地毯防滑贴"]) {
    expect(run([sample(title)]).picks).toEqual([]);
  }
  expect(run([])).toEqual({ picks: [], themes: [] });
});

it("interprets translated search titles on a Japanese site without synthesizing reviews", () => {
  const rows = ["防滑 玄关垫 吸水除泥 60厘米×90厘米", "门前垫 防泥 耐用 90x60厘米", "入口垫 可机洗 除沙"]
    .map((title, i) => sample(title, { site: "JP", asin: "B00000000" + i, price: 2480 }));
  const { themes, picks } = run(rows, { site: "JP" });
  expect(themes[0]).toMatchObject({ name: "刮沙除尘", mentions: 3, claims: 3, positive: 0, negative: 0 });
  expect(picks).toHaveLength(1);
  expect(picks[0].matches).toEqual(["刮沙除尘"]);
  expect(picks[0].skus[0].sku).toBe("RH-ENTRY-6090");
});

it("does not prioritize a title-only match or promote unverified recurring claims", () => {
  const rows = [sample("Coir doormat, catches dirt, non slip"), sample("Coir doormat, non slip", { asin: "B000000002" })];
  const [pick] = run(rows).picks;
  expect(pick.score).toBeGreaterThanOrEqual(70);
  expect(pick.action).toBe("小批试卖");
  expect(pick.reason).toContain("2 款提到「椰棕纤维」");
  expect(pick.reason).toContain("上架前核实「防滑抓地」");
  expect(pick.matches).not.toContain("防滑抓地");
  const verified = rows.map(row => ({ ...row, title: "Coir doormat" }));
  expect(run(verified).picks[0].action).toBe("小批试卖");
  expect(run(verified.map(row => ({ ...row, positive: ["Catches dirt"] }))).picks[0].action).toBe("优先上架");
});

it("deduplicates each source per ASIN, keeps the signals separate and never reads ratings as reviews", () => {
  const first = sample("Non-slip bath mat", { positive: ["Grippy", "does not slip"], reviewCount: 551 });
  const result = run([
    first, first, { ...first, bullets: ["Non skid", "Anti-slip"], negative: ["slippery", "slides away"] },
    sample("Bath Mat", { asin: "B000000002", negative: ["Slips on tile"] }),
    sample("Bath Mat", { asin: "B000000003", reviewCount: 343 }),
    sample("Bath Mat", { asin: "B000000004", site: "JP", negative: ["滑る"] }),
  ]);
  expect(result.themes).toEqual([{
    name: "防滑抓地", mentions: 2, claims: 1, positive: 1, negative: 2, asins: ["B000000001", "B000000002"],
  }]);
  expect(result.picks[0].asins).toEqual(["B000000001", "B000000002", "B000000003"]);
  expect(result.picks[0].advantages).toEqual(["防滑抓地"]);
  const scored = result.picks[0];
  expect(scored.breakdown?.advantage).toBe(5);
  expect(Object.values(scored.breakdown!).reduce((sum, n) => sum + n, 0)).toBe(scored.score);
});

it("distinguishes market demand from actual verified features, including in mixed imports", () => {
  const rows = [sample("Doormat", { negative: ["slippery, too thick"] }),
    sample("Doormat", { asin: "B000000002", negative: ["too thick, slides a lot"] }),
    sample("Bath Mat", { asin: "B000000003", positive: ["Absorbs well"] })];
  const { picks } = run(rows);
  const door = picks.find(p => p.product.id === "entry")!;
  expect(door.matches).toEqual([]);
  expect(door.advantages).toEqual([]);
  expect(door.asins).toEqual(["B000000001", "B000000002"]);
  expect(picks.find(p => p.product.id === "bath")!.advantages).toEqual([]);
  const complaints = run([sample("Bath mats", { negative: ["slips"] })]).picks[0];
  expect(complaints.matches).toEqual([]);
  expect(complaints.advantages).toEqual([]);
  const incidental = run([sample("Doormat", { negative: ["The coir sheds"] }),
    sample("Doormat", { asin: "B000000002", negative: ["Coir is too thick"] })]);
  expect(incidental.picks[0].advantages).toEqual([]);
  expect(incidental.themes.find(t => t.name === "椰棕纤维")?.negative).toBe(2);
});

it("prioritizes real demand over the old score, with no impact from the display locale", () => {
  const woven = [sample("Round braided jute area rug", { positive: ["Beautiful woven design"] })];
  const plush = sample("Living room rug", { asin: "B000000002", bullets: ["Soft, plush pile"] });
  expect(run([plush]).picks.map(p => p.product.id)).toEqual(["rug"]);
  const mixed = run([...woven, plush]).picks;
  expect(mixed.flatMap(p => p.skus)).toHaveLength(4);
  expect(mixed.find(p => p.product.id === "jute")?.asins).toEqual([woven[0].asin]);
  expect(mixed.find(p => p.product.id === "rug")?.asins).toEqual([plush.asin]);
  expect(run(woven, defaults, en).picks.map(p => [p.product.id, p.score]))
    .toEqual(run(woven).picks.map(p => [p.product.id, p.score]));
  const rich = run([sample("Soft woven warm rug, non-slip. Washable, thin, round, dries quickly, durable, absorbs dirt, ribbed jute")]);
  expect(rich.themes).toHaveLength(10);
});

it("switches the preferred local SKU with size, locale and cost viability, without copying competitor prices", () => {
  const large = sample('Front Door Mat, 24" x 36", catches dirt', { price: 8.01 });
  const [entry] = run([large]).picks;
  expect(entry).toMatchObject({ group: "new", matches: ["刮沙除尘"] });
  expect(entry.skus[0]).toMatchObject({ sku: "RH-ENTRY-6090", price: 25, cost: 20, discount: 5, profit: 3.75, eligible: true });
  expect(entry.skus[0].margin).toBeCloseTo(15.789);
  expect(run([sample("Doormat 75 x 45 cm")]).picks[0].skus[0].sku).toBe("RH-ENTRY-4575");
  expect(run([large], { site: "JP" }).picks).toEqual([]);
  const jp = run([{ ...large, site: "JP" }], { site: "JP" }).picks;
  expect(jp).toHaveLength(1);
  expect(jp[0].group).toBe("live");
  expect(jp[0].skus[0]).toMatchObject({ sku: "RH-ENTRY-6090", price: 3480, listed: false });
  expect(jp[0].skus[1].listed).toBe(true);
  expect(amazonPayPrice(25, 5, "US")).toBe(23.75);
  expect(amazonPayPrice(2451, 10, "JP")).toBe(2206);
});

it("uses independent floors and rejects below-floor, no-cost or out-of-stock SKUs", () => {
  const large = sample("Doormat 60 x 90 cm");
  const big = (overrides: Partial<AmazonSettings>) => run([large], { site: "US", ...overrides }).picks[0]
    .skus.find(s => s.sku === "RH-ENTRY-6090")!;
  expect(big({ minProfit: 2.5 }).discount).toBe(10);
  expect(big({ minMargin: 15 }).discount).toBe(5);
  expect(big({ minProfit: 4, minMargin: 15 }).discount).toBe(0);
  expect(big({ minProfit: 5, minMargin: 20 }).eligible).toBe(true);
  expect(big({ minMargin: 20.01 }).eligible).toBe(false);
  expect(run([large], { site: "US", minProfit: 100 }).picks[0].group).toBe("excluded");
  const [night] = run([sample("Walnut Nightstand")]).picks;
  expect(night.group).toBe("cost");
  expect(night.skus.every(s => !s.eligible && s.cost == null && s.profit == null)).toBe(true);
  const [runner] = run([sample("Kitchen mat 50 x 160 cm")]).picks;
  expect(runner.skus[0].eligible).toBe(true);
  expect(runner.skus[1].eligible).toBe(false);
  expect(runner.skus[1].reason).toContain("$30.60");
  const depleted = catalog(zh).map(p => ({ ...p, stock: 0 }));
  expect(analyzeAmazon([large], depleted, defaults, zh).picks[0].group).toBe("excluded");
});

it.each(["36″ × 24″", "24 in. x 36 in.", "24\"W x 36\"L", "90cm x 24in", "縦９０×横６０センチ", "2 x 3 ft", "900×600mm"])(
  "prefers matching dimensions (%s) over price and stock",
  size => {
    const rows = [sample("Doormat " + size, { price: 19 }), sample("Doormat", { asin: "B000000002", price: 19 })];
    expect(run(rows).picks[0].skus[0].sku).toBe("RH-ENTRY-6090");
  }
);

it("uses local price proximity if dimensions are absent, and falls back to stock when both are unknown", () => {
  expect(run([sample("Doormat", { price: 26 })]).picks[0].skus[0].sku).toBe("RH-ENTRY-6090");
  expect(run([sample("Doormat", { price: 17 })]).picks[0].skus[0].sku).toBe("RH-ENTRY-4575");
  expect(run([sample("Doormat 24 x 36 indoor")]).picks[0].skus[0].sku).toBe("RH-ENTRY-4575");
  expect(run([sample("Doormat 60 x 90 cm")], { site: "US", minProfit: 6 }).picks[0].skus[0].sku).toBe("RH-ENTRY-4575");
  expect(run([sample("Car floor mats, anti-slip floor mat for vehicle")]).picks).toHaveLength(0);
});

function variant(id: number, title: string, data: Partial<AmazonSample> = {}) {
  return sample(title, { asin: "B00000000" + id, rating: 4.3, reviewCount: 238, ...data });
}

it("counts one style per theme, traces contributing variants and requires independent complaints", () => {
  const rows = [
    variant(1, "Elmsea 舒适 浴垫 快速干燥 40×60厘米", { positive: ["吸水不错"], negative: ["打滑"] }),
    variant(2, "Elmsea 舒适 浴垫 瞬间干燥 35×50厘米", { negative: ["打滑"] }),
    variant(3, "Elmsea 舒适 浴垫 瞬间干燥 30×40厘米", { bullets: ["柔软"] }),
    variant(4, "Elmsea 条纹防滑浴垫 35×50厘米", { bullets: ["条纹"] }),
  ];
  const { themes, picks, families } = run(rows);
  const ids = rows.map(x => x.asin);
  expect(families).toEqual([ids.slice(0, 3), ids.slice(3)]);
  expect(themes.find(t => t.name === "速干")).toMatchObject({ mentions: 1, claims: 1, asins: ids.slice(0, 3) });
  expect(themes.find(t => t.name === "防滑抓地")).toMatchObject({ mentions: 2, negative: 1, asins: [ids[0], ids[1], ids[3]] });
  expect(themes.find(t => t.name === "柔软触感")?.asins).toEqual([ids[2]]);
  expect(picks[0]).toMatchObject({ families, asins: ids, advantages: [] });
  expect(picks[0].reason).toContain("2 款同类竞品");
  expect(run(rows.toReversed()).picks[0].score).toBe(picks[0].score);
});

it("does not promote sibling ASINs as independent buyers or independent demand", () => {
  const rows = ["blue", "white", "green"].map((c, i) =>
    variant(i + 1, "Oakmill coir doormat 60x90cm " + c, { positive: ["Catches dirt"] }));
  const [pick] = run(rows).picks;
  expect(pick.score).toBe(run(rows.slice(0, 1)).picks[0].score);
  expect(pick.breakdown?.demand).toBe(15);
  expect(pick.action).toBe("小批试卖");
  expect(pick.skus[0].reason).toContain("1 款尺寸相近");
});

it("uses the full shared model code, not just the brand and identical ratings", () => {
  const rows = [
    variant(1, "Meadow Home washable kitchen mat 45x180cm sand AP-K-180"),
    variant(2, "Meadow Home soft kitchen mat 45x180cm blue AP-K-180"),
    variant(3, "Meadow Home soft kitchen mat 45x180cm blue AP-KK-180"),
    variant(4, "Meadow House soft kitchen mat 45x180cm blue AP-K-180"),
  ];
  expect(run(rows).families).toEqual([[rows[0].asin, rows[1].asin], [rows[2].asin], [rows[3].asin]]);
});

it("keeps ambiguous titles, competing models and mismatched review pools separate", () => {
  const rows = [
    variant(1, "Bath Mat 40x60cm"), variant(2, "Bath Mat 50x80cm"),
    variant(3, "Seabank Cloud bath mat 40x60cm"), variant(4, "Seabank Breeze bath mat 40x60cm"),
    variant(5, "Seabank Cloud bath mat 50x80cm", { reviewCount: 321 }),
    variant(6, "Seabank Cloud bath mat 35x50cm", { rating: 4.1 }),
    variant(7, "Seabank Cloud bath mat 30x40cm", { reviewCount: undefined }),
    variant(8, "Riverbank Cloud bath mat 40x60cm"),
  ];
  expect(run(rows).families).toBeUndefined();
  expect(run(rows).picks[0].asins).toHaveLength(rows.length);
});

it("gives each style one size vote per SKU and one median price, including odd-cent pairs", () => {
  const rows = [
    variant(1, "Bayview coir doormat 60x90cm blue", { price: 16 }),
    variant(2, "Bayview coir doormat 60x90cm green", { price: 19 }),
    variant(3, "Bayview coir doormat 60x90cm white", { price: 21 }),
    variant(4, "Blooming coir doormat 45x75cm", { price: 20.99 }),
    variant(5, "Handmade coir doormat"),
  ];
  const [pick] = run(rows).picks;
  expect(pick.skus[0].sku).toBe("RH-ENTRY-4575");
  expect(amazonPriceSummary(rows, pick.families)).toEqual({ priced: 2, total: 3, median: 20 });
  expect(amazonPriceSummary([])).toEqual({ priced: 0, total: 0, median: undefined });
});
