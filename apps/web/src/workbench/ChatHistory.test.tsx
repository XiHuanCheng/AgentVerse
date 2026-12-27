/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GeneralChat } from "../features/chat";
import { ChatHistory, type ChatFilter, type DataHistoryPane } from "./ChatHistory";
import { useChatGroups } from "./chat-groups";
import type { ChatSession } from "./workspace-state";

vi.mock("../i18n/locale-context", () => ({ useLocale: () => ({ locale: "zh-CN" }) }));
const data = { id: "local", threadId: "shared", title: "销量分析", createdAt: 200, unread: true };
const general = { id: "shared", threadId: "shared", title: "新品上架", createdAt: 100 };
const openData = vi.fn(), onOpen = vi.fn(), open = vi.fn(), change = vi.fn();
const chat = { sessions: [general], pins: [general.id], open, change, running: () => false } as unknown as GeneralChat;
let folders: ReturnType<typeof useChatGroups>;
let host: HTMLDivElement;
let root: Root;

type Options = {
  query?: string; filter?: ChatFilter; pane?: DataHistoryPane;
  dataSessions?: ChatSession[]; generalSessions?: ChatSession[]; activeId?: string;
};
function Harness({ query = "", filter = "all", pane, dataSessions = [data], generalSessions = [general], activeId = "draft" }: Options) {
  folders = useChatGroups("history-test");
  // The shell mounts separate history views with the same folder state.
  return <ChatHistory key={pane ? "data" : "home"} chat={{ ...chat, sessions: generalSessions, id: activeId }}
    home={!pane} query={query} filter={filter}
    folders={folders} dataSessions={dataSessions} openData={openData} onOpen={onOpen} dataPane={pane}/>;
}
function render(options: Options = {}) {
  act(() => root.render(<Harness {...options}/>));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  render();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function click(selector: string, label?: string) {
  const node = Array.from(host.querySelectorAll<HTMLElement>(selector)).find(el => !label || el.textContent === label);
  expect(node, label ?? selector).toBeDefined();
  act(() => node!.click());
}
function fill(text: string, type = "text") {
  const field = host.querySelector<HTMLInputElement>(`dialog input[type="${type}"]`)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const submit = () => click("dialog button[type=submit]");
const titles = (scope = "") => Array.from(host.querySelectorAll(`${scope} .av-chat-entry`),
  row => row.querySelector<HTMLButtonElement>("button[title]")?.title);
const dataToggle = 'button[aria-label="DataLab 数据对话记录"]';
const dataFolder = ".av-group-list > .av-data-folder";

it("puts recent general chats above groups and DataLab and formats dates by local calendar day", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 2, 1));
  render({ generalSessions: [
    { ...general, createdAt: new Date(2026, 0, 1).getTime() },
    ...[2, 1, 0].map((day, i) => ({
      id: "g" + i, threadId: "g" + i, title: "销售简报" + i, createdAt: new Date(2026, 11, day, 0).getTime(),
    })),
  ] });
  expect(Array.from(host.querySelectorAll("h3"), h => h.textContent)).toEqual(["最近对话", "分组"]);
  expect(Array.from(host.querySelectorAll(".av-recent time"), t => t.textContent)).toEqual([
    "1月1日", "今天", "昨天", "2天前",
  ]);
});

it("limits only recent general chats and keeps every folder and the active conversation visible", () => {
  const generalSessions = [general, ...[1, 2, 3, 4, 5].map(n => ({
    id: "chat" + n, threadId: "thread" + n, title: "周报" + n, createdAt: n, lastMessageAt: 1000 - n,
  }))];
  render({ generalSessions });
  act(() => {
    folders.create("销量", ["data:shared"]);
    for (let i = 1; i <= 5; i++) folders.create("空分组" + i);
  });
  expect(host.querySelectorAll(".av-chat-group")).toHaveLength(6);
  expect(titles()).toEqual([general.title, "周报1", "周报2", "周报3", data.title]);
  expect(host.querySelectorAll(".av-recent time[datetime]")).toHaveLength(4);
  click(".av-show-more", "查看更多 (2)");
  expect(titles(".av-recent")).toEqual([general.title, "周报1", "周报2", "周报3", "周报4", "周报5"]);
  click(".av-show-more", "收起");
  expect(titles(".av-recent")).toHaveLength(4);
  render({ generalSessions, activeId: "chat5" });
  expect(titles(".av-recent")).toEqual([general.title, "周报1", "周报2", "周报5"]);
  render({ generalSessions, query: "周报" });
  expect(titles(".av-recent")).toHaveLength(5);
  expect(host.querySelector(".av-show-more")).toBeNull();
});

it("collapses DataLab on the home screen, expands it for matching searches and opens it by default in DataLab", () => {
  const dataSessions = [data, ...[1, 2, 3, 4].map(n => ({
    id: "data" + n, threadId: "thread" + n, title: "周报" + n, createdAt: 200 + n,
  }))];
  const expanded = () => host.querySelector(dataToggle)?.getAttribute("aria-expanded");
  render({ dataSessions });
  expect(expanded()).toBe("false");
  expect(titles()).toEqual([general.title]);
  render({ dataSessions, query: "销量" });
  expect(expanded()).toBe("true");
  expect(titles(dataFolder)).toEqual([data.title]);
  render({ dataSessions });
  expect(expanded()).toBe("false");
  render({ dataSessions, pane: {
    activeId: data.id, renderRow: session => <button title={session.title}>{session.title}</button>,
  } });
  expect(expanded()).toBe("true");
  expect(titles(dataFolder)).toEqual(["周报4", "周报3", "周报2", "周报1", data.title]);
  expect(titles(".av-recent")).toEqual([general.title]);
  expect(host.querySelector(".av-show-more")).toBeNull();
});

