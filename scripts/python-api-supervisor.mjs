import { existsSync, lstatSync, realpathSync, statSync } from "node:fs";
import { spawn } from "node:child_process";
import { basename, dirname, join, relative, resolve } from "node:path";

/**
 * The Python service is a sidecar: same repo, own port, own metadata DB.
 * It is opt-in so the TypeScript stack keeps working unchanged when it is disabled.
 */
export function pythonApiEnabled(env = process.env) {
  return /^(1|true|yes|on)$/iu.test(String(env.PY_API_ENABLED ?? "").trim());
}

// The database may not exist yet. Resolve junctions/symlinks on its existing
// parent tree without creating either database, directories or lock files.
function canonicalPath(path) {
  const missing = [];
  while (!lstatSync(path, { throwIfNoEntry: false })) {
    if (path === dirname(path)) throw new Error(`Cannot resolve database path: ${path}`);
    missing.unshift(basename(path));
    path = dirname(path);
  }
  return join(realpathSync.native(path), ...missing);
}

export function resolveMetadataPaths(root, env = process.env) {
  // Both npm --workspace and npm --prefix run Node under apps/api. Python
  // settings are deliberately anchored at the repository root for all launchers.
  const nodeDb = resolve(root, "apps/api",
    env.METADATA_DB_PATH ?? join(env.STORAGE_ROOT_DIR ?? "storage", "metadata", "workbench.sqlite"));
  const pythonDb = resolve(root, env.PY_METADATA_DB_PATH || "storage/metadata/py-workbench.sqlite");
  const file = (path) => statSync(path, { bigint: true, throwIfNoEntry: false });
  const nodeFile = file(nodeDb);
  const pythonFile = file(pythonDb);
  if (!relative(canonicalPath(nodeDb), canonicalPath(pythonDb)) ||
      (nodeFile && pythonFile && nodeFile.dev === pythonFile.dev && nodeFile.ino === pythonFile.ino)) {
    throw new Error("PY_METADATA_DB_PATH must be different from the Node METADATA_DB_PATH.");
  }
  return { nodeDb, pythonDb };
}

export function resolvePythonApiRuntime(root, env = process.env) {
  const port = Number(env.PY_API_PORT ?? "8790");
  const host = env.PY_API_HOST ?? "127.0.0.1";
  const candidates =
    process.platform === "win32"
      ? [join(root, ".venv", "Scripts", "python.exe"), "python.exe", "python"]
      : [join(root, ".venv", "bin", "python"), "python3", "python"];
  const interpreter = candidates.find((candidate) => candidate.includes("python") && (!candidate.includes(".venv") || existsSync(candidate)));
  const serviceDir = join(root, "services", "api-python");
  return {
    ...resolveMetadataPaths(root, env),
    host,
    port,
    interpreter: interpreter ?? (process.platform === "win32" ? "python" : "python3"),
    serviceDir,
    healthUrl: `http://${host}:${port}/health`,
  };
}

export function spawnPythonApi({ root, runtime, env = process.env }) {
  const child = spawn(
    runtime.interpreter,
    ["-m", "uvicorn", "app.main:app", "--host", runtime.host, "--port", String(runtime.port)],
    {
      cwd: runtime.serviceDir,
      env: {
        ...env,
        PY_API_PORT: String(runtime.port),
        PY_API_HOST: runtime.host,
        METADATA_DB_PATH: runtime.nodeDb,
        PY_METADATA_DB_PATH: runtime.pythonDb,
      },
      stdio: "inherit",
      shell: false,
    },
  );
  child.on("error", (error) => console.error(`[stack] Unable to start Python API: ${error.message}`));
  return { child, label: "Python API" };
}

export async function waitForPythonApi(runtime, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(runtime.healthUrl, { signal: AbortSignal.timeout(1_500) });
      if (response.ok) return true;
    } catch {
      // not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}
