import { mkdtempSync, rmSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext } from "./config-api.js";
import { getMockOperations } from "./xhs-mock-operations.js";

it("restores the mock conversation, gates plan updates, and keeps each run scoped", async () => {
  const root = mkdtempSync(join(tmpdir(), "datalab-mock-operations-"));
  const database_path = join(root, "metadata.sqlite");
  let metadataStore = createMetadataStore({ database_path });
  const identity = createVerifiedTestIdentity(metadataStore);
  const otherIdentity = createVerifiedTestIdentity(metadataStore);
  const scope = { ...identity, sessionId: "thread-mock-test" };
  const path = `/api/v1/sessions/${scope.sessionId}/mock-operations`;

  const request = (method: string, body?: Record<string, unknown>, actor = identity) => {
    const stream = Readable.from(body ? [JSON.stringify(body)] : []);
    const message = Object.assign(stream, { method, url: path }) as IncomingMessage;
    // This route only reads the authenticated scope and metadata store.
    return handleConfigApiRequest(message, path, { ...actor, metadataStore } as unknown as ConfigApiContext);
  };
  const readState = () => getMockOperations(metadataStore, scope);

  try {
    expect(await request("GET")).toMatchObject({ status: 200, body: { data: { state: null } } });
    expect(await request("POST", { action: "start" })).toMatchObject({ status: 200 });
    expect(metadataStore.sessions.list({ user_id: identity.userId })).toMatchObject([
      { id: scope.sessionId, title: "模拟店铺周度监控" }
    ]);
    const monitored = readState();
    expect(monitored?.status).toBe("report_ready");
    expect(monitored?.report.current).toEqual({ sales: 80, views: 5000, likes: 250, shares: 50 });
    expect(monitored?.report.html).toContain("轻量通勤包");
    expect(monitored?.report.html).toContain("样本不足");
    expect(monitored?.review).toBeUndefined();
    if (!monitored) throw new Error("Missing mock report after starting the workflow.");
    const reportId = monitored.report.id;

    expect(await request("POST", { action: "execute", reportId })).toMatchObject({ status: 409 });
    expect(await request("POST", { action: "confirm_report", reportId: "other-report" })).toMatchObject({ status: 409 });
    expect(await request("POST", { action: "replay", reportId })).toMatchObject({ status: 409 });
    expect(await request("GET", undefined, otherIdentity)).toMatchObject({ body: { data: { state: null } } });
    expect(await request("POST", { action: "confirm_report", reportId }, otherIdentity)).toMatchObject({ status: 409 });
    expect(getMockOperations(metadataStore, { ...scope, workspaceId: otherIdentity.workspaceId })).toBeNull();

    expect(await request("POST", { action: "confirm_report", reportId })).toMatchObject({ status: 200 });
    expect(readState()).toMatchObject({
      status: "report_confirmed",
      plan: { currentCreative: monitored.strategy.beforeCreative }
    });
    metadataStore.close();
    metadataStore = createMetadataStore({ database_path });
    expect(await request("GET")).toMatchObject({ body: { data: { state: { status: "report_confirmed", report: monitored.report } } } });

    const execute = { action: "execute", reportId };
    const [applied, retry] = await Promise.all([request("POST", execute), request("POST", execute)]);
    expect(retry).toEqual(applied);
    expect(readState()).toMatchObject({
      status: "executed",
      plan: { currentCreative: monitored.strategy.afterCreative },
      execution: { currentCreative: monitored.strategy.afterCreative }
    });
    expect(await request("POST", { action: "replay", reportId })).toMatchObject({ status: 200 });
    expect(readState()).toMatchObject({ status: "reviewed", review: { metrics: { sales: 96, views: 5200, likes: 364, shares: 83 } } });

    metadataStore.sessions.delete({ user_id: identity.userId, session_id: scope.sessionId });
    expect(readState()).toBeNull();
    expect(await request("POST", { action: "start" })).toMatchObject({ status: 200 });
    expect(readState()?.report.id).not.toBe(reportId);
  } finally {
    metadataStore.close();
    rmSync(root, { recursive: true, force: true });
  }
});
