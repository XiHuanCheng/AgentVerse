/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useChatGroups, type ChatKey } from "./chat-groups";
import { ComposerGroup } from "./ComposerGroup";

let locale = "zh-CN";
vi.mock("../i18n/locale-context", () => ({ useLocale: () => ({ locale }) }));
let host: HTMLDivElement;
let root: Root;
let folders: ReturnType<typeof useChatGroups>;
function Harness({ chatKey, draft }: { chatKey: ChatKey; draft: boolean }) {
  folders = useChatGroups("picker-test");
  return <ComposerGroup key={chatKey} chatKey={chatKey} folders={folders} draft={draft}/>;
}
const render = (draft = false, chatKey: ChatKey = "general:a") =>
  act(() => root.render(<Harness draft={draft} chatKey={chatKey}/>));
const trigger = () => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!;
const menu = () => host.querySelector<HTMLElement>("[role=menu]");
const click = (name: string) => act(() => Array.from(host.querySelectorAll("button")).find(b => b.textContent === name)!.click());
const press = (key: string) => act(() => {
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
});

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  locale = "zh-CN";
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("reads existing membership, moves chats and reflects sidebar changes", () => {
  render();
  act(() => {
    folders.create("订单", ["general:a", "data:a"]);
    folders.create("促销");
  });
  expect(trigger().textContent).toBe("订单");
  click("订单");
  expect(menu()?.querySelector("[aria-checked=true]")?.textContent).toBe("订单");
  click("促销");
  expect(folders.groups.map(group => group.members)).toEqual([["general:a"], ["data:a"]]);
  act(() => folders.rename(folders.groups[0].id, "活动"));
  click("活动");
  click("移出分组");
  expect(trigger().textContent).toBe("选择分组");
  expect(folders.groups[0].members).toEqual([]);
});

it("creates a folder in the composer and only assigns the draft on first send", () => {
  render(true);
  click("选择分组");
  click("新建分组");
  const input = host.querySelector<HTMLInputElement>("dialog input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "运营");
    input.dispatchEvent(new Event("input", { bubbles:true }));
  });
  click("创建");
  expect(trigger().textContent).toBe("运营");
  expect(folders.groups[0].members).toEqual([]);
  render(false);
  expect(folders.groups[0].members).toEqual(["general:a"]);
});

it("doesn't save abandoned draft choices or apply them to the next task", () => {
  render(true);
  act(() => { folders.create("复盘"); });
  click("选择分组");
  click("复盘");
  render(true, "general:b");
  expect(trigger().textContent).toBe("选择分组");
  render(false, "general:b");
  expect(folders.groups[0].members).toEqual([]);
});

it("positions above a low trigger and supports keyboard and outside dismissal", () => {
  locale = "en";
  render();
  act(() => { folders.create("Sales"); });
  vi.stubGlobal("innerHeight", 190);
  vi.spyOn(trigger(), "getBoundingClientRect").mockReturnValue(new DOMRect(40, 150, 80, 25));
  trigger().focus();
  press("ArrowUp");
  expect(document.activeElement?.textContent).toBe("New group");
  Object.defineProperties(menu()!, { scrollHeight: { value: 210 }, offsetHeight: { value: 136 } });
  act(() => { window.dispatchEvent(new Event("resize")); });
  expect(menu()?.style.top).toBe("8px");
  expect(menu()?.style.maxHeight).toBe("136px");
  press("ArrowDown");
  expect(document.activeElement?.textContent).toBe("Sales");
  press("Escape");
  expect(document.activeElement).toBe(trigger());
  expect(menu()).toBeNull();
  click("Choose group");
  act(() => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
  expect(menu()).toBeNull();
});
