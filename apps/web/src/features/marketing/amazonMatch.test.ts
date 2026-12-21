import { expect, it } from "vitest";
import { catalog } from "./data";
import { amazonPayPrice, analyzeAmazon } from "./amazonMatch";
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
