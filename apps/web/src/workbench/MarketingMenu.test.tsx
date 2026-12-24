/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTranslator } from "../i18n/translate";
import { AgentVerseShell } from "./Shell";
import { ModuleLinks } from "./Sidebar";

let locale: "zh-CN" | "en" = "zh-CN";
vi.mock("../i18n/locale-context", () => ({ useLocale: () => ({ locale, t: createTranslator(locale) }) }));
vi.mock("../features/chat", () => ({
  GeneralPane: () => null,
  useGeneralChat: () => ({ id: "draft", sessions: [], pins: [] }),
}));
vi.mock("./identity", () => ({ DataTaskUserBar: () => null, useDataTaskIdentity: () => ({ scopeKey: "store-a" }) }));
vi.mock("./WindowBar", () => ({ WindowBar: () => null }));
vi.mock("next/dynamic", () => ({
  default: () => (props: { module: string; locale: string; scopeKey: string }) =>
    <output>{[props.module, props.locale, props.scopeKey].join("|")}</output>,
}));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.history.replaceState(null, "", "/");
  locale = "zh-CN";
  vi.unstubAllGlobals();
});

function render(path: string) {
  window.history.replaceState(null, "", path);
  act(() => root.render(
    <AgentVerseShell sidebarWidth={260} dataSessions={[]} onDataSession={vi.fn()}
      models={[]} modelId={null} onModel={vi.fn()} configure={vi.fn()} loading={false}
      toggleData={vi.fn()} dataSearch={vi.fn()} leaveData={vi.fn()}>
      <ModuleLinks><span>DataLab tools</span></ModuleLinks>
    </AgentVerseShell>
  ));
}
const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!;
const parent = (side = ".av-side") => button(side + ' [data-module="marketing"]');
const children = (side = ".av-side") => [...host.querySelectorAll<HTMLButtonElement>(side + " [data-submodule]")];
const click = (item: HTMLButtonElement) => act(() => item.click());
function key(target: HTMLButtonElement, key: string) {
  act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
}

it("keeps both sidebars at five modules and uses the parent only for disclosure", () => {
  render("/#home");
  for (const side of [".av-side", ".av-datalab"]) {
    expect(host.querySelectorAll(side + " [data-module]")).toHaveLength(5);
    const branch = document.getElementById(parent(side).getAttribute("aria-controls")!)!;
    expect(branch.hidden).toBe(true);
    click(parent(side));
    expect(branch.hidden).toBe(false);
    expect(children(side).map(item => item.textContent)).toEqual(["内容营销工作台", "海外达人营销"]);
    click(parent(side));
    expect(branch.hidden).toBe(true);
    expect(location.hash).toBe("#home");
  }
  click(parent());
  click(children()[0]);
  expect(location.hash).toBe("#marketing");
  expect(host.querySelector(".av-heading")?.textContent).toBe("内容营销工作台");
  click(children()[1]);
  expect(location.hash).toBe("#marketing-creators");
  expect(children()[0].hasAttribute("aria-current")).toBe(false);
  expect(children()[1].getAttribute("aria-current")).toBe("page");
  expect(host.querySelector("output")?.textContent).toBe("marketing-creators|zh-CN|store-a");
  click(parent());
  expect(location.hash).toBe("#marketing-creators");
});

it("restores the matching child on direct entry and hash navigation in English", () => {
  locale = "en";
  render("/data-tasks#marketing-creators");
  expect(parent().getAttribute("aria-expanded")).toBe("true");
  expect(children().map(item => item.textContent)).toEqual(["Marketing workspace", "Global creator marketing"]);
  expect(host.querySelector(".av-heading")?.textContent).toBe("Global creator marketing");
  expect(host.querySelector("output")?.textContent).toBe("marketing-creators|en|store-a");
  click(parent());
  act(() => {
    window.history.replaceState(null, "", "/data-tasks#marketing");
    window.dispatchEvent(new Event("hashchange"));
  });
  expect(parent().getAttribute("aria-expanded")).toBe("true");
  expect(children()[0].getAttribute("aria-current")).toBe("page");
  expect(host.querySelector("output")?.textContent).toBe("marketing|en|store-a");
});

it("supports arrow navigation and Escape without closing DataLab tools or changing the page", () => {
  render("/#datalab");
  const trigger = parent(".av-datalab");
  const [first, second] = children(".av-datalab");
  trigger.focus();
  key(trigger, "ArrowRight");
  key(trigger, "ArrowDown");
  expect(document.activeElement).toBe(first);
  key(first, "ArrowDown");
  expect(document.activeElement).toBe(second);
  key(second, "ArrowUp");
  expect(document.activeElement).toBe(first);
  key(first, "Escape");
  expect(document.activeElement).toBe(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(location.hash).toBe("#datalab");
  expect(button('.av-datalab [data-module="datalab"]').getAttribute("aria-expanded")).toBe("true");
  click(trigger);
  click(second);
  expect(location.hash).toBe("#marketing-creators");
  expect(parent().getAttribute("aria-expanded")).toBe("true");
  expect(children()[1].getAttribute("aria-current")).toBe("page");
});
