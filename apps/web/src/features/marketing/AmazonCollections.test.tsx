/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AmazonSelection } from "./AmazonSelection";
import { exampleSamples } from "./amazonImport";
import type { AmazonBatch, AmazonSample } from "./amazonTypes";
import { catalog } from "./data";
import type { Translate } from "./types";

vi.mock("./amazonSelection.module.css", () => ({ default: {} }));
vi.mock("./amazonProgress.module.css", () => ({ default: {} }));
vi.mock("./amazonListing.module.css", () => ({ default: {} }));

const zh: Translate = v => v;
const en: Translate = (_, v) => v;
const user = { save: vi.fn(), confirm: vi.fn() };
const path = "/api/v1/marketing/amazon-collections";
const requestId = "877742c4-3930-482d-a95d-9041e52e3718";
const jp: AmazonSample = {
  site: "JP", asin: "B000000011", title: "浴室マット", sourcePrice: 12, currency: "USD",
  url: "https://www.amazon.co.jp/dp/B000000011", capturedAt: "2026-10-01T01:00:00Z",
  bullets: ["吸水"], positive: ["ずれない"], negative: ["洗えません"],
};
const us: AmazonSample = { ...jp, site: "US", url: "https://www.amazon.com/dp/B000000011", title: "Door mat" };
const page = { batches: [{
  id: "sample-id", site: "JP", title: jp.title, capturedAt: jp.capturedAt, savedAt: jp.capturedAt, count: 1, withReviews: 1,
}], hasMore: false };
const payload = { version: 1, items: [jp] };
const ok = (data: unknown) => Response.json({ success: true, data });
const failed = () => Response.json({ success: false, error: { code: "INTERNAL_ERROR", message: "Unavailable" } }, { status: 503 });
const api = vi.fn<typeof fetch>();
let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", api);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

function render(batch?: AmazonBatch, t = zh) {
  act(() => root.render(<AmazonSelection products={catalog(t)} t={t} session={{ ...user, batch }}
    back={() => {}}/>));
}

function button(text: string) {
  const btn = [...host.querySelectorAll("button")].find(el => el.textContent?.trim() === text || el.getAttribute("aria-label") === text);
  if (!btn) throw new Error("Missing " + text);
  return btn;
}
const click = async (name: string) => act(async () => button(name).click());
const form = () => act(async () => {
  host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
});
const archive = "datafoundry:amazon-archive";
function send(value: unknown, type = archive, origin = location.origin, source: Window | null = window) {
  return act(async () => {
    window.dispatchEvent(new MessageEvent("message", { origin, source, data: { type, requestId, payload: value } }));
  });
}

const progress = () => host.querySelector('[role="progressbar"][aria-label="选品进度"]');

it("reveals picks after six seconds on entry and after a fresh analysis", async () => {
  vi.useFakeTimers();
  render();
  function checkDelay() {
    expect(progress()?.getAttribute("aria-valuenow")).toBe("0");
    expect(host.textContent).toContain("正在识别同款竞品");
    expect(host.querySelector("article")).toBeNull();
    act(() => { vi.advanceTimersByTime(3000); });
    expect(progress()?.getAttribute("aria-valuenow")).toBe("50");
    expect(host.textContent).toContain("正在提炼买家需求");
    act(() => { vi.advanceTimersByTime(2999); });
    expect(progress()?.getAttribute("aria-valuenow")).toBe("99");
    expect(host.textContent).toContain("正在匹配自家商品");
    expect(host.textContent).not.toContain("自家商品推荐");
    act(() => { vi.advanceTimersByTime(1); });
    expect(progress()).toBeNull();
    expect(host.textContent).toContain("自家商品推荐");
    expect(host.querySelector("article")?.textContent).toContain("RH-ENTRY-4575");
  }
  checkDelay();
  await click("调整样本与门槛");
  await form();
  checkDelay();
  expect(user.save).toHaveBeenCalledTimes(1);
  expect(api).not.toHaveBeenCalled();
});

it("skips the wait immediately and keeps the results visible when changing a variant", async () => {
  vi.useFakeTimers();
  render(undefined, en);
  expect(host.querySelector('[role="progressbar"][aria-label="Selection progress"]')).not.toBeNull();
  await click("Skip");
  expect(host.querySelector('[role="progressbar"]')).toBeNull();
  await click("60 × 90 cm");
  expect(host.querySelector("article")?.textContent).toContain("RH-ENTRY-6090");
  expect(vi.getTimerCount()).toBe(0);
  expect(user.save).not.toHaveBeenCalled();
});

