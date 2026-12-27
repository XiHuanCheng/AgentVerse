/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Marketing } from "./index";
import { posterImage, type PosterJob, type PosterRequest } from "./poster-jobs";
import { catalog, localizedCopy } from "./data";
import { makeDraft } from "./draft";

vi.mock("./posters.module.css", () => ({ default: {} }));
vi.mock("./marketing.module.css", () => ({ default: {} }));
vi.mock("./amazonSelection.module.css", () => ({ default: {} }));
vi.mock("./amazonProgress.module.css", () => ({ default: {} }));
vi.mock("./amazonListing.module.css", () => ({ default: {} }));
vi.mock("./creativeChat.module.css", () => ({ default: {} }));
vi.mock("./videoReferences.module.css", () => ({ default: {} }));
vi.mock("./studio.module.css", () => ({ default: {} }));
vi.mock("./media.module.css", () => ({ default: {} }));
vi.mock("./business.module.css", () => ({ default: {} }));

const url = "/api/v1/marketing/jobs";
const item = url + "/poster-1";
const t = (text: string) => text;
const initial = (): PosterJob => ({
  jobId: "poster-1", createdAt: "2026-12-15T00:00:00Z", attempt: 0, reviewed: false,
  status: "queued", draft: makeDraft(catalog(t)[0], { kind: "image", variant: "poster" }, t),
});

const reply = (data: unknown) => new Response(JSON.stringify({ success: true, data }));
let host: HTMLDivElement;
let root: Root;
let job: PosterJob | undefined;
let enabled: boolean;
const requests: PosterRequest[] = [];
const fetcher = vi.fn(async (path: string, init: RequestInit = {}) => {
  expect(init.credentials).toBe("same-origin");
  if (init.method !== "POST") {
    if (path === url) return reply({ enabled, jobs: job ? [job] : [] });
    if (path === item) return reply(job);
  } else {
    expect(init.headers).toMatchObject({ "X-CSRF-Token": "test-token" });
    const body = JSON.parse(String(init.body));
    if (path === url) {
      requests.push(body);
      job = { ...initial(), draft: body.draft };
    } else if (path === item + "/cancel") {
      job = { ...job!, status: "canceled" };
    } else if (path === item + "/retry") {
      job = { ...job!, status: "queued", error: undefined };
    } else if (path === item + "/review") {
      expect(body).toEqual({ artifactId: job!.artifactId });
      job = { ...job!, reviewed: true };
    } else throw new Error(path);
    return reply(job);
  }
  throw new Error(path);
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetcher);
  localStorage.clear();
  sessionStorage.clear();
  document.cookie = "df_csrf=test-token; path=/";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  requests.length = 0;
  job = undefined;
  enabled = true;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetcher.mockClear();
});

async function render(scope = "owner", key = "first") {
  await act(async () => root.render(<Marketing key={key} scopeKey={scope} locale="zh-CN"/>));
}

function button(label: string) {
  const match = [...host.querySelectorAll("button")].find(b => b.textContent?.trim() === label);
  expect(match, label).toBeDefined();
  return match!;
}

async function click(label: string) {
  await act(async () => button(label).click());
}

it("does not fetch or fabricate results in demo mode or when the service is disabled", async () => {
  enabled = false;
  await render();
  expect(fetcher).not.toHaveBeenCalled();
  await click("海报任务");
  expect(host.textContent).toContain("未启用海报服务");
  expect(host.querySelector("form")).toBeNull();
  await click("返回本地演示");
  expect(host.querySelectorAll('[role="tab"]')).toHaveLength(6);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("creates a real poster, restores on reload, polls and approves only the returned version", async () => {
  await render();
  await click("海报任务");
  await click("提交海报");
  expect(requests).toHaveLength(1);
  expect(requests[0].draft).toMatchObject({
    kind: "image", variant: "poster", productId: "rug", language: "ja",
    copyText: localizedCopy("rug", "ja", "poster"),
  });
  expect(requests[0].idempotencyKey).toBeTruthy();
  expect(button("已有相同任务").disabled).toBe(true);
  job = { ...job!, attempt: 1, status: "running" };
  await render("owner", "reload");
  expect(host.textContent).toContain("合成中");
  job = { ...job, status: "completed", artifactId: "v1", artifactUrl: item + "/artifact" };
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(fetcher).toHaveBeenCalledWith(item, expect.objectContaining({ cache: "no-store" }));
  expect(host.querySelector("article img")?.getAttribute("src")).toBe(item + "/artifact");
  expect(host.querySelector("a[download]")?.getAttribute("href")).toBe(item + "/artifact");
  expect(host.textContent).toContain("待审核");
  await click("审核通过");
  expect(job.reviewed).toBe(true);
  expect(job.status).toBe("completed");
  expect(host.textContent).not.toContain("待审核");
  const n = fetcher.mock.calls.length;
  await act(async () => vi.advanceTimersByTimeAsync(8000));
  expect(fetcher).toHaveBeenCalledTimes(n);
  await render("other-user", "switch");
  expect(host.textContent).not.toContain("poster-1");
  expect(fetcher).toHaveBeenCalledTimes(n);
});

it("retries a failure on the same job, and ignores a stale running response after cancellation", async () => {
  job = { ...initial(), status: "failed", attempt: 1, error: "Render failed" };
  await render();
  await click("海报任务");
  expect(host.textContent).toContain("Render failed");
  await click("重试任务");
  expect(job.status).toBe("queued");
  expect(host.textContent).not.toContain("Render failed");
  let finish!: (value: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  const late = reply({ ...job, attempt: 2, status: "running" });
  await click("取消任务");
  await act(async () => finish(late));
  expect(job.status).toBe("canceled");
  expect(host.textContent).toContain("已取消");
  expect(host.textContent).not.toContain("合成中");
  expect(host.querySelector("article img")).toBeNull();
  expect(requests).toHaveLength(0);
});

it("reuses the unacknowledged request key after a failed submit and reload", async () => {
  await render();
  await click("海报任务");
  let previous!: PosterRequest;
  fetcher.mockImplementationOnce(async (_, init) => {
    previous = JSON.parse(String(init?.body));
    throw new Error("lost response");
  });
  await click("提交海报");
  expect(host.textContent).toContain("未收到操作确认");
  await render("owner", "reload");
  await click("提交海报");
  expect(requests).toEqual([previous]);
  expect(host.textContent).toContain("排队中");
});

it("uses the Studio image draft but does not send its conversation or submit on navigation", async () => {
  await render();
  await click("创作中心");
  await click("图片生成");
  await click("在服务端制作海报");
  expect(requests).toEqual([]);
  await click("提交海报");
  expect(requests[0].draft.copyText).toBeTruthy();
  expect(requests[0].draft).not.toHaveProperty("messages");
  expect(requests[0].draft.variant).toBe("poster");
});

it("rejects artifact links for another job, origin or state", () => {
  const done: PosterJob = { ...initial(), status: "completed", artifactId: "v1" };
  expect(posterImage({ ...done, artifactUrl: "https://example.com/remote" })).toBeUndefined();
  expect(posterImage({ ...done, artifactUrl: url + "/other/artifact" })).toBeUndefined();
  expect(posterImage({ ...done, status: "canceled", artifactUrl: item + "/artifact" })).toBeUndefined();
});
