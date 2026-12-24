import { describe, expect, it } from "vitest";
import { creators, performance, rankCreators, recommend, summarize } from "./campaign";

describe("creator discovery", () => {
  it("explains the match with historical evidence and flags a large non-US audience", () => {
    const ranked = rankCreators(2000, "orders");
    expect(new Set(ranked.map(c => c.id)).size).toBe(32);
    expect(new Set(ranked.map(c => c.handle)).size).toBe(32);
    expect(new Set(ranked.map(c => c.name)).size).toBe(32);
    expect(ranked.slice(0, 3).map(c => c.id)).toEqual(["alex", "jamie", "maya"]);
    expect(ranked[0].why).toContain("4.8%");
    expect(ranked[0].whyEn).toContain("88%");
    expect(ranked.at(-1)).toMatchObject({ id: "ryan", followers: 1200000 });
    expect(ranked.at(-1)?.why).toContain("18%");
    expect(ranked.every(row => row.score >= 0 && row.score <= 100 && !("orders" in row))).toBe(true);
  });

  it("changes the creative brief and match for the throw without modifying the wagon", () => {
    const before = rankCreators(2000, "orders");
    const throws = rankCreators(2000, "orders", "throw");
    expect(throws[0]).toMatchObject({ id: "grace", fit: 99 });
    expect(throws[0].angle).toContain("流苏");
    expect(throws[0].angleEn).toContain("fringe");
    expect(recommend(2000, "orders", undefined, {}, "throw")).toEqual(["grace", "jamie"]);
    expect(rankCreators(2000, "orders")).toEqual(before);
  });

  it("recalculates the shortlist on goal and budget changes", () => {
    expect(recommend(2000, "orders")).toEqual(["alex", "jamie"]);
    expect(recommend(2000, "reach")).toEqual(["maya", "alex"]);
    expect(recommend(1000, "orders")).toEqual(["jamie"]);
    const ranked = rankCreators(1000, "orders");
    expect(ranked[0].id).toBe("jamie");
    const over = ranked.find(c => c.id === "alex");
    expect(over?.affordable).toBe(false);
    expect(over?.whyEn).toContain("$1200");
  });

  it("compares complete groups, limits the team to three and uses only confirmed quotes", () => {
    // Picking the top-scoring profile first would leave no budget for a second.
    expect(recommend(1500, "orders")).toEqual(["jamie", "noah"]);
    expect(recommend(5000, "orders")).toEqual(["alex", "jamie", "maya"]);
    const maya = creators.find(c => c.id === "maya")!;
    expect(recommend(2000, "orders", { jamie: 800, maya: maya.fee })).toEqual(["jamie", "maya"]);
    expect(recommend(2000, "orders", { jamie: 800, maya: maya.counter! })).toEqual(["jamie"]);
    expect(recommend(2000, "orders", { alex: 1200.01, jamie: 800 })).toEqual(["alex"]);
    expect(recommend(2000, "orders", {})).toEqual([]);
    expect(recommend(2000, "orders", { alex: NaN, jamie: -1, maya: 0 })).toEqual([]);
    expect(recommend(500, "orders")).toEqual([]);
    expect(recommend(NaN, "reach")).toEqual([]);
  });
});

describe("seven-day review", () => {
  const results = creators.slice(0, 2).map(({ id, fee }) => ({ id, fee, ...performance(id, fee, 1) }));

  it("calculates blended results and changes the next round according to the chosen goal", () => {
    const review = summarize(results, 89.99, "orders");
    expect(review).toEqual({
      views: 240000, clicks: 3050, orders: 70, spend: 2000, revenue: 6299.3,
      roas: 3.15, cpa: 28.57, winner: "jamie", prior: { alex: -21, jamie: 25 },
    });
    expect(recommend(2000, "orders", undefined, review.prior)).toEqual(["jamie", "maya"]);
    const reach = summarize(results, 89.99, "reach");
    expect(reach.winner).toBe("alex");
    expect(reach.prior.alex).toBeGreaterThan(0);
    expect(reach.prior.jamie).toBeLessThan(0);
  });

  it("does not manufacture an acquisition cost or an order winner without conversions", () => {
    expect(summarize([], 89.99, "orders")).toMatchObject({
      prior: {}, winner: null, roas: null, cpa: null, revenue: 0, spend: 0,
    });
    const post = { id: "ryan", fee: 900, ...performance("ryan", 900, 1) };
    expect(summarize([post], 89.99, "orders")).toMatchObject({
      winner: null, cpa: null, roas: 0, prior: { ryan: 0 },
    });
    expect(summarize([post], 89.99, "reach").winner).toBe("ryan");
  });

  it("replays the same post after a refresh or a price negotiation", () => {
    expect(performance("maya", 750, 1)).toEqual(performance("maya", 1250, 1));
    expect(performance("jamie", 800, 1, "throw")).not.toEqual(performance("jamie", 800, 1));
    for (const row of creators) {
      const post = performance(row.id, row.fee, 2);
      expect(post).toEqual(performance(row.id, row.fee, 2));
      expect(post.views).toBeGreaterThan(0);
      expect(post.clicks).toBeGreaterThan(0);
      expect(post.orders).toBeLessThanOrEqual(post.clicks);
      expect(post.clicks).toBeLessThanOrEqual(post.views);
    }
  });
});
