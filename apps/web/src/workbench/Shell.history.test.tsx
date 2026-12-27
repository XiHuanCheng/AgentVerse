/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AgentVerseShell } from "./Shell";
import { createTranslator } from "../i18n/translate";
import { History, ModuleLinks } from "./Sidebar";
import type { WorkspaceShortcut } from "./contract";
import { createChatSession, getDataChatHistory } from "./workspace-state";

const { open, start } = vi.hoisted(() => ({ open: vi.fn(), start: vi.fn() }));
vi.mock("../features/chat", () => ({
  GeneralPane: () => null,
  useGeneralChat: () => ({
    id: "draft",
    sessions: [{ id:"regular", title:"新品上架", createdAt: 100 }, { id:"other", title:"周报", createdAt: 200 }],
    pins:["regular"], open, start, running:()=>false,
  }),
}));
vi.mock("./identity", () => ({DataTaskUserBar:()=>null, useDataTaskIdentity:()=>({scopeKey:"test"})}));
let locale: "zh-CN" | "en" = "zh-CN";
vi.mock("../i18n/locale-context", () => ({useLocale:()=>({locale, t: createTranslator(locale)})}));

let host: HTMLDivElement;
let root: Root;
const openShortcut = vi.fn(), select = vi.fn(), revealData = vi.fn();
const data = createChatSession("渠道成交额前三");
const report = { ...createChatSession("跨平台 · 生成经营报告", "platform-ops-demo"), pinned: true };
const sidebar = ':is(.av-datalab,.av-side):not([hidden])';

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  vi.stubGlobal("React",React);
  window.history.replaceState(null, "", "/#home");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.history.replaceState(null, "", "/");
  locale = "zh-CN";
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function renderShell(unavailableShortcuts: WorkspaceShortcut[] = [], activeShortcut?: WorkspaceShortcut) {
  act(() => root.render(
    <AgentVerseShell dataSessions={getDataChatHistory([report, data])} onDataSession={select} sidebarWidth={260}
      openShortcut={openShortcut} unavailableShortcuts={unavailableShortcuts}
      models={[]} modelId={null} onModel={vi.fn()} configure={vi.fn()} loading={false}
      toggleData={vi.fn()} dataSearch={revealData} leaveData={vi.fn()}>
      <ModuleLinks activeShortcut={activeShortcut}><span>工具</span></ModuleLinks>
      <History dataPane={{ activeId: data.id, renderRow: s => <button title={s.title}>{s.title}</button> }}/>
    </AgentVerseShell>
  ));
}
function click(selector: string, label?: string) {
  const button = Array.from(host.querySelectorAll<HTMLButtonElement>(selector))
    .find(item => !label || item.textContent === label);
  expect(button, label ?? selector).toBeDefined();
  act(() => button!.click());
}

it("lists general actions before the business modules in both sidebars without a discovery dropdown", () => {
  renderShell();
  const targets = ["files", "kb", "skill", "mcp"];
  for (const side of [".av-side", ".av-datalab"]) {
    const [general, business] = host.querySelectorAll(side + " nav");
    expect(general.getAttribute("aria-label")).toBe("通用");
    expect(business.getAttribute("aria-label")).toBe("业务模块");
    expect(general.querySelector("h3")?.textContent).toBe("通用");
    expect(business.querySelector("h3")?.textContent).toBe("业务模块");
    expect(Array.from(general.querySelectorAll("button"), b => b.textContent)).toEqual([
      "新对话", "资料库", "知识库", "技能", "MCP 连接器",
    ]);
    expect(Array.from(general.querySelectorAll("[data-shortcut]"), b => b.getAttribute("data-shortcut"))).toEqual(targets);
    expect(Array.from(business.querySelectorAll("[data-module]"), b => b.getAttribute("data-module"))).toEqual([
      "guide", "marketing", "bizpilot", "datalab",
    ]);
    expect(general.querySelector("[aria-haspopup]")).toBeNull();
    expect(host.querySelector(side + ' [aria-label="发现应用"]')).toBeNull();
  }
  expect(host.textContent).not.toContain("发现应用");
  for (const target of targets) {
    click(sidebar + ` button[data-shortcut="${target}"]`);
    expect(location.hash).toBe("#datalab");
    expect(host.querySelector('.av-datalab button[data-module="datalab"]')?.getAttribute("aria-expanded")).toBe("false");
  }
  expect(openShortcut.mock.calls.flat()).toEqual(targets);
  click(sidebar + ' nav[aria-label="通用"] button', "新对话");
  expect(start).toHaveBeenCalledOnce();
  expect(location.hash).toBe("#home");
});

