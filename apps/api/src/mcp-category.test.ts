import { mkdtempSync, rmSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it, vi } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext } from "./config-api.js";

it("persists MCP classification and restricts graph requests to compatible servers", async () => {
  const root = mkdtempSync(join(tmpdir(), "datalab-mcp-category-"));
  const metadataStore = await createMetadataStore({ database_path: join(root, "test.sqlite") });
  const fetch = vi.fn(async () => Response.json({ nodes: [], edges: [] }));
  vi.stubGlobal("fetch", fetch);
  try {
    const identity = await createVerifiedTestIdentity(metadataStore);
    const request = (method: string, path: string, body?: object) => {
      const url = "/api/v1/" + path;
      const incoming = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
        method, url, headers: { "content-type": "application/json" },
      }) as IncomingMessage;
      return handleConfigApiRequest(incoming, url, { ...identity, metadataStore } as unknown as ConfigApiContext);
    };
    const apiUrl = "https://graph.example.test";
    for (const server of [
      { id: "legacy", name: "DataGraph", apiUrl },
      { id: "orders", name: "Orders", mcpCategory: "data", apiUrl },
      { id: "search", name: "Search", mcpCategory: "data" },
      { id: "datalink", name: "DataLink", mcpCategory: "general", apiUrl, toolManifest: [{ name: "datalink_show" }] },
    ]) {
      expect(await request("POST", "mcp-servers", server)).toMatchObject({ status: 201 });
    }
    const result = await request("GET", "datalink/servers");
    const servers = (result!.body as { data: { servers: { id: string }[] } }).data.servers;
    expect(servers.map(server => server.id).sort()).toEqual(["legacy", "orders"]);
    expect(await request("GET", "datalink/orders/graph")).toMatchObject({ status: 200 });
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockClear();
    expect(await request("GET", "datalink/datalink/graph")).toMatchObject({ status: 404 });
    expect(await request("PATCH", "mcp-servers/orders", { mcpCategory: "general" })).toMatchObject({ status: 200 });
    expect(await request("GET", "mcp-servers/orders")).toMatchObject({
      body: { data: { id: "orders", mcpCategory: "general" } },
    });
    expect(await request("GET", "datalink/orders/graph")).toMatchObject({ status: 404 });
    expect(fetch).not.toHaveBeenCalled();
    expect(await request("GET", "datalink/legacy/graph")).toMatchObject({ status: 200 });
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    await metadataStore.close();
    rmSync(root, { recursive: true, force: true });
  }
});
