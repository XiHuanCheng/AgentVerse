import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const desktopRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(desktopRoot, "../..");
const resourceParent = join(desktopRoot, "src-tauri");
const runtimeRoot = join(resourceParent, "runtime");
const archiveName = "runtime.tar.gz";
const archiveIdName = "runtime-id.txt";
const artifactMarker = ".datafoundry-runtime";
const { productName, version } = JSON.parse(readFileSync(join(resourceParent, "tauri.conf.json"), "utf8"));
// Model credentials and the user's local storage belong to the installed API only.
const buildEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/(?:_API_KEY|_TOKEN|_SECRET|SECRET_MASTER_KEY|WORKBUDDY_MODEL_CONFIG)$/iu.test(key)));

function run(command, args, cwd, env = buildEnv) {
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${basename(command)} ${args[0]} failed (${result.status ?? result.signal}).`);
}

function runNode(args, cwd, env = buildEnv) {
  run(process.execPath, args, cwd, env);
}

const isRuntimeFile = (path) => {
  const name = basename(path);
  return !/(?:\.map|\.d\.[cm]?ts)$/iu.test(name)
    && !/^(?:\.env(?:\..*)?|\.npmrc|\.workbuddy|runtime-secrets|(?:workbench|agent-state)\.sqlite(?:-.*)?)$/iu.test(name);
};

function copy(sourceRoot, destinationRoot, relativePath) {
  const destination = join(destinationRoot, relativePath);
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(join(sourceRoot, relativePath), destination, { recursive: true, filter: isRuntimeFile });
}

function copyDependencies(stagingRoot) {
  const lockfile = JSON.parse(readFileSync(join(repoRoot, "package-lock.json"), "utf8"));
  const entries = Object.entries(lockfile.packages);
  const workspaces = new Map(entries
    .filter(([, metadata]) => metadata.link && metadata.resolved?.startsWith("packages/"))
    .map(([installedPath, metadata]) => [metadata.resolved, installedPath]));

  for (const [workspacePath, installedPath] of workspaces) {
    const source = join(repoRoot, workspacePath);
    const destination = join(stagingRoot, installedPath);
    copy(source, destination, "package.json");
    copy(source, destination, "dist");
  }

  for (const [dependencyPath, metadata] of entries) {
    if (!dependencyPath.includes("node_modules/") || metadata.link || metadata.dev) continue;

    const source = join(repoRoot, dependencyPath);
    if (!existsSync(source)) {
      if (metadata.optional) continue;
      throw new Error(`Missing production dependency ${dependencyPath}. Run npm ci on Windows.`);
    }

    const workspacePrefix = dependencyPath.split("/node_modules/")[0];
    const installedPath = workspaces.get(workspacePrefix);
    const relativeDestination = installedPath
      ? installedPath + dependencyPath.slice(workspacePrefix.length)
      : dependencyPath;
    const destination = join(stagingRoot, relativeDestination);
    const duckdb = dependencyPath.endsWith("node_modules/duckdb");
    mkdirSync(dirname(destination), { recursive: true });
    cpSync(source, destination, {
      recursive: true,
      dereference: true,
      filter: (entry) => {
        const name = basename(entry);
        // Copy nested packages separately according to the lockfile.
        if (name === "node_modules" || !isRuntimeFile(entry)) return false;
        // The native binary is in lib/binding. Sources and build fixtures are not loaded at runtime.
        const relativePath = relative(source, entry);
        return !duckdb || !["src", "vendor", "test", "examples"].includes(relativePath.split(sep)[0]);
      },
    });
  }
}

function removeGeneratedDirectory(path, parent) {
  if (dirname(realpathSync(path)) !== realpathSync(parent) || lstatSync(path).isSymbolicLink()) {
    throw new Error(`Refusing to remove a directory outside ${parent}: ${path}`);
  }
  rmSync(path, { recursive: true, force: true });
}

function seedDemo(stagingRoot) {
  const seedRoot = mkdtempSync(join(stagingRoot, "seed-"));
  try {
    copy(repoRoot, seedRoot, "scripts/seed-dtc-growth-demo.mjs");
    copy(repoRoot, seedRoot, "scripts/lib/authenticated-test-client.mjs");
    runNode(["scripts/seed-dtc-growth-demo.mjs"], seedRoot, {
      ...buildEnv,
      SKIP_DTC_GROWTH_REGISTER: "1",
    });
    copy(seedRoot, stagingRoot, "storage/fixtures/dtc-growth-demo.sqlite");
    // Generate from the dashboard sources, never the developer's local fixture.
    runNode(["--experimental-strip-types", "scripts/seed-tiktok-datalab.mjs",
      join(stagingRoot, "storage/fixtures/tiktok-shop-th.sqlite")], repoRoot);
  } finally {
    removeGeneratedDirectory(seedRoot, stagingRoot);
  }
}

function stageRuntime(stagingRoot) {
  copyFileSync(process.execPath, join(stagingRoot, "node.exe"));
  const nodeDirectory = dirname(process.execPath);
  for (const file of readdirSync(nodeDirectory)) {
    if (/^(?:msvcp140|vcruntime140|vccorlib140|concrt140).*\.dll$/iu.test(file)) {
      copy(nodeDirectory, stagingRoot, file);
    }
  }
  if (existsSync(join(nodeDirectory, "LICENSE"))) {
    copyFileSync(join(nodeDirectory, "LICENSE"), join(stagingRoot, "LICENSE-Node.js"));
  }
  copy(repoRoot, stagingRoot, "LICENSE");
  writeFileSync(join(stagingRoot, "package.json"), '{"private":true,"type":"module"}\n');

  for (const path of [
    "apps/api/package.json",
    "apps/api/dist",
    "apps/web/package.json",
    "apps/web/public",
    "packages/skills/builtin",
  ]) {
    copy(repoRoot, stagingRoot, path);
  }

  // Next otherwise tries to install TypeScript to evaluate next.config.ts at startup.
  const nextConfig = ts.transpileModule(readFileSync(join(repoRoot, "apps/web/next.config.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  writeFileSync(join(stagingRoot, "apps/web/next.config.mjs"), `import { fileURLToPath } from "node:url";
const __dirname = fileURLToPath(new URL(".", import.meta.url));
${nextConfig}`);

  const nextBuild = join(repoRoot, "apps/web/.next");
  const nextRuntime = join(stagingRoot, "apps/web/.next");
  for (const entry of readdirSync(nextBuild)) {
    if (!["cache", "diagnostics", "trace", "types"].includes(entry)) copy(nextBuild, nextRuntime, entry);
  }

  writeFileSync(join(stagingRoot, "web-server.js"), `import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const webRoot = fileURLToPath(new URL("./apps/web/", import.meta.url));
const require = createRequire(new URL("./apps/web/package.json", import.meta.url));
const nextCli = require.resolve("next/dist/bin/next");
process.chdir(webRoot);
process.argv = [process.execPath, nextCli, "start", webRoot, "--hostname", "127.0.0.1", "--port", process.env.PORT ?? "3000"];
await import(pathToFileURL(nextCli));
`);

  copyDependencies(stagingRoot);
  seedDemo(stagingRoot);
  writeFileSync(join(stagingRoot, artifactMarker), `${productName} ${version}\n`);
}

async function archiveRuntime(buildRoot, stagingRoot) {
  // A single resource keeps the installer below the MSI file-table limit.
  const tar = join(process.env.SystemRoot ?? "C:/Windows", "System32", "tar.exe");
  const archive = join(buildRoot, archiveName);
  run(tar, ["--options", "gzip:compression-level=3", "-czf", archive, "-C", stagingRoot, "."], buildRoot);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  writeFileSync(join(buildRoot, archiveIdName), `${hash.digest("hex")}\n`);
}

if (process.platform !== "win32" || process.arch !== "x64" || Number(process.versions.node.split(".")[0]) < 22) {
  throw new Error("Package the desktop runtime on Windows x64 with Node.js 22 or newer.");
}

if (existsSync(runtimeRoot) && !existsSync(join(runtimeRoot, artifactMarker))) {
  throw new Error(`Refusing to overwrite an unrecognized runtime directory: ${runtimeRoot}`);
}

console.log("Building the AgentVerse API and Next.js workbench...");
runNode(["node_modules/typescript/bin/tsc", "-b", "tsconfig.build.json"], repoRoot);
runNode(["../../node_modules/next/dist/bin/next", "build"], join(repoRoot, "apps/web"), {
  ...buildEnv,
  NEXT_PUBLIC_CONFIG_API_URL: "",
  NEXT_PUBLIC_AGENT_RUNTIME_URL: "",
});

console.log("Staging the Windows desktop runtime...");
mkdirSync(resourceParent, { recursive: true });
const buildRoot = mkdtempSync(join(resourceParent, "runtime-build-"));
try {
  const stagingRoot = join(buildRoot, "runtime");
  mkdirSync(stagingRoot);
  stageRuntime(stagingRoot);
  console.log("Compressing the desktop runtime for the installer...");
  await archiveRuntime(buildRoot, stagingRoot);
  if (existsSync(runtimeRoot)) removeGeneratedDirectory(runtimeRoot, resourceParent);
  renameSync(stagingRoot, runtimeRoot);
  renameSync(join(buildRoot, archiveName), join(resourceParent, archiveName));
  renameSync(join(buildRoot, archiveIdName), join(resourceParent, archiveIdName));
  console.log(`Desktop runtime package ready at ${join(resourceParent, archiveName)}`);
} finally {
  removeGeneratedDirectory(buildRoot, resourceParent);
}
