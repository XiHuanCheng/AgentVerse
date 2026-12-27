/**
 * Provision bundled SQLite case libraries for each user+workspace.
 *
 * Copies the repo fixture into the workspace datasources directory (user-writable
 * copy) and registers a sqlite datasource pointing at that real file path.
 * Idempotent: skips when already registered with a readable path; repairs a
 * missing file / broken path; does not revive user-deleted datasources.
 */
import { constants, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { resolveWorkspaceDir } from "@datafoundry/agent-runtime";
import type { AnalysisFilterValueAlias } from "@datafoundry/agent-runtime";
import type { MetadataStore } from "@datafoundry/metadata";

export const DTC_GROWTH_DATASOURCE_ID = "dtc-growth-demo";
export const DTC_GROWTH_DATASOURCE_NAME = "DTC Growth Review";
export const DTC_GROWTH_FIXTURE_FILENAME = "dtc-growth-demo.sqlite";
export const TIKTOK_SHOP_DATASOURCE_ID = "tiktok-shop-th";
export const TIKTOK_SHOP_DATASOURCE_NAME = "TikTok Shop 泰国店 · 经营与达人合作";
export const TIKTOK_SHOP_FIXTURE_FILENAME = "tiktok-shop-th.sqlite";

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_QUERY_POLICY = {
  maxRows: 1000,
  timeoutMs: 10000,
  denyWrite: true
} as const;
const CHANNEL_LABELS = {
  天猫: "tmall",
  抖音: "douyin",
  微信: "wechat",
  小红书: "xiaohongshu"
} as const;
const FILTER_VALUE_ALIASES: readonly AnalysisFilterValueAlias[] = ["orders", "ad_spend"].flatMap((table) =>
  Object.entries(CHANNEL_LABELS).map(([label, value]) => ({
    datasourceId: DTC_GROWTH_DATASOURCE_ID,
    table,
    column: "channel",
    label,
    value
  }))
);

export const builtinDtcGrowthFilterValueAliases = async (
  metadataStore: MetadataStore,
  userId: string
): Promise<readonly AnalysisFilterValueAlias[]> => {
  const dataSource = await metadataStore.dataSources.find({ user_id: userId, datasource_id: DTC_GROWTH_DATASOURCE_ID });
  return dataSource?.type === "sqlite" && dataSource.status === "ready" && parseConfig(dataSource.config_json).builtin === true
    ? FILTER_VALUE_ALIASES
    : [];
};

/** Resolve the canonical fixture shipped with the repo (or env override). */
export const resolveDtcGrowthFixturePath = (injectedModuleDir = MODULE_DIR): string => {
  const fromEnv = process.env.DTC_GROWTH_FIXTURE_PATH?.trim();
  if (fromEnv) {
    return resolve(fromEnv);
  }
  // apps/api/src|dist → repo root storage/fixtures/...
  return resolve(injectedModuleDir, "../../../storage/fixtures", DTC_GROWTH_FIXTURE_FILENAME);
};

type BuiltinDatasourceInput = {
  metadataStore: MetadataStore;
  userId: string;
  workspaceId: string;
  /** Override for tests. */
  fixturePath?: string;
  workspaceRoot?: string;
};

type ProvisionResult = {
  action: "created" | "repaired" | "skipped" | "fixture_missing";
  filePath?: string;
};

export type EnsureBuiltinDtcGrowthDatasourceInput = BuiltinDatasourceInput;
export type EnsureBuiltinDtcGrowthDatasourceResult = ProvisionResult;

export const ensureBuiltinDtcGrowthDatasource = (input: BuiltinDatasourceInput) =>
  provisionBuiltinSqlite(input, {
    id: DTC_GROWTH_DATASOURCE_ID,
    name: DTC_GROWTH_DATASOURCE_NAME,
    filename: DTC_GROWTH_FIXTURE_FILENAME,
    fixturePath: input.fixturePath ?? resolveDtcGrowthFixturePath(),
    description: "Built-in beauty DTC growth review case (SQLite)."
  });

export const ensureBuiltinTikTokShopDatasource = (input: BuiltinDatasourceInput) =>
  provisionBuiltinSqlite(input, {
    id: TIKTOK_SHOP_DATASOURCE_ID,
    name: TIKTOK_SHOP_DATASOURCE_NAME,
    filename: TIKTOK_SHOP_FIXTURE_FILENAME,
    fixturePath: input.fixturePath ?? resolve(MODULE_DIR, "../../../storage/fixtures", TIKTOK_SHOP_FIXTURE_FILENAME),
    description: "泰国店两周演练数据（THB）。全店按商品与渠道查 sku_channel_weekly。浴室地垫的 30 条达人及自营明细按 id 关联 performance 和 settlements，再按 assetId 关联 assets。两种口径不可加总。"
  });

const provisionBuiltinSqlite = async (
  input: BuiltinDatasourceInput,
  source: { id: string; name: string; filename: string; fixturePath: string; description: string }
): Promise<ProvisionResult> => {
  const { id, name, filename, fixturePath, description } = source;
  if (!existsSync(fixturePath)) {
    console.warn(`[builtin] ${name} fixture missing at ${fixturePath}; skip auto-provision`);
    return { action: "fixture_missing" };
  }

  const workspaceRoot =
    input.workspaceRoot
    ?? process.env.WORKSPACE_ROOT
    ?? join(process.env.STORAGE_ROOT_DIR ?? "storage", "workspaces");
  const workspaceDir = resolveWorkspaceDir({
    runContext: {
      user_id: input.userId,
      workspace_id: input.workspaceId,
      session_id: id,
      run_id: id,
      selected_datasource_id: "",
      enabled_datasource_ids: [],
      user_input: "",
      chat_mode: "server",
      model_name: id
    },
    workspaceRoot
  });
  const targetDir = join(workspaceDir, "datasources");
  const targetPath = join(targetDir, filename);
  if (!targetPath.startsWith(`${workspaceDir}${sep}`)) {
    throw new Error("WORKSPACE_PATH_ESCAPE");
  }

  const existing = await input.metadataStore.dataSources.find({
    user_id: input.userId,
    datasource_id: id
  });
  const existingConfig = existing ? parseConfig(existing.config_json) : {};
  const existingPath = stringValue(existingConfig.path);
  // A colliding user-created source, even a broken one, belongs to the user.
  if (existing && (existing.status === "deleted" || existing.type !== "sqlite" ||
      existingConfig.builtin !== true || (existingPath && existsSync(existingPath)))) {
    return { action: "skipped", filePath: existingPath ?? targetPath };
  }

  if (!existsSync(targetPath)) {
    mkdirSync(targetDir, { recursive: true });
    copyFileSync(fixturePath, targetPath, constants.COPYFILE_EXCL);
  }

  const config = {
    ...existingConfig,
    path: targetPath,
    builtin: true,
    defaultEnabled: existingConfig.defaultEnabled !== false,
    mode: "readonly",
    queryPolicy: {
      ...DEFAULT_QUERY_POLICY,
      ...recordValue(existingConfig.queryPolicy)
    }
  };

  await input.metadataStore.dataSources.create({
    user_id: input.userId,
    id,
    name: existing?.name || name,
    type: "sqlite",
    config,
    description: existing?.description ?? description,
    status: !existing || existing.status === "failed" ? "ready" : existing.status,
    ...(existing && { expected_revision: existing.revision })
  });
  return { action: existing ? "repaired" : "created", filePath: targetPath };
};

const parseConfig = (configJson: string): Record<string, unknown> => {
  try {
    const parsed: unknown = JSON.parse(configJson);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stringValue = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const recordValue = (value: unknown): Record<string, unknown> | undefined =>
  isRecord(value) ? value : undefined;
