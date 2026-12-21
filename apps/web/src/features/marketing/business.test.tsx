/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Alerts } from "./Alerts";
import { Listings } from "./Listings";
import type { Workspace } from "./types";

vi.mock("./business.module.css", () => ({ default: {} }));
vi.mock("./media.module.css", () => ({ default: {} }));

let host: HTMLDivElement;
let root: Root;
let w: Workspace;
let close: () => void;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  close = vi.fn();
  w = {
    t: zh => zh, products: [{
      id: "rug", name: "地毯", category: "rug", scene: "living", stock: 46,
      imageUrl: "/rug.webp", productUrl: "/rug.webp", videoUrl: "/rug.mp4", sellingPoint: "柔软",
    }],
    strategies: [{
      id: "jp", productId: "rug", market: "日本", channel: "Instagram", price: "¥3500",
      point: "舒适", offer: "九折", language: "ja", stage: "pending", reason: "热销", assetIds: [],
    }],
    alerts: [{
      id: "low", strategyId: "jp", status: "open", title: "点击率下降", advice: "更换场景图",
      metric: "点击率", unit: "%", values: [5, 5, 4, 4, 3, 3, 2], type: "ctr", level: "high",
    }],
    draft: { productId: "rug", kind: "image", variant: "scene", channel: "Instagram", language: "ja", prompt: "", shots: [], style: "" },
    assets: [], tasks: [], favorites: [], setDraft: vi.fn(), create: vi.fn(), submit: vi.fn(), viewAsset: vi.fn(),
    favorite: vi.fn(), review: vi.fn(), retry: vi.fn(), redo: vi.fn(), accept: vi.fn(), reject: vi.fn(),
    publish: vi.fn(), fix: vi.fn(), resolve: vi.fn(),
  };
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function dialogAction(label: string) {
  const button = [...host.querySelectorAll<HTMLButtonElement>("dialog button")].find(b => b.textContent === label);
  expect(button).toBeDefined();
  return button!;
}

it("keeps edits local until the strategy is accepted and blocks blank selling points", () => {
  act(() => root.render(<Listings w={w} strategyId="jp" close={close} />));
  const point = host.querySelector("textarea")!;
  function edit(value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(point, value);
      point.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  edit(" ");
  expect(dialogAction("采纳并制作").disabled).toBe(true);
  edit(" 亲肤 ");
  act(() => dialogAction("采纳并制作").click());
  expect(w.accept).toHaveBeenCalledWith({ ...w.strategies[0], point: "亲肤" });
  expect(w.strategies[0].point).toBe("舒适");
  expect(w.publish).not.toHaveBeenCalled();
});

it("offers simulated publication for ready products and closes the routed drawer", () => {
  w.strategies[0].stage = "ready";
  act(() => root.render(<Listings w={w} filter="ready" strategyId="jp" close={close} />));
  act(() => dialogAction("模拟上架").click());
  expect(close).toHaveBeenCalledOnce();
  expect(w.publish).toHaveBeenCalledWith("jp");
});

it("shows the confirmed Amazon fields and exact SKU as read-only details", () => {
  const listing = {
    title: "クリーム色のラグ", bullets: ["毛並み", "色合い", "形", "用途", "サイズ"],
    description: "ソファのそばに。", images: "白い背景に置く。", video: "毛並みを撮影する。",
  };
  const strategy = w.strategies[0];
  Object.assign(strategy, { channel: "Amazon", stage: "making", sku: "RH-RUG-160230",
    spec: "160 × 230 cm", stock: 32, amazonListing: listing });
  act(() => root.render(<Listings w={w} strategyId="jp" close={close} />));
  const dialog = host.querySelector("dialog")!;
  expect(dialog.querySelectorAll("select, textarea, input")).toHaveLength(0);
  for (const text of ["RH-RUG-160230", "160 × 230 cm", "库存 32 件", "已确认的 Amazon Listing",
    listing.title, listing.description, listing.images, listing.video]) {
    expect(dialog.textContent).toContain(text);
  }
  expect([...dialog.querySelectorAll("ol li")].map(node => node.textContent)).toEqual(listing.bullets);
  act(() => dialogAction("继续制作").click());
  expect(w.accept).toHaveBeenCalledWith(strategy);
});

it("shows the daily series, routes remediation, and excludes resolved alerts from the active filter", () => {
  w.t = (_, en) => en;
  w.alerts.push({ ...w.alerts[0], id: "fixed", status: "resolved", title: "closed incident" });
  act(() => root.render(<Alerts w={w} alertId="low" filter="active" close={close} />));
  expect(host.textContent).not.toContain("closed incident");
  expect(host.querySelector('dialog [role="img"]')?.getAttribute("aria-label")).toContain("5%, 5%, 4%, 4%, 3%, 3%, 2%");
  act(() => dialogAction("Apply suggestion").click());
  expect(w.fix).toHaveBeenCalledWith("low");
  expect(w.resolve).not.toHaveBeenCalled();
  act(() => dialogAction("Mark resolved").click());
  expect(w.resolve).toHaveBeenCalledWith("low");
  expect(close).toHaveBeenCalledOnce();
});

it("keeps paused compliance listings in remediation until content is revised and republished", () => {
  w.alerts[0].type = "compliance";
  w.strategies[0].stage = "fix";
  act(() => root.render(<Alerts w={w} alertId="low" close={close} />));
  const dialog = host.querySelector("dialog")!;
  expect(dialog.textContent).toContain("重新模拟上架");
  expect(dialog.textContent).not.toContain("标记已处理");
  act(() => dialogAction("采纳整改建议").click());
  expect(w.fix).toHaveBeenCalledWith("low");
  expect(w.resolve).not.toHaveBeenCalled();
});