it("selects both chat kinds across picker searches, renders each only once and dispatches the right IDs", () => {
  click('button[title="新建分组"]');
  fill("  店铺  ");
  fill("销量", "search");
  click("dialog input[type=checkbox]");
  fill("新品", "search");
  click("dialog input[type=checkbox]");
  expect(host.querySelector(".av-group-selection small")?.textContent).toContain("2");
  submit();
  expect(folders.groups[0]).toMatchObject({ name: "店铺", members: ["data:shared", "general:shared"] });
  click(dataToggle);
  expect(titles(dataFolder)).toEqual([]);
  expect(titles(".av-recent")).toEqual([]);
  expect(titles(".av-chat-group")).toEqual([general.title, data.title]);
  expect(titles()).toEqual([general.title, data.title]);
  click('button[title="销量分析"]');
  expect(openData).toHaveBeenCalledWith("local");
  expect(open).not.toHaveBeenCalled();
  click('button[title="新品上架"]');
  expect(open).toHaveBeenCalledWith("shared");
  expect(onOpen).toHaveBeenCalledOnce();
});

it("rejects duplicate names, renames and deletes just the folder, restoring each chat to its own list", () => {
  act(() => {
    folders.create("Sales");
    folders.create("上架", ["data:shared", "general:shared"]);
  });
  click('button[title="管理分组 · 上架"]');
  click(".av-history-menu button", "重命名");
  fill(" SALES ");
  expect(host.querySelector("dialog [role=alert]")).not.toBeNull();
  expect(host.querySelector<HTMLButtonElement>("dialog button[type=submit]")?.disabled).toBe(true);
  fill("产品");
  submit();
  click('button[title="管理分组 · 产品"]');
  click(".av-history-menu button", "删除分组");
  submit();
  expect(folders.groups.map(g => g.name)).toEqual(["Sales"]);
  click(dataToggle);
  expect(titles(dataFolder)).toEqual([data.title]);
  expect(titles(".av-recent")).toEqual([general.title]);
  expect(titles(".av-chat-group")).toEqual([]);
  expect(change).not.toHaveBeenCalled();
});

it("dismisses the conversation popup on Escape and outside clicks", () => {
  const selector = 'button[title="管理对话"]';
  click(selector);
  expect(document.activeElement?.textContent).toBe("取消置顶");
  act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(document.activeElement).toBe(host.querySelector(selector));
  expect(host.querySelector(".av-history-menu")).toBeNull();
  click(selector);
  act(() => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
  expect(host.querySelector(".av-history-menu")).toBeNull();
});

it("moves chats using both the general menu and the DataLab row renderer, including removal", () => {
  act(() => { folders.create("复盘"); });
  click('button[title="管理对话"]');
  click(".av-history-menu button", "移动到分组");
  click("dialog button", "复盘");
  expect(titles(".av-chat-group")).toEqual([general.title]);
  render({ pane: {
    activeId: data.id,
    renderRow: (session, move) => <button title={session.title} onClick={move}>移动数据对话</button>,
  } });
  click(dataFolder + " button", "移动数据对话");
  click("dialog button", "复盘");
  expect(titles(".av-chat-group")).toEqual([general.title, data.title]);
  click(".av-chat-group button", "移动数据对话");
  click("dialog button", "移出分组");
  expect(titles(".av-chat-group")).toEqual([general.title]);
  expect(titles(dataFolder)).toEqual([data.title]);
  expect(titles(".av-recent")).toEqual([]);
  expect(openData).not.toHaveBeenCalled();
});

it("reveals matching chats for title, group name and toolbar filters without changing saved collapse state", () => {
  act(() => { folders.create("店铺", ["general:shared", "data:shared"]); });
  click('button[title="店铺"]');
  expect(host.querySelector('button[title="店铺"]')?.getAttribute("aria-expanded")).toBe("false");
  render({ query: "分析" });
  expect(titles()).toEqual([data.title]);
  render({ query: "店铺" });
  expect(titles()).toEqual([general.title, data.title]);
  render({ query: "店铺", filter: "data" });
  expect(titles()).toEqual([data.title]);
  render({ filter: "general" });
  expect(titles()).toEqual([general.title]);
  render({ filter: "pinned" });
  expect(titles()).toEqual([general.title]);
  render({ query: "分析", filter: "pinned" });
  expect(host.textContent).toContain("没有匹配的对话");
  render();
  expect(host.querySelector('button[title="店铺"]')?.getAttribute("aria-expanded")).toBe("false");
});

it("moves a chat between groups by dropping it on a collapsed folder", () => {
  act(() => {
    folders.create("订单", ["general:shared"]);
    folders.create("复盘");
  });
  click('button[title="复盘"]');
  const target = host.querySelector('button[title="复盘"]')!;
  const source = host.querySelector(".av-chat-group .av-chat-entry")!;
  const dataTransfer = new DataTransfer();
  // happy-dom doesn't attach the shared DataTransfer from DragEventInit.
  const drag = (type: string) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer });
  act(() => {
    source.dispatchEvent(drag("dragstart"));
    target.dispatchEvent(drag("dragover"));
    target.dispatchEvent(drag("drop"));
  });
  expect(target.getAttribute("aria-expanded")).toBe("true");
  expect(folders.groups[0].members).toEqual(["general:shared"]);
  expect(folders.groups[1].members).toEqual([]);
  expect(titles(".av-chat-group")).toEqual([general.title]);
  expect(open).not.toHaveBeenCalled();
});
