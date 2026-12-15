import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it } from "vitest";
import { ensureServerDefaultModelProfile, preferConnectedResourceId } from "./model-profile-connection-status.js";

it("provisions the server model independently for new accounts and preserves custom model settings", async () => {
  const root = mkdtempSync(join(tmpdir(), "datalab-server-model-"));
  const metadata = await createMetadataStore({ database_path: join(root, "metadata.sqlite") });
  try {
    const first = await createVerifiedTestIdentity(metadata);
    const second = await createVerifiedTestIdentity(metadata);
    const scope = ({ userId, workspaceId }: typeof first) => ({
      user_id: userId,
      workspace_id: workspaceId,
      kind: "model-profile" as const,
    });
    const manual = await metadata.configResources.upsert({
      ...scope(first), id: "manual", name: "Workspace model", status: "connected",
      payload: { modelName: "custom-model" },
    });
    const legacy = await metadata.configResources.upsert({
      ...scope(first), id: "server-default", name: "default", builtin: true, status: "untested",
      payload: { modelName: "server" },
    });
    const env = {
      LLM_PROVIDER: "openai-compatible", LLM_BASE_URL: "https://api.deepseek.com/v1",
      LLM_MODEL: "deepseek-flash", LLM_API_KEY: "test-deployment-key",
    };

    for (const { userId, workspaceId } of [first, second]) {
      expect(await metadata.sessions.list({ user_id: userId })).toEqual([]);
      await ensureServerDefaultModelProfile(metadata, userId, workspaceId, env);
    }
    const key = (identity: typeof first) => ({ ...scope(identity), id: "server-default" });
    const profile = await metadata.configResources.find(key(first));
    expect(profile).toMatchObject({
      name: "DeepSeek V4.1 Flash", builtin: true, status: "untested", revision: legacy.revision + 1,
      payload: { modelName: "deepseek-flash" },
    });
    expect(profile?.secret_ref).toBeUndefined();
    expect(JSON.stringify(profile)).not.toContain(env.LLM_API_KEY);
    expect(await metadata.configResources.find({ ...scope(first), id: manual.id })).toEqual(manual);
    expect(preferConnectedResourceId(await metadata.configResources.list(scope(first)))).toBe(manual.id);
    expect(preferConnectedResourceId(await metadata.configResources.list(scope(second)))).toBe("server-default");

    await ensureServerDefaultModelProfile(metadata, first.userId, first.workspaceId, env);
    expect((await metadata.configResources.find(key(first)))?.revision).toBe(profile?.revision);
    await ensureServerDefaultModelProfile(metadata, second.userId, second.workspaceId, { ...env, LLM_API_KEY: "" });
    expect(await metadata.configResources.find(key(second))).toBeUndefined();
    expect(await metadata.configResources.find(key(first))).toEqual(profile);
  } finally {
    await metadata.close();
    rmSync(root, { recursive: true, force: true });
  }
});
