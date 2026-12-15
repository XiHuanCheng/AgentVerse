import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { pythonApiEnabled, resolvePythonApiRuntime } from "./python-api-supervisor.mjs";

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "agentverse-paths-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "apps/api"), { recursive: true });
  return root;
}

test("sidecar is opt-in and paths have distinct roots without creating any database", (t) => {
  const root = fixture(t);
  assert.equal(pythonApiEnabled({}), false);
  assert.equal(pythonApiEnabled({ PY_API_ENABLED: "0" }), false);
  assert.equal(pythonApiEnabled({ PY_API_ENABLED: "1" }), true);
  const runtime = resolvePythonApiRuntime(root, {});
  assert.equal(runtime.nodeDb, join(root, "apps/api/storage/metadata/workbench.sqlite"));
  assert.equal(runtime.pythonDb, join(root, "storage/metadata/py-workbench.sqlite"));
  assert.deepEqual(readdirSync(root), ["apps"]);
  const dedicated = join(root, "existing.sqlite");
  writeFileSync(dedicated, "legacy Python database");
  assert.equal(resolvePythonApiRuntime(root, { PY_METADATA_DB_PATH: dedicated }).pythonDb, dedicated);
  assert.equal(readFileSync(dedicated, "utf8"), "legacy Python database");
});

test("relative, absolute, junction and hard-link aliases fail even before creating the schema", (t) => {
  const root = fixture(t);
  const database = join(root, "apps/api/local.sqlite");
  const assertCollision = (env) => assert.throws(
    () => resolvePythonApiRuntime(root, env), /PY_METADATA_DB_PATH/,
  );
  assertCollision({ METADATA_DB_PATH: "local.sqlite", PY_METADATA_DB_PATH: "apps/api/tmp/../local.sqlite" });
  assertCollision({ METADATA_DB_PATH: database, PY_METADATA_DB_PATH: database });
  assertCollision({ STORAGE_ROOT_DIR: root, PY_METADATA_DB_PATH: "metadata/workbench.sqlite" });
  symlinkSync(join(root, "apps/api"), join(root, "alias"), "junction");
  assertCollision({ METADATA_DB_PATH: "local.sqlite", PY_METADATA_DB_PATH: "alias/local.sqlite" });
  assert.deepEqual(readdirSync(join(root, "apps/api")), []);
  writeFileSync(database, "node");
  linkSync(database, join(root, "linked.sqlite"));
  assertCollision({ METADATA_DB_PATH: database, PY_METADATA_DB_PATH: "linked.sqlite" });
  assert.equal(readFileSync(database, "utf8"), "node");
});

test("stack rejects conflicts before starting Node or Python", (t) => {
  const root = fixture(t);
  mkdirSync(join(root, "scripts"));
  for (const name of ["start.mjs", "stack-runner.mjs", "stack-runtime-config.mjs", "python-api-supervisor.mjs"]) {
    copyFileSync(new URL(name, import.meta.url), join(root, "scripts", name));
  }
  const database = join(root, "apps/api/metadata.sqlite");
  writeFileSync(database, "sentinel");
  const result = spawnSync(process.execPath, ["scripts/start.mjs", "--api"], {
    cwd: root, timeout: 5000, encoding: "utf8",
    env: { ...process.env, PY_API_ENABLED: "1", PY_METADATA_DB_PATH: database, METADATA_DB_PATH: "metadata.sqlite" },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PY_METADATA_DB_PATH must be different/);
  assert.equal(result.stdout, "");
  assert.equal(readFileSync(database, "utf8"), "sentinel");
});
