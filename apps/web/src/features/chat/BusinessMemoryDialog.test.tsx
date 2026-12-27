/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configApi } from "../../lib/config-api/client";
import type { LongTermMemoryDto } from "../../lib/config-api/types";
import { BusinessMemoryDialog, memoryKindLabel, useHomeBusinessResources } from "./BusinessMemoryDialog";

vi.mock("./BusinessMemoryDialog.module.css", () => ({ default: {} }));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const sampleMemories: LongTermMemoryDto[] = [
  {
    id: "m-1",
    scope: "user",
    kind: "shop_profile",
    contentText: "主营亚马逊日本站家居地毯，FBA 发货",
    confidence: 1,
    source: "manual",
    createdAt: "2026-12-23T01:00:00Z",
    updatedAt: "2026-12-23T01:00:00Z",
  },
  {
    id: "m-2",
    scope: "user",
    kind: "business_rule",
    contentText: "五点描述严禁虚构环保认证",
    confidence: 0.9,
    source: "mastra-long-term-memory",
    createdAt: "2026-12-23T02:00:00Z",
    updatedAt: "2026-12-23T02:00:00Z",
  },
];

describe("BusinessMemoryDialog & useHomeBusinessResources", () => {
  it("maps memory kinds to localized labels", () => {
    expect(memoryKindLabel("shop_profile", false)).toBe("店铺画像");
    expect(memoryKindLabel("business_rule", false)).toBe("合规红线");
    expect(memoryKindLabel("product_fact", true)).toBe("Product & data");
  });

  it("renders memories, filters by category, adds manual rule and deletes items", async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined);
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    await act(async () => {
      root.render(createElement(BusinessMemoryDialog, {
        en: false,
        memories: sampleMemories,
        onAdd,
        onDelete,
        onClose,
      }));
    });

    const cards = () => document.body.querySelectorAll("[data-memory-card]");
    expect(cards()).toHaveLength(2);
    expect(document.body.textContent).toContain("主营亚马逊日本站家居地毯");
    expect(document.body.textContent).toContain("手动铁律");

    // Filter to rules only
    const ruleFilter = Array.from(document.body.querySelectorAll("button"))
      .find(btn => btn.textContent === "合规红线" && btn.closest("[aria-label='筛选记忆']"));
    await act(async () => { ruleFilter?.click(); });
    expect(cards()).toHaveLength(1);
    expect(document.body.textContent).toContain("五点描述严禁虚构环保认证");

    // Add a new rule
    const input = document.body.querySelector("input[aria-label='业务记忆内容']") as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "物流延误绝不承诺未确认的到货日期");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const addBtn = Array.from(document.body.querySelectorAll("button")).find(btn => btn.textContent === "添加铁律");
    await act(async () => { addBtn?.click(); });
    expect(onAdd).toHaveBeenCalledWith("shop_profile", "物流延误绝不承诺未确认的到货日期");

    // Delete item
    const delBtn = document.body.querySelector("button[aria-label='删除这条记忆']") as HTMLButtonElement;
    await act(async () => { delBtn.click(); });
    expect(onDelete).toHaveBeenCalledWith("m-2");
  });

  it("loads enabled knowledge bases and memories when visible and persists KB toggle per user", async () => {
    vi.spyOn(configApi, "getWorkspaceConfig").mockResolvedValue({
      datasources: [],
      modelProfiles: [],
      knowledgeBases: [
        { id: "kb-active", name: "售后规范", defaultEnabled: true },
        { id: "kb-off", name: "归档库", defaultEnabled: false },
      ],
      mcpServers: [],
      skills: [],
    });
    vi.spyOn(configApi, "listMemories").mockResolvedValue({ memories: sampleMemories });

    let state!: ReturnType<typeof useHomeBusinessResources>;
    function Probe({ scope, visible }: { scope: string; visible: boolean }) {
      state = useHomeBusinessResources(scope, visible);
      return null;
    }

    await act(async () => { root.render(createElement(Probe, { scope: "alice", visible: true })); });
    expect(state.knowledgeBases.map(k => k.id)).toEqual(["kb-active"]);
    expect(state.activeKnowledgeIds).toEqual(["kb-active"]);
    expect(state.memories).toHaveLength(2);

    act(() => state.toggleKb());
    expect(state.kbEnabled).toBe(false);
    expect(state.activeKnowledgeIds).toEqual([]);
    expect(localStorage.getItem("agentverse:home-kb:alice")).toBe("0");
  });
});
