import { mkdtempSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { LocalDataGateway } from "@datafoundry/data-gateway";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it } from "vitest";
import {
  ensureBuiltinDtcGrowthDatasource,
  ensureBuiltinTikTokShopDatasource,
  TIKTOK_SHOP_DATASOURCE_ID,
  TIKTOK_SHOP_DATASOURCE_NAME
} from "./builtin-dtc-growth-datasource.js";

it("provisions independent read-only demo databases and respects account choices on subsequent starts", async () => {
  const metadataStore = await createMetadataStore({ database_path: ":memory:" });
  const workspaceRoot = mkdtempSync(join(tmpdir(), "datalab-sources-"));
  try {
    const fixturePath = join(workspaceRoot, "sample.sqlite");
    const db = new DatabaseSync(fixturePath);
    try {
      db.exec("CREATE TABLE performance(id TEXT, orders INTEGER); INSERT INTO performance VALUES ('C01',19);" +
        "CREATE TABLE settlements(id TEXT, refunds INTEGER); INSERT INTO settlements VALUES ('C01',2);");
    } finally {
      db.close();
    }
    const { userId, workspaceId } = await createVerifiedTestIdentity(metadataStore);
    const input = { userId, workspaceId, workspaceRoot, metadataStore, fixturePath };
    const key = { user_id: userId, datasource_id: TIKTOK_SHOP_DATASOURCE_ID };
    const dtc = await ensureBuiltinDtcGrowthDatasource(input);
    const tk = await ensureBuiltinTikTokShopDatasource(input);
    expect(dtc.action).toBe("created");
    expect(tk.action).toBe("created");
    expect(tk.filePath).not.toBe(dtc.filePath);
    const record = await metadataStore.dataSources.get(key);
    expect(record).toMatchObject({ name: TIKTOK_SHOP_DATASOURCE_NAME, type: "sqlite", status: "ready" });
    const config = JSON.parse(record.config_json);
    expect(config).toMatchObject({ path: tk.filePath, builtin: true, defaultEnabled: true, mode: "readonly" });
    const gateway = new LocalDataGateway(metadataStore);
    const result = await gateway.runSqlReadonly({
      ...key, workspace_id: workspaceId,
      sql: "SELECT orders - refunds AS retained FROM performance JOIN settlements USING(id)"
    });
    expect(result.rows).toEqual([[17]]);
    expect((await ensureBuiltinTikTokShopDatasource(input)).action).toBe("skipped");

    await metadataStore.dataSources.create({
      user_id: userId, id: key.datasource_id, type: "sqlite", name: "My sample", status: "ready",
      config: { ...config, defaultEnabled: false }, expected_revision: record.revision
    });
    unlinkSync(tk.filePath!);
    expect((await ensureBuiltinTikTokShopDatasource(input)).action).toBe("repaired");
    const repaired = await metadataStore.dataSources.get(key);
    expect(repaired.name).toBe("My sample");
    expect(JSON.parse(repaired.config_json).defaultEnabled).toBe(false);
    await metadataStore.dataSources.delete(key);
    expect((await ensureBuiltinTikTokShopDatasource(input)).action).toBe("skipped");
    expect((await metadataStore.dataSources.get(key)).status).toBe("deleted");

    const other = await createVerifiedTestIdentity(metadataStore);
    const custom = await metadataStore.dataSources.create({
      user_id: other.userId, id: key.datasource_id, name: "Private source", type: "sqlite",
      config: { path: join(workspaceRoot, "missing.sqlite") }, status: "failed"
    });
    expect((await ensureBuiltinTikTokShopDatasource({ ...input, ...other })).action).toBe("skipped");
    expect(await metadataStore.dataSources.get({ ...key, user_id: other.userId })).toEqual(custom);
  } finally {
    await metadataStore.close();
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});
