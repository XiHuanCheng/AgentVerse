/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AmazonListingEditor } from "./AmazonListingEditor";
import { amazonMoney, makeAmazonListing } from "./amazonListing";
import type { AmazonListing, AmazonPick, AmazonSite, AmazonSku } from "./amazonTypes";
import { catalog } from "./data";
import { candidates } from "./selection";
import type { Translate } from "./types";

vi.mock("./amazonListing.module.css", () => ({ default: {} }));

const zh: Translate = text => text;
const en: Translate = (_, text) => text;
const products = catalog(zh);
const small: AmazonSku = {
  sku: "RH-ENTRY-4575", spec: "45 × 75 cm", stock: 174, price: 19, cost: 12, discount: 10,
  profit: 5.1, margin: 29.82456, listed: false, eligible: true, reason: "九折后利润达标",
};
const large: AmazonSku = {
  sku: "RH-ENTRY-6090", spec: "60 × 90 cm", stock: 94, price: 25, cost: 20, discount: 5,
  profit: 3.75, margin: 15.789, listed: false, eligible: true, reason: "九折利润不足，调至九五折",
};
const pick: AmazonPick = {
  product: products.find(p => p.id === "entry")!, score: 88, group: "new", action: "优先上架",
  reason: "Competitor claims: machine washable", matches: ["machine washable"], asins: ["B123456789"],
  advantages: ["waterproof"], skus: [small, large],
};

let host: HTMLDivElement;
let root: Root;
let confirm: ReturnType<typeof vi.fn<(listing: AmazonListing) => void>>;
let back: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  confirm = vi.fn();
  back = vi.fn();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function render(sku = small, site: AmazonSite = "US", t = zh, source = pick) {
  act(() => root.render(<AmazonListingEditor pick={source} sku={sku} site={site}
    t={t} onBack={back} onConfirm={confirm} />));
}

function button(label: string) {
  const item = [...host.querySelectorAll("button")].find(b => b.textContent === label || b.getAttribute("aria-label") === label);
  if (!item) throw new Error("Missing button " + label);
  return item;
}

function edit(index: number, text: string) {
  const textarea = host.querySelectorAll("textarea")[index];
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textarea, text);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("provides five localized bullets and variant-specific media directions for every demo SKU", () => {
  for (const { productId, spec } of candidates(products, zh)) {
    for (const site of ["US", "JP"] as const) {
      const draft = makeAmazonListing(productId, spec, site)!;
      expect(draft.bullets).toHaveLength(5);
      expect(new Set(draft.bullets).size).toBe(5);
      for (const text of [draft.title, draft.images, draft.video, draft.bullets.join(" ")]) {
        expect(text).toContain(spec);
        expect(text).toMatch(site === "JP" ? /[ぁ-ヿ]/u : /[A-Za-z]{3}/);
      }
    }
  }
  expect(makeAmazonListing("B123456789", large.spec, "US")).toBeUndefined();
});

it("keeps competitor evidence out of the editable plan and requires explicit confirmation", () => {
  render(large);
  expect(host.textContent).toContain(pick.reason);
  expect(host.textContent).toContain(large.sku);
  expect(host.textContent).toContain("库存 94");
  expect(host.textContent).toContain("$23.75");
  expect(host.textContent).toContain("$3.75 · 15.8%");
  expect(host.querySelectorAll("textarea[lang=en]")).toHaveLength(9);
  const submit = button("确认并交给创作中心");
  edit(3, "   ");
  expect(submit.disabled).toBe(true);
  expect(host.querySelector('[aria-invalid="true"]')).toBeTruthy();
  edit(3, "  Place this mat at the entry.  ");
  expect(submit.disabled).toBe(false);
  expect(confirm).not.toHaveBeenCalled();
  act(() => submit.click());
  expect(confirm).toHaveBeenCalledTimes(1);
  const output = confirm.mock.calls[0][0];
  expect(output.bullets[2]).toBe("Place this mat at the entry.");
  expect(output.title).toContain(large.spec);
  expect(JSON.stringify(output)).not.toMatch(/B123456789|waterproof|machine washable|45 × 75/);
});

it("preserves manual edits across UI languages, but resets them on SKU or site changes", () => {
  render();
  edit(0, "Edited title");
  render(small, "US", en);
  expect(host.querySelector("textarea")?.value).toBe("Edited title");
  render(large, "US", en);
  expect(host.querySelector("textarea")?.value).toContain(large.spec);
  edit(0, "American title");
  const jp = { ...large, price: 3480, cost: 2330, discount: 10, profit: 802, margin: 25.6 };
  render(jp, "JP", en, { ...pick, skus: [jp] });
  expect(host.textContent).toContain("Amazon Japan");
  expect(host.textContent).toContain("¥3,132");
  expect(host.querySelectorAll("textarea[lang=ja]")).toHaveLength(9);
  act(() => button("Confirm and open Studio").click());
  expect(confirm.mock.calls[0][0].title).toContain("玄関マット");
  expect(confirm.mock.calls[0][0].title).not.toContain("American title");
});

it("protects edited text on back, and refuses unavailable or unrelated variants", () => {
  render();
  edit(0, "Check the title");
  act(() => button("返回选品").click());
  expect(back).not.toHaveBeenCalled();
  act(() => button("继续编辑").click());
  expect(host.querySelector("textarea")?.value).toBe("Check the title");
  act(() => button("返回选品").click());
  act(() => button("放弃修改并返回").click());
  expect(back).toHaveBeenCalledOnce();
  for (const sku of [{ ...small, eligible: false }, { ...small, sku: "B123456789" }]) {
    render(sku);
    expect(host.querySelector('[role="alert"]')).toBeTruthy();
    expect(host.querySelector("textarea")).toBeNull();
  }
  expect(confirm).not.toHaveBeenCalled();
});

it("uses local currency precision for display", () => {
  expect(amazonMoney("US", 5)).toBe("$5.00");
  expect(amazonMoney("JP", 13800)).toBe("¥13,800");
  expect(amazonMoney("US", Number.NaN)).toBe("—");
});