it("keeps unavailable shortcuts disabled and lets available actions open directly", () => {
  locale = "en";
  const unavailable: WorkspaceShortcut[] = ["mcp", "files"];
  renderShell(unavailable);
  const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>(sidebar + " button[data-shortcut]"));
  expect(buttons.filter(b => b.disabled).map(b => b.dataset.shortcut)).toEqual(["files", "mcp"]);
  for (const button of buttons.filter(b => b.disabled)) act(() => button.click());
  expect(openShortcut).not.toHaveBeenCalled();
  expect(location.hash).toBe("#home");
  click(sidebar + ' button[data-shortcut="skill"]', "Skills");
  expect(openShortcut).toHaveBeenCalledWith("skill");
  expect(location.hash).toBe("#datalab");
  renderShell(unavailable, "skill");
  expect(host.querySelector(sidebar + ' nav[aria-label="General"] [aria-current="page"]')?.textContent).toBe("Skills");
  expect(host.querySelector(sidebar + ' nav[aria-label="Business modules"] [aria-current]')).toBeNull();
  expect(host.querySelector<HTMLButtonElement>(sidebar + ' button[data-shortcut="mcp"]')?.disabled).toBe(true);
});

it("filters and searches the sidebar history and opens each chat in its workspace", () => {
  window.history.replaceState(null,"","/#datalab");
  renderShell();
  const rows = () => Array.from(host.querySelectorAll(".av-history .av-chat-entry"),
    item => item.querySelector<HTMLButtonElement>("button[title]")!.title);
  function filter(label: string) {
    click(sidebar + ' button[title="筛选会话"]');
    click('button[role="menuitemradio"]', label);
  }
  expect(rows()).toEqual(["新品上架", "周报", data.title]);
  filter("仅看置顶");
  expect(rows()).toEqual(["新品上架"]);
  filter("DataLab 数据对话");
  expect(rows()).toEqual([data.title]);
  filter("普通对话");
  expect(rows()).toEqual(["新品上架","周报"]);
  revealData.mockClear();
  click('.av-datalab button[title^="搜索会话"]');
  expect(revealData).toHaveBeenCalledOnce();
  const field = host.querySelector<HTMLInputElement>('.av-datalab input[aria-label="搜索会话"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "周报");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(rows()).toEqual(["周报"]);
  click('.av-in-data button[title="周报"]');
  expect(open).toHaveBeenCalledWith("other");
  expect(location.hash).toBe("#home");
  const search = host.querySelector<HTMLInputElement>('.av-side input[aria-label="搜索会话"]')!;
  expect(search.value).toBe("周报");
  act(() => { search.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(rows()).toEqual(["新品上架", "周报"]);
  filter("全部对话");
  expect(rows()).toEqual(["新品上架", "周报"]);
  click('.av-side .av-folder-toggle');
  expect(rows()).toEqual(["新品上架", "周报", data.title]);
  click(".av-side .av-data-session");
  expect(select).toHaveBeenCalledWith(data.id);
  expect(location.hash).toBe("#datalab");
  const dataMenu = '.av-datalab button[data-module="datalab"]';
  expect(host.querySelector(dataMenu)?.getAttribute("aria-expanded")).toBe("false");
  click(dataMenu);
  expect(host.querySelector(dataMenu)?.getAttribute("aria-expanded")).toBe("true");
  expect(open).toHaveBeenCalledTimes(1);
});
