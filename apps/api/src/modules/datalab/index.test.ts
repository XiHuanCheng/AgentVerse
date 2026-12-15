import type { IncomingMessage } from "node:http";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it, vi } from "vitest";
import { dataLabHistory, dataLabSessionRoute, platformOpsQuery } from "./index.js";

it("guards shared and demo routes against cross-workspace reads and writes before consuming a body", async () => {
  const metadataStore = await createMetadataStore({ database_path: ":memory:" });
  try {
    const { userId, workspaceId } = await createVerifiedTestIdentity(metadataStore);
    const context = { metadataStore, userId, workspaceId };
    const other = { ...context, workspaceId: "another-workspace" };
    const id = "ops-1";
    await metadataStore.sessions.create({ user_id: userId, id });
    await metadataStore.configResources.upsert({
      id, kind: "platform-ops-demo", name: "Operations", workspace_id: workspaceId, user_id: userId
    });
    const readBody = vi.fn(async () => ({}));
    const services = {
      readBody,
      transaction: <T>(operation: () => T) => operation(),
      resolveModel: () => { throw new Error("Unexpected model call"); }
    };
    const post = { method: "POST" } as IncomingMessage;
    expect((await dataLabHistory(other, "datalab", [id])).visible(id)).toBe(false);
    expect((await dataLabHistory(context, "datalab", [id])).template(id)).toEqual({ taskTemplate: "platform-ops-demo" });
    for (const segments of [[id], [id, "platform-ops-demo"], [id, "message-feedback"]]) {
      expect(await dataLabSessionRoute(post, other, segments, services)).toMatchObject({ status: 404 });
    }
    for (const feature of ["shop-review-demo", "shop-review", "mock-operations"]) {
      expect(await dataLabSessionRoute(post, context, [id, feature], services)).toMatchObject({ status: 409 });
    }
    expect(await dataLabSessionRoute(post, context, ["av-general-chat", "platform-ops-demo"], services))
      .toMatchObject({ status: 409 });
    expect(await dataLabSessionRoute(post, context, [id, "message-feedback"], services)).toBeUndefined();
    expect(await platformOpsQuery({ method: "GET" } as IncomingMessage, context, readBody)).toMatchObject({ status: 405 });
    expect(readBody).not.toHaveBeenCalled();
  } finally {
    await metadataStore.close();
  }
});
