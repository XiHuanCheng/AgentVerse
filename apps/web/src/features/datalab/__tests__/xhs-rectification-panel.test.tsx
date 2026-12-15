/** @vitest-environment happy-dom */
import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { configApi } from "../../../lib/config-api";
import type { XhsRectificationRecord } from "../../../lib/config-api/shop-review";
import XhsRectificationPanel from "../components/XhsRectificationPanel";

vi.mock("../../../workbench/identity", () => ({ useDataTaskIdentity: () => ({ scopeKey: "test-workspace" }) }));
vi.mock("../components/XhsRectificationPanel.module.css", () => ({ default: {} }));
vi.mock("../components/XhsWorkbenchPanel.module.css", () => ({ default: {} }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pending: XhsRectificationRecord = {
  taskId: "approved-demo-report", reportId: "approved-demo-report", sessionId: "demo-review-thread",
  storeName: "山径日用店", productKey: "simulation:trail-bag", target: "轻量通勤包", targetScope: "product",
  sku: "trail-bag", simulation: true, status: "pending", createdAt: "2026-12-09T03:00:00Z",
  draft: { target: "轻量通勤包", action: "更换推广素材", replacementCreative: "新素材", metric: "支付转化率" },
};

it.each(["pending", "executed"] as const)("shows %s simulation details and returns to the demo chat", async (status) => {
  const record: XhsRectificationRecord = status === "executed" ? {
    ...pending, status,
    execution: {
      beforeCreative: "原素材", afterCreative: "新素材", executedAt: "2026-12-09T04:00:00Z",
      profileName: "配置模型", toolCallId: "demo-tool-call",
    },
  } : pending;
  const list = vi.spyOn(configApi, "listXhsRectifications").mockResolvedValue({ records: [record] });
  const back = vi.fn(async () => undefined);

  await act(async () => root.render(createElement(XhsRectificationPanel, {
    focusedTaskId: record.taskId,
    onBackToReview: back,
  })));

  expect(list).toHaveBeenCalledOnce();
  expect(host.textContent).toContain("模拟");
  expect(host.querySelector("textarea")).toBeNull();
  if (status === "executed") {
    expect(host.textContent).toContain("已模拟执行");
    expect(host.textContent).toContain("执行前素材原素材");
    expect(host.textContent).toContain("执行后素材新素材");
  } else {
    expect(host.textContent).toContain("待执行");
    expect(host.textContent).toContain("请返回模拟复盘对话");
  }

  const returnButton = [...host.querySelectorAll("button")].find((button) => button.textContent === "返回模拟复盘");
  expect(returnButton).toBeDefined();
  await act(async () => returnButton!.click());
  expect(back).toHaveBeenCalledWith(record.sessionId, "shop-review-demo");
});
