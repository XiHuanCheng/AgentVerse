/** @vitest-environment happy-dom */
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { assignment, bundleDraft, initialBundle, rankBundle } from "./bundles";
import { bundleForecast } from "./bundleEconomics";
import { rankCreators } from "./campaign";
import { forecast } from "./economics";
import { library, type Item } from "./library";
import { Outreach } from "./Outreach";
import { money } from "./shared";
import { initial, invitation, type Campaign } from "./workflow";

let host: HTMLDivElement;
let root: Root;
let latest: Campaign;
const zh = (s: string) => s;
const en = (_: string, s: string) => s;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function Session({ item = "wagon", locale = "zh-CN" }: { item?: Item; locale?: "zh-CN" | "en" }) {
  const t = locale === "zh-CN" ? zh : en;
  const catalog = library("contract-demo", t);
  const offer = catalog[item];
  const selected = rankCreators(2000, "orders", item).slice(0, 2);
  const [state, save] = useState<Campaign>(() => ({
    ...initial(), stage: "reply", item, assetId: offer.assets[0].id,
    ids: selected.map(row => row.id),
    drafts: Object.fromEntries(selected.map(row => [row.id, invitation(row, offer, t)])),
  }));
  latest = state;
  return <Outreach key={state.stage} ctx={{ state, t, save, catalog, offer, selected, locale, asset: offer.assets[0] }} />;
}

function button(text: string, index = 0) {
  const matches = [...host.querySelectorAll("button")].filter(el => el.textContent?.includes(text));
  expect(matches[index], text).toBeDefined();
  return matches[index];
}

function click(text: string, index = 0) {
  act(() => button(text, index).click());
}

