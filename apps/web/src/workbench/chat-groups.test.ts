/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useChatGroups } from "./chat-groups";

let root: Root;
let store: ReturnType<typeof useChatGroups>;
const key = "agentverse:chat-groups:v1:alice";

function Harness({ user }: { user: string }) {
  store = useChatGroups(user);
  return null;
}
function render(user = "alice") {
  act(() => root.render(createElement(Harness, { user })));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("moves chats only once, keeps different kinds separate and expands the destination", () => {
  render();
  act(() => store.create("Orders", ["general:1", "data:1", "data:1"]));
  const orders = store.groups[0].id;
  act(() => {
    store.toggle(orders);
    store.create("Refunds", ["data:1", "general:2"]);
  });
  const refunds = store.groups[0].id;
  expect(store.groups[1]).toMatchObject({ collapsed: true, members: ["general:1"] });
  act(() => store.move(["general:2", "general:2"], orders));
  expect(store.groups[1]).toMatchObject({ collapsed: false, members: ["general:2", "general:1"] });
  expect(store.groups[0].members).toEqual(["data:1"]);
  act(() => store.move(["data:1"], "missing"));
  expect(store.groups[0].members).toEqual(["data:1"]);
  act(() => {
    store.move(["general:1"], null);
    store.remove(refunds);
  });
  expect(store.groups).toEqual([{ id: orders, name: "Orders", collapsed: false, members: ["general:2"] }]);
});

it("persists changes per account and ignores duplicate or blank names", () => {
  render();
  act(() => {
    store.create("  Sales  ");
    store.create(" sales ");
    store.create("  ");
    store.create("x".repeat(41));
  });
  const id = store.groups[0].id;
  act(() => store.rename(id, "SALES"));
  expect(store.groups.map(group => group.name)).toEqual(["x".repeat(40), "Sales"]);
  act(() => {
    store.rename(id, " 收入 ");
    store.toggle(id);
  });
  const alice = store;
  render("bob");
  expect(store.groups).toEqual([]);
  act(() => {
    store.create("Bob");
    alice.create("Late change");
  });
  expect(store.groups.map(group => group.name)).toEqual(["Bob"]);
  render();
  expect(store.groups).toEqual(alice.groups);
  expect(store.groups[0]).toMatchObject({ name: "收入", collapsed: true });
});

it("recovers valid folders and unknown chat IDs without rewriting storage on load", () => {
  const saved = JSON.stringify([
    null, {}, { id: "bad", name: "Broken", members: {} },
    { id: "a", name: " A ", members: ["data:1", "data:1", null, "general:", "unknown:1"] },
    { id: "a", name: "Repeated id", members: [] },
    { id: "b", name: "a", members: [] },
    { id: "b", name: "B", members: ["data:1", "general:2"], collapsed: "false" },
  ]);
  localStorage.setItem(key, saved);
  render();
  expect(store.groups).toEqual([
    { id: "a", name: "A", members: ["data:1"], collapsed: false },
    { id: "b", name: "B", members: ["general:2"], collapsed: false },
  ]);
  expect(localStorage.getItem(key)).toBe(saved);
});

it("keeps edits in memory when storage fails and clears the warning on recovery", () => {
  localStorage.setItem(key, "{");
  render();
  expect(store.groups).toEqual([]);
  vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => { throw new Error("quota"); });
  act(() => store.create("Sales"));
  expect(store.saveFailed).toBe(true);
  act(() => store.create("Returns"));
  expect(store.saveFailed).toBe(false);
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(store.groups);
  expect(store.groups).toHaveLength(2);
});