it("cancels pending selection timers when leaving the page", () => {
  vi.useFakeTimers();
  render();
  act(() => { vi.advanceTimersByTime(1500); });
  expect(progress()).not.toBeNull();
  act(() => root.render(null));
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["US", "JP"] as const)("switches between seven new and three live %s examples without replaying the wait", async site => {
  render({ samples: exampleSamples(site), demo: true, limit: 10,
    settings: { site, minMargin: 15, minProfit: site === "US" ? 3 : 300 } });
  await click("跳过");
  expect(host.querySelectorAll("article")).toHaveLength(7);
  await click("在售优化 3");
  expect(host.querySelectorAll("article")).toHaveLength(3);
  await click("潜力新品 7");
  expect(host.querySelectorAll("article")).toHaveLength(7);
  expect(progress()).toBeNull();
});

it.each(["US", "JP"] as const)("shows only recommended styles in each %s tier filter", async site => {
  render({ samples: exampleSamples(site), demo: true, limit: 10,
    settings: { site, minMargin: 15, minProfit: site === "US" ? 3 : 300 } });
  await click("跳过");
  for (const [name, size] of [["潜力新品 7", 7], ["在售优化 3", 3]] as const) {
    await click(name);
    const filters = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="按层级筛选"] button')];
    expect(filters).toHaveLength(4);
    let sum = 0;
    for (const filter of filters.slice(1)) {
      const [tier, , count] = filter.textContent!.split(" ");
      if (filter.disabled) {
        expect(count).toBe("0");
        continue;
      }
      await click(filter.textContent!);
      const actual = [...host.querySelectorAll<HTMLSelectElement>('article select[aria-label^="确认层级"]')];
      expect(actual).toHaveLength(Number(count));
      expect(actual.every(el => el.value === tier)).toBe(true);
      sum += actual.length;
    }
    expect(sum).toBe(size);
  }
  expect(user.confirm).not.toHaveBeenCalled();
});

it("opens the example locally and never archives demo data", async () => {
  render();
  expect(host.querySelector("[data-amazon-archive-receiver]")?.getAttribute("data-amazon-archive-receiver")).toBeTruthy();
  await click("新建分析");
  await click("预览示例");
  await form();
  expect(api).not.toHaveBeenCalled();
  expect(user.save).toHaveBeenCalledWith(expect.objectContaining({ demo: true }));
});

it("automatically archives both markets before analysis and retries without changing the selection", async () => {
  api.mockResolvedValueOnce(failed()).mockResolvedValueOnce(ok({ saved: 2, created: 2 }));
  render();
  await send({ version: 1, items: [jp, us] }, "datafoundry:amazon-selection");
  expect(progress()).toBeNull();
  expect(host.textContent).toContain("采集预览 · 1/1");
  expect(host.textContent).toContain("未能确认入库");
  expect(api).toHaveBeenCalledTimes(1);
  const [url, init] = api.mock.calls[0];
  expect(url).toBe(path);
  expect(init).toMatchObject({ method: "POST", credentials: "same-origin" });
  expect(JSON.parse(String(init?.body)).items).toMatchObject([jp, us]);
  await form();
  expect(user.save).toHaveBeenCalledWith(expect.objectContaining({ samples: [expect.objectContaining(jp)] }));
  await click("跳过");
  await click("重试保存");
  expect(api.mock.calls[1][1]?.body).toEqual(init?.body);
  expect(host.textContent).toContain("已保存 2 件竞品");
  expect(user.save).toHaveBeenCalledTimes(1);
});

it("archives only valid file rows and handles duplicate server receipts", async () => {
  api.mockResolvedValueOnce(ok({ saved: 1, created: 0 }));
  render();
  const file = new File([JSON.stringify({ version: 1, items: [jp, { site: "bad" }] })], "amazon.json", { type: "application/json" });
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [file] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(host.textContent).toContain("忽略无效项 1");
  expect(host.textContent).toContain("未重复保存");
  expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toMatchObject(payload);
  await click("取消");
  expect(progress()).toBeNull();
  expect(host.textContent).toContain("自家商品推荐");
  expect(user.save).not.toHaveBeenCalled();
});

it("acknowledges archive-only saves after the database confirms, without interrupting the current preview", async () => {
  render();
  await click("新建分析");
  await click("预览示例");
  const reply = vi.spyOn(window, "postMessage").mockImplementation(() => {});
  let complete!: (response: Response) => void;
  api.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
  await send(payload);
  expect(api).toHaveBeenCalledTimes(1);
  expect(reply).not.toHaveBeenCalled();
  await act(async () => complete(ok({ saved: 1, created: 1 })));
  expect(reply).toHaveBeenCalledWith({ type: "DATAFOUNDRY_AMAZON_ARCHIVED", count: 1, requestId }, location.origin);
  expect(host.textContent).toContain("模拟竞品预览");
  expect(host.textContent).not.toContain(jp.asin);
  expect(user.save).not.toHaveBeenCalled();
});

