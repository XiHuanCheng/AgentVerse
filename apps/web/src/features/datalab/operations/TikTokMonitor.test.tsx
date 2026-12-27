/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useOperationsNavigation } from "./Navigation";
import TikTokConversation from "./TikTokConversation";
import { MonitorNotice, TikTokMonitorProvider, useTikTokIncident } from "./TikTokMonitor";
import { tkAnalysis, tkTables } from "./tiktok-data";
import { tkReviewPrompt } from "./tiktok-prompt";

vi.mock("./TikTokMonitor.module.css", () => ({ default: {} }));
vi.mock("../../../i18n/locale-context", () => ({ useLocale: () => ({ locale: "zh-CN" }) }));
vi.mock("../../../workbench/chat/ChatMessageMeta", () => ({
  DataMessageHeader: ({ children }: React.PropsWithChildren) => children,
  ChatMessageTime: ({ dateTime }: { dateTime: string }) => <time dateTime={dateTime}/>,
}));

function Workspace({ scope }: { scope: string }) {
  const nav = useOperationsNavigation(scope, vi.fn());
  const monitor = useTikTokIncident(scope, nav);
  const session = monitor?.session;
  return <TikTokMonitorProvider value={monitor}>
    {monitor && session && <nav>
      <button data-unread={session.unread} data-pinned={session.pinned} data-session={session.id}
        data-stage={monitor.stage} onClick={() => monitor.open("chat")}>{session.title}</button>
      <button onClick={() => monitor.rename("  达人专项  ")}>重命名</button>
      <button onClick={monitor.togglePin}>置顶</button>
      <button onClick={() => { if (monitor.inChat) nav.close(); monitor.remove(); }}>删除</button>
    </nav>}
    <MonitorNotice/>
    {monitor?.inChat && <TikTokConversation onBack={nav.close}/>}
  </TikTokMonitorProvider>;
}

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  host.remove();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
function show(scope = "owner") {
  act(() => root.render(<Workspace key={scope} scope={scope}/>));
}
const notice = () => host.querySelector('[role="status"]');
const entry = () => host.querySelector<HTMLButtonElement>("[data-session]");
const messages = () => host.querySelectorAll('[role="log"] article');
const times = () => Array.from(host.querySelectorAll("time"), t => t.dateTime);
function button(label: string, within: Element = host) {
  const target = Array.from(within.querySelectorAll("button")).find(b =>
    (b.getAttribute("aria-label") ?? b.textContent)?.includes(label));
  expect(target, label).toBeDefined();
  return target!;
}
function click(label: string, within: Element = host) {
  act(() => button(label, within).click());
}
function availableActions() {
  return Array.from(host.querySelectorAll('[role="log"] button'), b => b.textContent)
    .filter(label => label !== "查看数据看板");
}

it("keeps the alert unread in history after dismissing the notice until opening the conversation", () => {
  show();
  expect(notice()?.textContent).toContain("4.27% → 1.76%");
  click("收起预警");
  expect(notice()).toBeNull();
  expect(entry()?.dataset.unread).toBe("true");
  click("泰国店转化预警");
  expect(messages()).toHaveLength(1);
  expect(messages()[0]?.textContent).toContain(tkAnalysis.alert);
  expect(messages()[0]?.textContent).toContain(tkAnalysis.rule);
  expect(messages()[0]?.textContent).toContain(Object.keys(tkTables).length + " 张表关联出 " + tkAnalysis.rows.length + " 条明细");
  expect(entry()?.dataset.unread).toBe("false");
  click("返回数据对话");
  expect(notice()).toBeNull();
  expect(entry()?.dataset.unread).toBe("false");
});

it("times out the floating notice without consuming the unread message", () => {
  vi.useFakeTimers();
  show();
  expect(notice()).not.toBeNull();
  act(() => { vi.advanceTimersByTime(12_000); });
  expect(notice()).toBeNull();
  expect(entry()?.dataset.unread).toBe("true");
  expect(messages()).toHaveLength(0);
});

it("requires each confirmation and links the relisting message to the affected SKU before verification", () => {
  show();
  click("查看监控消息");
  expect(notice()).toBeNull();
  expect(availableActions()).toEqual(["生成复盘"]);
  const review = button("生成复盘");
  act(() => { review.click(); review.click(); });
  expect(messages()).toHaveLength(2);
  expect(host.textContent).toContain(tkReviewPrompt);
  expect(messages()[1]?.textContent).toContain(tkAnalysis.diagnosis);
  expect(availableActions()).toEqual(["确认整改"]);
  click("确认整改");
  expect(messages()[2]?.textContent).toContain("已下架");
  expect(messages()[2]?.textContent).toContain(tkAnalysis.replacement);
  expect(availableActions()).toEqual(["重新上架"]);
  click("重新上架");
  expect(messages()[3]?.textContent).toContain("已重新上架");
  expect(availableActions()).toEqual(["七天复验"]);
  expect(host.textContent).not.toContain(tkAnalysis.verification);
  click("查看数据看板", messages()[3]!);
  const route = { view: "tiktok", shopId: "tiktok-th", productId: "bath" };
  expect(JSON.parse(sessionStorage.getItem("av.ops.location:owner")!)).toEqual({ ...route, monitor: "analysis" });
  expect(messages()).toHaveLength(0);
  click("泰国店转化预警");
  click("七天复验");
  expect(messages()).toHaveLength(5);
  expect(messages()[4]?.textContent).toContain(tkAnalysis.verification);
  expect(availableActions()).toEqual(["重新演练"]);
  expect(entry()?.dataset.stage).toBe("verified");
  click("重新演练");
  expect(messages()).toHaveLength(1);
  expect(entry()?.dataset.stage).toBe("alert");
  click("向 AI 追问");
  expect(JSON.parse(sessionStorage.getItem("av.ops.location:owner")!)).toEqual({ ...route, monitor: "ask" });
});

it("restores timestamps and progress per identity without sending the same alert again", () => {
  show();
  click("泰国店转化预警");
  click("生成复盘");
  const history = times();
  expect(history).toHaveLength(2);
  show("other");
  expect(entry()?.dataset.unread).toBe("true");
  click("查看监控消息");
  expect(messages()).toHaveLength(1);
  show();
  expect(notice()).toBeNull();
  expect(entry()?.dataset.stage).toBe("reviewed");
  expect(entry()?.dataset.unread).toBe("false");
  expect(times()).toEqual(history);
});

it("retains the same renamed, pinned history item through review and identity changes", () => {
  show();
  const id = entry()?.dataset.session;
  click("重命名");
  click("置顶");
  expect(entry()?.textContent).toBe("达人专项");
  expect(entry()?.dataset.unread).toBe("true");
  expect(entry()?.dataset.pinned).toBe("true");
  click("达人专项");
  click("生成复盘");
  show("other");
  expect(entry()?.textContent).toContain("泰国店转化预警");
  expect(entry()?.dataset.pinned).toBe("false");
  show();
  expect(entry()?.dataset.session).toBe(id);
  expect(entry()?.textContent).toBe("达人专项");
  expect(entry()?.dataset.pinned).toBe("true");
  click("置顶");
  expect(entry()?.dataset.pinned).toBe("false");
});

it("removes the conversation for its owner without a fresh alert on reload", () => {
  show();
  click("查看监控消息");
  click("删除");
  expect(entry()).toBeNull();
  expect(messages()).toHaveLength(0);
  show("other");
  expect(entry()?.dataset.unread).toBe("true");
  show();
  expect(entry()).toBeNull();
  expect(notice()).toBeNull();
});
