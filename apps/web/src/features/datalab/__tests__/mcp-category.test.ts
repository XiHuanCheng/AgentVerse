import { describe, expect, it } from "vitest";
import { translateConfigFieldOptions } from "../../../i18n/config-labels";
import { createTranslator } from "../../../i18n/translate";
import { itemToCreateBody, itemToPatchBody, mcpServerDtoToItem } from "../../../lib/config-api/adapter";
import {
  buildRunConfig,
  createChatSession,
  defaultSettingsForKind,
  defaultWorkspaceConfig,
  emptyPerRunSelection,
  emptySessionDisabledMap,
  mcpCategory,
  normalizeMcpSettings,
  renderableConfigFields,
} from "../../../workbench/workspace-state";

describe("MCP categories", () => {
  it("recognizes legacy data connections by name, id, endpoint or discovered tool", () => {
    const plain = { id: "service", name: "Search" };
    for (const extra of [
      { id: "datagraph" },
      { name: "Data Link" },
      { name: "Data MCP" },
      { toolManifest: [{ name: "datalink_explore" }] },
      { toolManifest: [{ name: "datagraph_show" }] },
      { toolManifest: [{ name: "add_table" }] },
      { apiUrl: "https://graph.example.test" },
    ]) {
      const item = mcpServerDtoToItem({ ...plain, ...extra });
      expect(mcpCategory(item)).toBe("data");
      expect(normalizeMcpSettings(item.settings).mcpCategory).toBe("data");
    }
    expect(mcpCategory(mcpServerDtoToItem({ ...plain, toolManifest: [{ name: "add_tablet" }] }))).toBe("general");
  });

  it("round-trips the category independently of transport and explicit overrides win over the manifest", () => {
    const graph = mcpServerDtoToItem({
      id: "sales", name: "Orders", mcpCategory: "data", apiUrl: "https://graph.example.test",
      serverUrl: "https://orders.example.test/mcp", revision: 4,
    });
    expect(itemToCreateBody("mcp", graph)).toMatchObject({
      mcpCategory: "data", apiUrl: "https://graph.example.test", serverUrl: "https://orders.example.test/mcp",
    });
    expect(itemToPatchBody("mcp", { ...graph, settings: { ...graph.settings, apiUrl: "" } })).toMatchObject({ apiUrl: "" });
    const general = mcpServerDtoToItem({
      id: "datalink", name: "DataGraph", mcpCategory: "general", toolManifest: [{ name: "datalink_show" }],
      apiUrl: "https://graph.example.test", transport: "stdio", command: "example-command", revision: 5,
    });
    expect(mcpCategory(general)).toBe("general");
    expect(itemToPatchBody("mcp", general)).toMatchObject({
      mcpCategory: "general", transport: "stdio", command: "example-command", revision: 5,
    });
    expect(itemToCreateBody("mcp", general)).not.toHaveProperty("apiUrl");
  });

  it("offers two localized choices and shows the graph endpoint only for remote data MCPs", () => {
    const defaults = defaultSettingsForKind("mcp");
    const fields = renderableConfigFields("mcp", defaults);
    const field = fields.find(f => f.key === "mcpCategory")!;
    expect(translateConfigFieldOptions("mcp", field, field.options!, createTranslator("zh-CN")).map(o => o.label))
      .toEqual(["数据 MCP", "普通 MCP"]);
    expect(fields.some(f => f.key === "apiUrl")).toBe(false);
    const data = { ...defaults, mcpCategory: "data" };
    expect(renderableConfigFields("mcp", data).some(f => f.key === "apiUrl")).toBe(true);
    expect(renderableConfigFields("mcp", { ...data, transport: "stdio" }).some(f => f.key === "apiUrl")).toBe(false);
  });

  it("keeps both types in the same run configuration and honors individual chat toggles", () => {
    const store = defaultWorkspaceConfig();
    store.mcp = [
      mcpServerDtoToItem({ id: "orders", name: "Orders", mcpCategory: "data", healthStatus: "connected" }),
      mcpServerDtoToItem({ id: "notes", name: "Notes", mcpCategory: "general", healthStatus: "connected" }),
    ];
    const session = createChatSession();
    const options = { activeLlmId: "selected", session, perRunSelection: { ...emptyPerRunSelection(), mcp: ["orders", "notes"] } };
    expect(buildRunConfig(store, options).enabledMcpServerIds).toEqual(["orders", "notes"]);
    session.config = { disabled: { ...emptySessionDisabledMap(), mcp: ["orders"] } };
    expect(buildRunConfig(store, options)).toMatchObject({
      enabledMcpServerIds: ["notes"], mentioned: { mcp: ["notes"] }, activeLlmProfileId: "selected",
    });
  });
});
