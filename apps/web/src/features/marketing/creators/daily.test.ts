/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CreatorWorkspace } from "./CreatorWorkspace";
import { rankCreators } from "./campaign";
import { dailyPicks, localDay } from "./daily";

it("selects fifteen distinct profiles in three tiers and changes the mix only on a new local day", () => {
  const ranked = rankCreators(2000, "orders");
  const today = localDay(new Date(2026, 11, 31, 0, 0));
  const tiers = dailyPicks(ranked, today);
  expect(tiers.map(tier => tier.length)).toEqual([5, 5, 5]);
  expect(new Set(tiers.flat().map(c => c.id)).size).toBe(15);
  expect(tiers[0].slice(0, 3).map(c => c.id)).toEqual(["alex", "jamie", "maya"]);
  expect(dailyPicks(ranked, localDay(new Date(2026, 11, 31, 23, 59)))).toEqual(tiers);
  const tomorrow = dailyPicks(ranked, localDay(new Date(2027, 0, 1)));
  expect(tomorrow[0].slice(0, 3)).toEqual(tiers[0].slice(0, 3));
  expect(tomorrow[0]).not.toEqual(tiers[0]);
  expect(new Set(tomorrow.flat().map(c => c.id))).not.toEqual(new Set(tiers.flat().map(c => c.id)));
  expect(ranked).toEqual(rankCreators(2000, "orders"));
});

it("adapts tiers to product, goal and previous performance without changing base scores", () => {
  const day = 1234;
  expect(dailyPicks(rankCreators(2000, "orders", "throw"), day)[0][0].id).toBe("grace");
  expect(dailyPicks(rankCreators(2000, "reach"), day)[0][0].id).toBe("maya");
  const ranked = rankCreators(2000, "orders");
  const second = dailyPicks(ranked, day, { alex: -21, jamie: 25 });
  expect(second[0][0].id).toBe("jamie");
  expect(second[0][0].score).toBe(ranked.find(c => c.id === "jamie")?.score);
  expect(second[1][0].fee).toBeLessThan(second[0][1].fee);
});

it("always exhausts affordable candidates before disabled profiles, even at zero budget", () => {
  for (const budget of [0, 500, 580, 735, 800, 1000, 2000]) {
    const ranked = rankCreators(budget, "orders");
    for (let day = 1; day <= 10; day++) {
      const picks = dailyPicks(ranked, day).flat();
      expect(new Set(picks.map(c => c.id)).size).toBe(15);
      expect(picks.map(c => c.affordable)).toEqual(ranked.slice(0, 15).map(c => c.affordable));
    }
  }
});

it("shows one tier above the full library, shares selections and opens the creator's five clips", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const click = (selector: string) => act(() => host.querySelector<HTMLButtonElement>(selector)!.click());
  try {
    act(() => root.render(React.createElement(CreatorWorkspace, { scopeKey: "tiers", locale: "zh-CN" })));
    const section = host.querySelector('section[aria-label="每日推荐"]')!;
    expect(host.querySelectorAll("table tbody tr")).toHaveLength(32);
    expect(section.nextElementSibling?.textContent).toContain("达人库");
    const labels = ["优先合作", "潜力试投", "观察储备"];
    const names = new Set<string>();
    const tabs = section.querySelectorAll<HTMLButtonElement>('[role="group"] button');
    expect(tabs).toHaveLength(3);
    tabs.forEach((tab, i) => {
      act(() => tab.click());
      const cards = section.querySelectorAll("li strong");
      expect(tab.getAttribute("aria-pressed")).toBe("true");
      expect(section.querySelector("ul")?.getAttribute("aria-label")).toBe(labels[i]);
      expect(cards).toHaveLength(5);
      cards.forEach(card => names.add(card.textContent!));
    });
    expect(names.size).toBe(15);

    act(() => tabs[0].click());
    click('button[aria-label="移出名单 · Alex Parker"]');
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Alex Parker"]')?.checked).toBe(false);
    click('button[aria-label="加入名单 · Maya Chen"]');
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Maya Chen"]')?.checked).toBe(true);
    click('button[aria-label="Maya Chen 的 5 条视频"]');
    expect(host.querySelector("dialog")?.textContent).toContain("@mayas.picnics");
    expect(host.querySelectorAll('dialog button[aria-label^="播放 "]')).toHaveLength(5);
  } finally {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
