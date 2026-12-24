import { expect, it } from "vitest";
import { alignPairs, assignment, initialBundle, recommendBundle, renewBundle, skuKeys } from "./bundles";
import { creators } from "./campaign";

it("keeps the six products with three distinct creators within budget", () => {
  const base = initialBundle();
  expect(base.ids).toEqual(["jamie", "grace", "ana"]);
  for (const goal of ["orders", "reach"] as const) {
    for (const budget of [0, 2014, 2015, 2500, 3000, 4500]) {
      const next = recommendBundle({ ...base, budget, goal });
      expect(next.ids).toHaveLength(budget < 2015 ? 0 : 3);
      expect(new Set(next.ids).size).toEqual(next.ids.length);
      expect(creators.filter(c => next.ids.includes(c.id)).reduce((n, c) => n + c.fee, 0)).toBeLessThanOrEqual(budget);
      expect(new Set(next.pairs?.flat())).toEqual(new Set(skuKeys));
    }
  }
});

it("preserves both remaining pairs on removal and honors a fresh recommendation after a manual change", () => {
  const base = initialBundle();
  const removed = alignPairs(base, { ...base, ids: ["jamie", "ana"] });
  expect(assignment(removed, "ana")).toEqual(["oak", "vase"]);
  const replaced = alignPairs(removed, { ...removed, ids: ["jamie", "ana", "alex"] });
  expect(assignment(replaced, "alex")).toEqual(["chair", "pillow"]);
  const manual = { ...replaced, ids: ["grace", "ana", "alex"] };
  const renewed = renewBundle(manual, { goal: "orders", prior: { ana: -25 }, evidence: "trial" });
  const next = alignPairs(manual, renewed);
  expect(next.ids).toEqual(["jamie", "nina", "grace"]);
  expect(assignment(next, "grace")).toEqual(["chair", "pillow"]);
  expect(next.round).toBe(2);
});
