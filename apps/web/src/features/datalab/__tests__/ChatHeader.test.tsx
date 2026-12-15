/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { LocaleProvider } from "../../../i18n/locale-context";
import { createWorkspaceConfigItem, defaultWorkspaceConfig } from "../../../workbench/workspace-state";
import { SessionSchemaMenu } from "../components/chat/SessionResourceSummary";
import { ChatHeader, ContentsIcon, Popover } from "../../../workbench/chat/ChatHeader";

it("keeps sources behind the title and makes the same three actions accessible on either kind of chat", () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const toggle = vi.fn();
  const preview = vi.fn();
  const store = defaultWorkspaceConfig();
  store.db = ["Growth", "Orders", "Sales"].map(name => createWorkspaceConfigItem("db", name, ""));
  const trigger = () => host.querySelector<HTMLButtonElement>(".av-heading > .av-anchor > button")!;
  const actions = () => Array.from(host.querySelectorAll<HTMLButtonElement>(".av-actions .av-icon"));
  try {
    for (const data of [false, true]) {
      act(() => root.render(
        <LocaleProvider>
          <ChatHeader key={String(data)} title="December" share={{ name: "December", transcript: "Report" }}
            menu={close => data ? (
              <SessionSchemaMenu workspaceConfig={store} session={null}
                onPreviewDatasource={id => { preview(id); close(); }}/>
            ) : <button onClick={close}>New</button>}
            outputs={<Popover label="Outputs" icon={<ContentsIcon/>}>{() => "Report"}</Popover>}
            sideLabel={data ? "Files" : "Outline"} sideOpen={false} onToggleSide={toggle}/>
        </LocaleProvider>,
      ));
      expect(host.textContent).toBe("December");
      expect(actions()).toHaveLength(3);
      act(() => actions()[0]!.click());
      expect(actions()[0]!.getAttribute("aria-expanded")).toBe("true");
      act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
      expect(document.activeElement).toBe(actions()[0]);
      act(() => actions()[1]!.click());
      expect(host.textContent).toContain("Report");
      act(() => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
      act(() => actions()[2]!.click());
      expect(host.textContent).toBe("December");
    }
    expect(toggle).toHaveBeenCalledTimes(2);
    act(() => trigger().click());
    expect(host.textContent).toContain("Sales");
    act(() => host.querySelector<HTMLButtonElement>('button[title="Orders"]')!.click());
    expect(preview).toHaveBeenCalledWith(store.db[1]!.id);
    expect(host.textContent).toBe("December");
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
