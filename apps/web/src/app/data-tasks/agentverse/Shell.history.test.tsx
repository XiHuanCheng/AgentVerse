/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AgentVerseShell, DataSidebarGeneralHistory } from "./Shell";
import { createChatSession } from "../data-task-state";

const open = vi.hoisted(() => vi.fn());
vi.mock("./use-general-chat", () => ({
  useGeneralChat: () => ({
    sessions: [{ id:"regular", title:"新品上架" }, { id:"other", title:"周报" }],
    pins:["regular"], open, running:()=>false,
  }),
}));
vi.mock("./WindowBar", () => ({WindowBar:()=>null}));
vi.mock("./GeneralPane", () => ({GeneralPane:()=>null}));
vi.mock("../data-task-identity", () => ({DataTaskUserBar:()=>null, useDataTaskIdentity:()=>({scopeKey:"test"})}));
vi.mock("../../../i18n/locale-context", () => ({useLocale:()=>({locale:"zh-CN"})}));

it("shows general chats below data history in DataLab and routes each kind to its own workspace", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  vi.stubGlobal("React",React);
  window.history.replaceState(null,"","/#datalab");
  const host = document.createElement("div");
  const root = createRoot(host);
  const data = createChatSession("跨境运营复验","platform-ops-demo");
  const select = vi.fn();
  const render = (query = "", pinsOnly = false) => act(() => root.render(
    <AgentVerseShell dataSessions={[data]} onDataSession={select} sidebarWidth={260}
      models={[]} modelId={null} onModel={vi.fn()} configure={vi.fn()} loading={false}
      toggleData={vi.fn()} dataSearch={vi.fn()} leaveData={vi.fn()}>
      <DataSidebarGeneralHistory query={query} pinsOnly={pinsOnly}/>
    </AgentVerseShell>
  ));
  try {
    render();
    const rows = () => Array.from(host.querySelectorAll<HTMLButtonElement>(".av-in-data .av-history-row button:first-child"));
    expect(rows().map(b=>b.title)).toEqual(["新品上架","周报"]);
    render("",true);
    expect(rows().map(b=>b.title)).toEqual(["新品上架"]);
    render("周报");
    expect(rows().map(b=>b.title)).toEqual(["周报"]);
    act(()=>rows()[0]!.click());
    expect(open).toHaveBeenCalledWith("other");
    expect(location.hash).toBe("#home");
    act(()=>host.querySelector<HTMLButtonElement>(".av-side .av-folder-toggle")!.click());
    act(()=>host.querySelector<HTMLButtonElement>(".av-side .av-data-session")!.click());
    expect(select).toHaveBeenCalledWith(data.id);
    expect(location.hash).toBe("#datalab");
    expect(open).toHaveBeenCalledTimes(1);
  } finally {
    act(()=>root.unmount());
    window.history.replaceState(null,"","/");
    vi.unstubAllGlobals();
  }
});
