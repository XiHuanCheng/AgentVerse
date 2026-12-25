/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from "vitest";
import { initialBundle, rankBundle, skuKeys } from "./bundles";
import { library } from "./library";
import { modelProducts, recommendProducts } from "./productAgent";
import type { Context } from "./shared";

const t = (zh: string) => zh;
const catalog = library("pick-products", t);
const state = initialBundle();
const ranked = rankBundle(state);
const selected = state.ids.map(id => ranked.find(row => row.id === id)!);
const ctx: Context = { catalog, state, selected, offer: catalog.wagon, asset: catalog.wagon.assets[0],
  locale: "zh-CN", t, save: vi.fn() };

afterEach(() => { vi.restoreAllMocks(); });

it("selects complementary products by creator, independent of slot and previous assignment", () => {
  const plan = recommendProducts(selected, catalog, state.goal, t);
  expect(plan.pairs).toEqual(state.pairs);
  expect(plan.reasons[0]).toContain("球具");
  expect(plan.reasons[1]).toContain("阅读角");
  expect(plan.reasons[2]).toContain("花器");
  const shuffled = [selected[1], selected[2], selected[0]];
  const next = recommendProducts(shuffled, catalog, state.goal, t);
  expect(next.pairs).toEqual([plan.pairs[1], plan.pairs[2], plan.pairs[0]]);
  expect(next.scores.every(score => score > 0 && score <= 100)).toBe(true);
  expect(recommendProducts(selected.slice(1), catalog, "orders", t).pairs).toHaveLength(0);
});

it("reserves each SKU once across varied rosters and both objectives", () => {
  for (let i = 0; i < ranked.length - 2; i++) {
    const rows = ranked.slice(i, i + 3);
    const plan = recommendProducts(rows, catalog, i % 2 ? "reach" : "orders", t);
    expect(new Set(plan.pairs.flat())).toEqual(new Set(skuKeys));
    expect(plan.pairs).toHaveLength(3);
    expect(plan.pairs.every(p => p.length === 2)).toBe(true);
  }
});

it("aligns model output to the roster, rejects duplicate products and transmits only mock profile data", async () => {
  const recommendations = selected.map(({ id }, i) => ({ creatorId: id, products: state.pairs![i], reason: "作品场景吻合" }));
  const reply = (rows: unknown[]) => Response.json({ success: true, data: { recommendations: rows } });
  const mock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(reply([...recommendations].reverse()))
    .mockResolvedValueOnce(reply(recommendations.map(r => ({ ...r, products: state.pairs![0] }))));
  const signal = new AbortController().signal;
  expect((await modelProducts(ctx, signal)).pairs).toEqual(state.pairs);
  const input = JSON.parse(String(mock.mock.calls[0][1]?.body));
  expect(input.products).toHaveLength(6);
  expect(input.creators[0]).not.toHaveProperty("name");
  expect(input.creators[0]).not.toHaveProperty("fee");
  await expect(modelProducts(ctx, signal)).rejects.toThrow("Invalid product allocation");
});
