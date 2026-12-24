import { afterEach, expect, it, vi } from "vitest";
import { catalog } from "../data";
import { makeDraft } from "../draft";
import { approve, enqueue, seed, storageKey } from "../service";
import type { Translate } from "../types";
import { rankCreators } from "./campaign";
import { library, shootingBrief } from "./library";

const zh: Translate = text => text;
const en: Translate = (_, text) => text;
afterEach(() => { vi.unstubAllGlobals(); });

it("adds the two campaign scenes without changing the original twelve products", () => {
  const { wagon, throw: blanket } = library("preview", zh);
  expect(catalog(zh)).toHaveLength(12);
  expect(catalog(zh).some(p => p.id === "wagon")).toBe(false);
  expect(wagon.price).toBe(89.99);
  expect(wagon.product.name).toBe("户外折叠推车");
  expect(wagon.assets.map(a => a.url)).toEqual(["/marketing/creators/wagon.webp", "/marketing/creators/soccer.webp"]);
  expect(wagon.assets.every(a => a.kind === "scene" && a.poster === a.url)).toBe(true);
  expect(blanket.price).toBe(39.99);
  expect(blanket.product).toEqual(catalog(zh).find(p => p.id === "throw"));
  expect(blanket.assets[0].url).toBe("/marketing/throw.webp");
  expect(blanket.assets.map(a => a.url).sort()).toEqual([
    "/marketing/throw-detail.webp", "/marketing/throw-white.webp", "/marketing/throw.webp",
  ]);
});

it("prefers the current account's approved image without exposing drafts or writing to the workbench", () => {
  const product = catalog(en).find(p => p.id === "throw")!;
  const draft = makeDraft(product, { kind: "image", variant: "detail", language: "en" }, en);
  const approved = approve(enqueue(seed(0, en), draft, "my-detail", 0), "my-detail", 6000);
  const state = enqueue(approved, { ...draft, variant: "scene" }, "unreviewed", 0);
  const setItem = vi.fn();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => key === storageKey("mine") ? JSON.stringify(state) : null,
    setItem,
  });
  const assets = library("mine", en).throw.assets;
  expect(assets).toHaveLength(3);
  expect(assets.map(a => a.id)).toContain("asset-my-detail");
  expect(assets.map(a => a.id)).not.toContain("asset-unreviewed");
  expect(library("another", en).throw.assets.map(a => a.id)).not.toContain("asset-my-detail");
  expect(setItem).not.toHaveBeenCalled();
});

it.each(["wagon", "throw"] as const)("uses the shared 15-second cut with English %s directions tailored to each creator", item => {
  const chinese = library("preview", zh)[item].product;
  const english = library("preview", en)[item].product;
  const ranked = rankCreators(2000, "orders", item);
  const briefs = ranked.map(creator => {
    const brief = shootingBrief(chinese, creator, zh);
    expect(brief).toEqual(shootingBrief(english, creator, en));
    expect(brief).toContain(creator.angleEn);
    expect(brief).not.toMatch(/\p{Script=Han}/u);
    expect(brief.split("\n").map(line => line.split(" ")[0])).toEqual(["0–2s", "2–4s", "4–8s", "8–12s", "12–15s"]);
    if (item === "wagon") expect(brief).not.toMatch(/bedroom|living room|kitchen|bathroom/);
    return brief;
  });
  expect(new Set(briefs).size).toBe(ranked.length);
});
