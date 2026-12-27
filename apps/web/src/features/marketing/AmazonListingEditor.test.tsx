/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AmazonListingEditor, AmazonListingProduction } from "./AmazonListingEditor";
import { amazonMoney, listingInput, reviewSource } from "./amazonListing";
import { requestAmazonListing } from "./amazonListingClient";
import type { AmazonListing, AmazonPick, AmazonSite, AmazonSku } from "./amazonTypes";
import { catalog } from "./data";
import type { Translate } from "./types";

vi.mock("./amazonListing.module.css", () => ({ default: {} }));
vi.mock("./amazonListingClient", () => ({ requestAmazonListing: vi.fn() }));
const generate = vi.mocked(requestAmazonListing);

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
  generate.mockReset().mockImplementation(async input => ({
    mode: input.mode, model: "glm-4.7-flash",
    listing: {
      title: (input.site === "JP" ? "玄関マット " : "Entry mat ") + input.product.spec,
      bullets: ["First", "Second", "Third", "Fourth", "Fifth"], description: "Entryway", images: "Photo", video: "Clip",
    },
    evidence: { focus: "Market positioning", review: "Review analysis", verify: "Check height" },
  }));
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

async function render(sku = small, site: AmazonSite = "US", t = zh, source = pick) {
  await act(async () => root.render(<React.StrictMode><AmazonListingEditor pick={source} sku={sku} site={site}
    samples={[]} mode="standard" t={t} onBack={back} onConfirm={confirm} /></React.StrictMode>));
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

it("sends only relevant, bounded evidence per style and local product facts", () => {
  const sample = { asin: "B123456789", site: "US" as const, price: 123, url: "https://example.org", capturedAt: "",
    title: "Door mat", bullets: ["Soft"], positive: ["Size works"], negative: ["Slides buyer@example.com"] };
  const selection = { ...pick, asins: [...pick.asins, "B123456780"], families: [["B123456789", "B123456780"]] };
  const input = listingInput(selection, small, [
    sample, { ...sample, asin: "B123456780", positive: ["Nice fit"] },
    { ...sample, asin: "B555555555", negative: ["Unrelated"] }, { ...sample, site: "JP", title: "Wrong site" },
  ], "US", "fast", "zh");
  expect(input.market).toEqual([{ title: "Door mat", bullets: ["Soft"], positive: ["Size works", "Nice fit"], negative: ["Slides"] }]);
  expect(input.product.sku).toBe(small.sku);
  expect(reviewSource([sample], selection, "US", "negative", "Slides")).toBe("B123456789");
  expect(reviewSource([sample], selection, "JP", "negative", "Slides")).toBeUndefined();
  expect(reviewSource([sample], selection, "US", "positive", "Slides")).toBeUndefined();
  expect(JSON.stringify(input)).not.toMatch(/cost|stock|https|price|B123456789|waterproof|machine washable|example.com/);
});

async function prepare(sku = small) {
  const sample = { site: "US" as const, title: "Door mat", asin: pick.asins[0], url: "", capturedAt: "",
    bullets: ["Absorbent"], positive: ["Great fit", "Great fit"], negative: ["Slides", "Small"] };
  await act(async () => root.render(<React.StrictMode>
    <AmazonListingProduction pick={pick} sku={sku} site="US" t={zh} onBack={back} onConfirm={confirm}
      samples={[sample, { ...sample, asin: "B123400000" }]} />
  </React.StrictMode>));
}

it("previews the confirmed strategy and exact model inputs before requesting a listing", async () => {
  await prepare(large);
  expect(host.textContent).toContain(pick.product.sellingPoint);
  expect(host.textContent).toContain("$23.75");
  expect(host.textContent).toContain("本次参考 1 款竞品 · 卖点 1 · 好评 1 · 差评 2");
  const mode = host.querySelector<HTMLSelectElement>('select[aria-label="Listing 生成模式"]')!;
  expect(mode.value).toBe("standard");
  act(() => {
    mode.value = "fast";
    mode.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(generate).not.toHaveBeenCalled();
  await act(async () => button("生成 Listing").click());
  expect(generate).toHaveBeenCalledOnce();
  expect(generate.mock.calls[0][0]).toMatchObject({
    mode: "fast", product: { sku: large.sku }, market: [{ positive: ["Great fit"], negative: ["Slides", "Small"] }],
  });
  act(() => button("返回制作设置").click());
  expect(host.querySelector("select")?.value).toBe("fast");
  expect(back).not.toHaveBeenCalled();
  act(() => button("返回制作列表").click());
  expect(back).toHaveBeenCalledOnce();
  expect(confirm).not.toHaveBeenCalled();
});

it("aborts on return and never sends a new request merely because the SKU changed", async () => {
  generate.mockImplementation(() => new Promise(() => {}));
  await prepare();
  await act(async () => button("生成 Listing").click());
  act(() => button("返回制作设置").click());
  expect(generate.mock.calls[0][1].aborted).toBe(true);
  await act(async () => button("生成 Listing").click());
  await prepare(large);
  expect(generate.mock.calls[1][1].aborted).toBe(true);
  expect(generate).toHaveBeenCalledTimes(2);
  expect(button("生成 Listing").disabled).toBe(false);
  expect(host.textContent).toContain(large.sku);
  await prepare({ ...small, eligible: false });
  expect(host.querySelector('[role="alert"]')).toBeTruthy();
  expect(host.querySelector("select")).toBeNull();
});

it("exposes generation failures without substituting a template and retries only on request", async () => {
  generate.mockRejectedValueOnce(new Error("智谱未配置"));
  await render();
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("智谱未配置");
  expect(host.querySelector("textarea")).toBeNull();
  expect(generate).toHaveBeenCalledTimes(1);
  await act(async () => button("重新生成").click());
  expect(generate).toHaveBeenCalledTimes(2);
  expect(generate.mock.calls.map(([input]) => input.mode)).toEqual(["standard", "standard"]);
  expect(host.textContent).toContain("标准 · glm-4.7-flash");
  expect(host.textContent).toContain("Check height");
});

it("cancels a pending request on a SKU change without submitting a stale draft", async () => {
  generate.mockImplementationOnce(() => new Promise(() => {}));
  await render();
  expect(host.querySelector("progress")).toBeTruthy();
  expect(host.querySelector("h3")?.textContent).toContain("智谱免费版");
  expect(host.querySelector("textarea")).toBeNull();
  await render(large);
  expect(generate.mock.calls[0][1].aborted).toBe(true);
  expect(host.querySelector("textarea")?.value).toContain(large.spec);
  expect(confirm).not.toHaveBeenCalled();
});

it("keeps competitor evidence out of the editable plan and requires explicit confirmation", async () => {
  await render(large);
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

it("preserves manual edits across UI languages, but resets them on SKU or site changes", async () => {
  await render();
  edit(0, "Edited title");
  await render(small, "US", en);
  expect(generate).toHaveBeenCalledTimes(1);
  expect(host.querySelector("textarea")?.value).toBe("Edited title");
  await render(large, "US", en);
  expect(host.querySelector("textarea")?.value).toContain(large.spec);
  edit(0, "American title");
  const jp = { ...large, price: 3480, cost: 2330, discount: 10, profit: 802, margin: 25.6 };
  await render(jp, "JP", en, { ...pick, skus: [jp] });
  expect(host.textContent).toContain("Amazon Japan");
  expect(host.textContent).toContain("¥3,132");
  expect(host.querySelectorAll("textarea[lang=ja]")).toHaveLength(9);
  act(() => button("Confirm and open Studio").click());
  expect(confirm.mock.calls[0][0].title).toContain("玄関マット");
  expect(confirm.mock.calls[0][0].title).not.toContain("American title");
});

it("protects edited text on back, and refuses unavailable or unrelated variants", async () => {
  await render();
  edit(0, "Check the title");
  act(() => button("返回制作设置").click());
  expect(back).not.toHaveBeenCalled();
  act(() => button("继续编辑").click());
  expect(host.querySelector("textarea")?.value).toBe("Check the title");
  act(() => button("返回制作设置").click());
  act(() => button("放弃修改并返回").click());
  expect(back).toHaveBeenCalledOnce();
  for (const sku of [{ ...small, eligible: false }, { ...small, sku: "B123456789" }]) {
    await render(sku);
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
