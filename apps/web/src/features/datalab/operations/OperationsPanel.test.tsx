/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { OpsState } from "@datafoundry/contracts";
import { queryOps } from "../../../../../api/src/platform-ops-data";
import { configApi } from "../../../lib/config-api/client";
import OperationsPanel from "./OperationsPanel";

vi.mock("./Dashboard.module.css", () => ({ default: {} }));
vi.mock("./TikTokAnalysis.module.css", () => ({ default: {} }));
vi.mock("./TikTokMonitor.module.css", () => ({ default: {} }));
vi.mock("./Panel.module.css", () => ({ default: {} }));
vi.mock("../../../lib/config-api/client", () => ({
  configApi: { getOperations: vi.fn(), getOperation: vi.fn(), updateOperation: vi.fn() },
}));
vi.mock("../../../workbench/chat/ChatMessageMeta", () => ({
  ChatMessageFeedbackProvider: ({children}: React.PropsWithChildren) => children,
  ChatMessageTime: () => null, ChatReplyFeedback: () => null, CopyContentButton: () => null, DataMessageHeader: () => null,
}));
vi.mock("../../../workbench/chat/ArtifactMarkdownPreview", () => ({
  RichMarkdown: ({content}: {content: string}) => content,
}));
vi.mock("recharts", async original => ({
  ...await original<typeof import("recharts")>(), ResponsiveContainer: () => null,
}));

const snapshot = queryOps({days: 7});
const time = "2026-12-12T12:00:00Z";
const saved: OpsState = {
  view: "overview", sessionId: "saved", reportId: "report", revision: 1, status: "draft", title: "渠道诊断",
  updatedAt: time, snapshot, filter: snapshot.filter, draft: { diagnosis: "广告成本上升", action: "核对搜索词", change: "" },
  turns: [{id: "turn", user: "哪里有异常？", assistant: "广告效率下降。", model: "test", sentAt: time, repliedAt: time}],
};
let root: Root;
let host: HTMLElement;
const panel = () => host.querySelector<HTMLElement>('aside[aria-label="运营助手"]:not([hidden])');
const input = () => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="询问运营助手"]')!;

beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(configApi.getOperations).mockResolvedValue({dashboard: snapshot, records: [saved]});
  vi.mocked(configApi.getOperation).mockResolvedValue({state: saved});
  vi.mocked(configApi.updateOperation).mockResolvedValue({state: saved});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<OperationsPanel initial={{view: "overview"}}
    panelWidth={400} resizeHandle={<div role="separator" aria-label="调整运营助手宽度"/>}
    models={[{id: "test", name: "test", enabled: true, description: ""}]} modelId="test" loading={false}
    onLocation={vi.fn()} onRemember={vi.fn()} onBack={vi.fn()} onModel={vi.fn()} configure={vi.fn()}/>));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function click(label: string) {
  const button = Array.from(host.querySelectorAll("button")).find(b =>
    (b.getAttribute("aria-label") ?? b.textContent?.trim())?.startsWith(label));
  expect(button, label).toBeDefined();
  await act(async () => button!.click());
}
function typeQuestion(text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input(), text);
    input().dispatchEvent(new Event("input", {bubbles: true}));
  });
}

it("keeps the dashboard interactive and an unsent question intact when toggling the assistant", async () => {
  await click("AI 助手");
  expect(panel()?.querySelector('[role="separator"]')).toBeTruthy();
  expect(host.querySelector('[aria-label="收起抽屉"]')).toBeNull();
  typeQuestion("哪里有异常？");
  await click("支付订单");
  expect(host.textContent).toContain("支付订单趋势");
  expect(panel()).toBeTruthy();
  await click("收起运营助手");
  expect(panel()).toBeNull();
  await click("AI 助手");
  expect(input().value).toBe("哪里有异常？");
  await click("发送运营问题");
  expect(panel()?.textContent).toContain("广告效率下降。");
  expect(input().value).toBe("");
});

it("keeps a restored report's scope and follow-up session while the dashboard filter changes", async () => {
  await click("复盘报告");
  await click(saved.title);
  expect(panel()?.textContent).toContain(saved.draft.diagnosis);
  await click("继续追问");
  await click("经营总览");
  const days = host.querySelector<HTMLSelectElement>('select[aria-label="时间"]')!;
  vi.mocked(configApi.getOperations).mockResolvedValue({dashboard: queryOps({days: 30}), records: [saved]});
  await act(async () => {
    days.value = "30";
    days.dispatchEvent(new Event("change", {bubbles: true}));
  });
  expect(days.value).toBe("30");
  expect(panel()?.textContent).toContain("近 7 天");
  typeQuestion("请给出依据");
  await click("发送运营问题");
  expect(configApi.updateOperation).toHaveBeenCalledWith("saved", expect.objectContaining({action: "chat", text: "请给出依据"}));
});

it("opens the report tab for an explicit report request", async () => {
  await click("生成经营报告");
  await click("发送运营问题");
  expect(panel()?.querySelector('[data-report="draft"]')?.textContent).toContain(saved.draft.diagnosis);
  expect(input()).toBeNull();
});
