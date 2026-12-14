/** @vitest-environment happy-dom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { artifactFilename, presentArtifacts } from "../artifact-presentation";
import { ChatArtifactsPopover } from "../components/chat/ChatArtifactsPopover";
import { createInitialLiveRun, reduceLiveRunEvent } from "../live-run-state";

vi.mock("../../../lib/config-api", () => ({ configApi: {} }));
vi.mock("../../../i18n/locale-context", () => ({ useT: () => (key: string) => key }));

const audit = "6d1b78f1-14d5-4004-af92-d32e2feefea7";
const name = "SQL result " + audit;
const title = "退款金额前三商品";
const result = reduceLiveRunEvent(createInitialLiveRun(), {
  type: "CUSTOM",
  name: "artifact",
  value: {
    id: "result", type: "table", name, file_id: "f1", tool_call_id: "query-3",
    preview_json: { columns: ["refund"], rows: [[42]], path: "reports/" + name + ".csv" },
  },
}).artifacts[0]!;

it("gives generated results the task name while preserving audit data, preview and custom names", () => {
  const named = { ...result, id: "custom", title: "SQL result summary.csv" };
  const restored = { ...result, id: "older", title: name + ".csv" };
  const items = presentArtifacts([result, named, restored], title, "查询结果");
  expect(items.map(item => item.title)).toEqual([title + " · 1", named.title, title + " · 2"]);
  expect(items[1]).toBe(named);
  expect(result.title).toBe(name);
  expect(items[0]?.detail).toBe(result.detail);
  expect(presentArtifacts([restored], undefined, "Query results")[0]?.title).toBe("Query results");
  expect(presentArtifacts([result], name, "查询结果")[0]?.title).toBe("查询结果");
});

it("keeps the export format and does not change user filenames", () => {
  expect(artifactFilename(name + ".xlsx", "店铺/退款")).toBe("店铺-退款.xlsx");
  expect(artifactFilename(name + ".csv", "refunds.csv")).toBe("refunds.csv");
  expect(artifactFilename("custom.csv", title)).toBe("custom.csv");
});

it("opens a restored output by its business title without exposing the audit name on hover", () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const open = vi.fn();
  try {
    act(() => root.render(<ChatArtifactsPopover threadId="history" lookupManualReport={false}
      artifacts={presentArtifacts([result], title, "查询结果")} onViewArtifact={open}
      onViewMockReport={vi.fn()} onViewShopReviewReport={vi.fn()} />));
    act(() => host.querySelector("button")!.click());
    expect(host.textContent).toContain(title);
    expect(host.innerHTML).not.toContain(audit);
    act(() => host.querySelector<HTMLButtonElement>("li button")!.click());
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: "result", fileId: "f1", title }));
    expect(host.querySelector("section")).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