function change(field: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("recalculates an individual quote and the combined forecast, then locks the agreed rates", () => {
  act(() => root.render(<Session />));
  const [a, b] = host.querySelectorAll<HTMLInputElement>('input[type="number"]');
  expect([a.value, b.value]).toEqual(["12", "12"]);
  change(a, "30.1");
  expect(button("确认合作").disabled).toBe(true);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("0–30%");
  change(a, "9.5");
  change(b, "0");
  expect(button("确认合作").disabled).toBe(false);
  const [alex, jamie] = rankCreators(2000, "orders");
  const first = forecast(alex, "wagon", 1200, 9.5);
  const second = forecast(jamie, "wagon", 800, 0);
  expect(host.textContent).toContain(money(first.commission, 2));
  expect(host.textContent).toContain(money(first.totalCost + second.totalCost, 2));
  expect(host.textContent).toContain(money(Math.abs(first.profit + second.profit), 2));
  click("确认合作");
  expect(latest.rates).toEqual({ alex: 9.5, jamie: 0 });
  expect(host.querySelector('input[type="number"]')).toBeNull();
  click("成本明细");
  const detail = host.querySelector("dialog")!;
  expect(detail.textContent).toContain(money(first.commission, 2));
  expect(detail.textContent).toContain(money(first.totalCost, 2));
});

it("ships the selected product with a creator-specific kit and preserves delivery progress", () => {
  act(() => root.render(<Session />));
  click("确认合作");
  expect(host.textContent).toContain("资料包待发送");
  click("模拟寄样并发送资料包");
  expect(latest.stage).toBe("transit");
  expect(host.textContent).toContain("DEMO-1-JAMIE");
  expect(host.textContent).toContain("资料包已发送");
  click("样品与资料包", 1);
  const detail = host.querySelector("dialog")!;
  expect(detail.textContent).toContain("户外折叠推车");
  expect(detail.textContent).toContain("Soccer balls");
  expect(detail.textContent).toContain("Our Saturday Soccer Sideline Setup");
  expect(detail.textContent).toContain(latest.drafts.jamie.brief);
  expect(detail.querySelectorAll('button[aria-label^="播放 "]')).toHaveLength(5);
  act(() => detail.querySelector("button")!.click());
  click("模拟签收与交片");
  expect(latest.stage).toBe("due");
  expect(host.textContent).toContain("已签收 · 待交片");
});

it("switches the product, script and commission baseline for the shared throw SKU", () => {
  act(() => root.render(<Session item="throw" locale="en" />));
  expect(host.querySelector<HTMLInputElement>('input[aria-label="Grace Miller commission rate"]')!.value).toBe("14");
  click("Sample & kit");
  const detail = host.querySelector("dialog")!;
  expect(detail.textContent).toContain("$39.99");
  expect(detail.textContent).toContain("reading nook");
  expect(detail.textContent).toContain("fringe");
  expect(detail.textContent).not.toContain("wagon");
});

function BundleSession({ counter = false }: { counter?: boolean }) {
  const catalog = library("contract-demo", zh);
  const offer = catalog.wagon;
  const [state, save] = useState<Campaign>(() => {
    const base = initialBundle();
    const ids = counter ? ["maya", "grace", "ana"] : base.ids;
    const plan = { ...base, ids, budget: counter ? 2400 : base.budget };
    const rows = rankBundle(plan);
    return {
      ...plan, stage: "invite",
      drafts: Object.fromEntries(ids.map(id => [id, bundleDraft(
        rows.find(c => c.id === id)!, assignment(plan, id)!, catalog, zh,
      )])),
    };
  });
  const ranked = rankBundle(state);
  const selected = state.ids.map(id => ranked.find(c => c.id === id)!);
  latest = state;
  if (state.stage === "pick") return null;
  return <Outreach key={state.stage} ctx={{
    state, t: zh, save, catalog, offer, selected, locale: "zh-CN", asset: offer.assets[0],
  }} />;
}

it("keeps six products assigned to three creators through quoting and dispatch", () => {
  act(() => root.render(<BundleSession />));
  const catalog = library("contract-demo", zh);
  const pairs = latest.ids.map(id => assignment(latest, id)!);
  expect(new Set(pairs.flat()).size).toBe(6);
  for (const key of pairs[0]) expect(host.textContent).toContain(catalog[key].product.name + " × 1");
  click("模拟发送邀约");
  expect(host.querySelectorAll('input[type="number"]')).toHaveLength(3);
  const first = rankBundle(latest).find(c => c.id === latest.ids[0])!;
  change(host.querySelector<HTMLInputElement>('input[type="number"]')!, "7.5");
  const expected = bundleForecast(first, pairs[0], first.fee, 7.5);
  expect(host.textContent).toContain(money(expected.commission, 2));
  click("确认合作");
  expect(latest.rates?.[first.id]).toBe(7.5);
  expect(host.querySelector('input[type="number"]')).toBeNull();
  click("成本明细");
  const costs = host.querySelector("dialog")!;
  expect(costs.textContent).toContain(money(first.fee, 2));
  expect(costs.textContent).toContain(money(expected.totalCost, 2));
  act(() => costs.querySelector("button")!.click());
  click("模拟寄样并发送资料包");
  expect(latest.stage).toBe("transit");
  for (const [index, pair] of pairs.entries()) {
    expect(host.textContent).toContain("DEMO-1-" + latest.ids[index].toUpperCase());
    click("样品与资料包", index);
    const kit = host.querySelector("dialog")!;
    for (const key of pair) {
      expect(kit.textContent).toContain(catalog[key].product.name + " × 1");
      expect(kit.textContent).toContain(catalog[key].product.sellingPoint);
    }
    expect(kit.textContent).toContain("Both are linked below.");
    expect(kit.querySelectorAll('button[aria-label^="播放 "]')).toHaveLength(5);
    act(() => kit.querySelector("button")!.click());
  }
  click("模拟签收与交片");
  expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="英文私信"]')!.value).toContain("both samples");
});

it("rejects a counteroffer that would leave a product pair without a creator", () => {
  act(() => root.render(<BundleSession counter />));
  click("模拟发送邀约");
  expect(host.textContent).toContain("超预算");
  expect(host.textContent).not.toContain("仅保留");
  expect(host.textContent).not.toContain("确认合作");
  click("重新选人并重建草稿");
  expect(latest.stage).toBe("pick");
  expect(latest.ids).toHaveLength(3);
  expect(latest.pairs).toHaveLength(3);
});
