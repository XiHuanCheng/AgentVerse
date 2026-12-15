import { LocalFileAssetService } from "@datafoundry/files";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";

import { SessionOutputService } from "./session-output-service.js";

const createTestServices = async () => {
  const root = mkdtempSync(join(tmpdir(), "session-output-service-"));
  const metadataStore = await createMetadataStore({
    database_path: join(root, "metadata.sqlite")
  });
  onTestFinished(async () => {
    await metadataStore.close();
    rmSync(root, { force: true, recursive: true });
  });
  const { userId, workspaceId } = await createVerifiedTestIdentity(metadataStore, {
    email: "user@example.com",
    displayName: "Test User",
    workspaceName: "Workspace"
  });
  // Keep stable ids expected by assertions below.
  const sessionId = "session-1";
  const runId = "run-1";
  await metadataStore.sessions.create({
    user_id: userId,
    id: sessionId
  });
  await metadataStore.runs.create({
    user_id: userId,
    session_id: sessionId,
    id: runId,
    user_input: "test"
  });
  const fileAssetService = new LocalFileAssetService(metadataStore, {
    storageRoot: join(root, "files")
  });
  const sessionOutputService = new SessionOutputService(metadataStore, fileAssetService);
  return {
    fileAssetService,
    metadataStore,
    root,
    sessionOutputService,
    userId,
    workspaceId,
    sessionId,
    runId
  };
};

describe("SessionOutputService", () => {
  it("serializes concurrent writes to a session path into a single version history", async () => {
    const { root, sessionOutputService, userId, workspaceId, sessionId, runId } = await createTestServices();
    const sourcePath = join(root, "summary.md");
    writeFileSync(sourcePath, "concurrent output");
    const write = () => sessionOutputService.upsertFromSessionFile({
      user_id: userId,
      workspace_id: workspaceId,
      session_id: sessionId,
      run_id: runId,
      path: "reports/summary.md",
      source_path: sourcePath
    });
    const results = await Promise.all([write(), write(), write()]);
    expect(new Set(results.map((result) => result?.artifact.id)).size).toBe(1);
    expect(results.map((result) => result?.version.version).sort()).toEqual([1, 2, 3]);
  });

  it("deduplicates concurrent workspace syncs and preserves soft-deleted references during GC", async () => {
    const { fileAssetService, metadataStore, root, userId, workspaceId } = await createTestServices();
    const path = join(root, "report.md");
    const input = { user_id: userId, workspace_id: workspaceId, filename: "report.md", path };
    writeFileSync(path, "first");
    const [first, duplicate] = await Promise.all([
      fileAssetService.syncWorkspaceFile(input),
      fileAssetService.syncWorkspaceFile(input)
    ]);
    expect(duplicate.ref.id).toBe(first.ref.id);
    writeFileSync(path, "updated");
    const updated = await fileAssetService.syncWorkspaceFile(input);
    expect(updated.ref.id).toBe(first.ref.id);
    expect(updated.asset.id).not.toBe(first.asset.id);
    await fileAssetService.deleteRef({ user_id: userId, workspace_id: workspaceId, id: updated.ref.id });
    await expect(fileAssetService.gcOrphanAssets()).resolves.toEqual({ removed: 1 });
    await expect(metadataStore.fileAssets.findBySha256(first.asset.sha256)).resolves.toBeUndefined();
    await expect(metadataStore.fileAssets.get({ id: updated.asset.id })).resolves.toEqual(updated.asset);
  });

  it("returns null for paths excluded from session outputs", async () => {
    const { root, sessionOutputService, userId, workspaceId, sessionId, runId } = await createTestServices();
    const sourcePath = join(root, "analysis.py");
    writeFileSync(sourcePath, "print('draft')\n");

    await expect(sessionOutputService.upsertFromSessionFile({
      user_id: userId,
      workspace_id: workspaceId,
      session_id: sessionId,
      run_id: runId,
      path: "analysis.py",
      source_path: sourcePath
    })).resolves.toBeNull();
  });

  it("upserts one output per session file path and appends versions", async () => {
    const { metadataStore, root, sessionOutputService, userId, workspaceId, sessionId, runId } =
      await createTestServices();
    const sourcePath = join(root, "summary.md");
    writeFileSync(sourcePath, "# First\n");

    const first = await sessionOutputService.upsertFromSessionFile({
      user_id: userId,
      workspace_id: workspaceId,
      session_id: sessionId,
      run_id: runId,
      path: "reports/summary.md",
      source_path: sourcePath,
      tool_call_id: "tool-1"
    });

    writeFileSync(sourcePath, "# Second\n");
    const second = await sessionOutputService.upsertFromSessionFile({
      user_id: userId,
      workspace_id: workspaceId,
      session_id: sessionId,
      run_id: runId,
      path: "reports/summary.md",
      source_path: sourcePath,
      tool_call_id: "tool-2"
    });

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(second?.artifact.id).toBe(first?.artifact.id);
    expect(second?.artifact.file_asset_ref_id).not.toBe(first?.artifact.file_asset_ref_id);
    expect(await metadataStore.artifacts.listBySession({
      user_id: userId,
      session_id: sessionId
    })).toHaveLength(1);
    expect((await metadataStore.artifacts.findBySessionLogicalKey({
      user_id: userId,
      session_id: sessionId,
      logical_key: "session_file:reports/summary.md"
    }))?.id).toBe(first?.artifact.id);

    const versions = await metadataStore.artifactVersions.listByArtifact({
      user_id: userId,
      artifact_id: first?.artifact.id ?? ""
    });
    expect(versions.map((version) => version.version)).toEqual([1, 2]);
    expect(versions[0]?.file_asset_ref_id).toBe(first?.version.file_asset_ref_id);
    expect(versions[1]?.file_asset_ref_id).toBe(second?.version.file_asset_ref_id);
  });
});