it("ignores foreign senders and returns zero for invalid, oversized, incomplete or failed archives", async () => {
  render();
  const reply = vi.spyOn(window, "postMessage").mockImplementation(() => {});
  await send(payload, archive, "https://different.example");
  await send(payload, archive, location.origin, null);
  expect(reply).not.toHaveBeenCalled();
  await send({ ...payload, items: [jp, {}] });
  await send({ ...payload, padding: "1".repeat(2 * 1024 * 1024) });
  expect(api).not.toHaveBeenCalled();
  api.mockResolvedValueOnce(failed()).mockResolvedValueOnce(ok({ saved: 0, created: 0 }));
  await send(payload);
  await send(payload);
  expect(reply).toHaveBeenCalledTimes(4);
  for (const [message] of reply.mock.calls) expect(message).toMatchObject({ count: 0, requestId });
  expect(host.textContent).toContain("1 批竞品未能确认入库");
  api.mockResolvedValueOnce(ok({ saved: 1, created: 0 }));
  await send(payload);
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(reply).toHaveBeenLastCalledWith({ type: "DATAFOUNDRY_AMAZON_ARCHIVED", count: 1, requestId }, location.origin);
});

it("filters and pages history and reuses an existing snapshot without posting a second copy", async () => {
  render();
  api.mockResolvedValueOnce(ok(page)).mockResolvedValueOnce(ok(page)).mockResolvedValueOnce(ok({ ...page, hasMore: true }))
    .mockResolvedValueOnce(ok(page)).mockResolvedValueOnce(ok(payload));
  await click("竞品库");
  expect(progress()).toBeNull();
  expect(host.textContent).toContain("1 件含评价");
  const market = host.querySelector<HTMLSelectElement>('select[aria-label="筛选站点"]')!;
  await act(async () => { market.value = "JP"; market.dispatchEvent(new Event("change", { bubbles: true })); });
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, " " + jp.asin + " ");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await form();
  await click("下一页");
  expect(host.textContent).toContain("第 2 页");
  await click("使用此批次");
  expect(api.mock.calls.map(args => args[0])).toEqual([
    path + "?offset=0", path + "?site=JP&offset=0", path + "?site=JP&q=" + jp.asin + "&offset=0",
    path + "?site=JP&q=" + jp.asin + "&offset=20", path + "/sample-id",
  ]);
  expect(host.textContent).toContain("竞品库预览");
  expect(host.textContent).toContain(jp.asin);
  expect(host.textContent).toContain("未参与比价");
  expect(user.save).not.toHaveBeenCalled();
  await form();
  expect(user.save).toHaveBeenCalledWith(expect.objectContaining({
    samples: [expect.objectContaining(jp)], fromLibrary: true, demo: false,
  }));
  expect(api).toHaveBeenCalledTimes(5);
});

it("offers an explicit migration for the last real local batch, with library error recovery in English", async () => {
  render({ samples: [jp], demo: false, settings: { site: "JP" }, limit: 10 }, en);
  expect(api).not.toHaveBeenCalled();
  api.mockResolvedValueOnce(failed()).mockResolvedValueOnce(ok({ batches: [], hasMore: false }))
    .mockResolvedValueOnce(ok({ saved: 1, created: 1 })).mockResolvedValueOnce(ok(page));
  await click("Competitor library");
  expect(host.textContent).toContain("Library unavailable");
  await click("Reload");
  expect(host.textContent).toContain("No collections yet");
  await click("Save local batch (1)");
  expect(JSON.parse(String(api.mock.calls[2][1]?.body))).toEqual(payload);
  expect(host.textContent).toContain(jp.title);
});

it("ignores an in-flight history request after a new extension import", async () => {
  render();
  let complete!: (response: Response) => void;
  api.mockResolvedValueOnce(ok(page)).mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }))
    .mockResolvedValueOnce(ok({ saved: 1, created: 1 }));
  await click("竞品库");
  await click("使用此批次");
  await send({ version: 1, items: [us] }, "datafoundry:amazon-selection");
  expect(api.mock.calls[1][1]?.signal?.aborted).toBe(true);
  await act(async () => complete(ok(payload)));
  expect(host.textContent).toContain(us.title);
  expect(host.textContent).not.toContain(jp.title);
});
