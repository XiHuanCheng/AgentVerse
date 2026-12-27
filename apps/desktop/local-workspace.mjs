// Opt-in local build for the installed desktop shell. No user database or .env
// is copied into the workspace. The release installer does not opt in.
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const script = fileURLToPath(import.meta.url);
const root = resolve(dirname(script), "../..");
const marker = ".agentverse-local-build";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const json = file => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const include = [
  "package.json", "package-lock.json", "tsconfig.base.json", "tsconfig.build.json",
  "apps/api/src", "apps/api/package.json", "apps/api/tsconfig.json",
  "apps/web/src", "apps/web/public", "apps/web/package.json", "apps/web/tsconfig.json",
  "apps/web/next.config.ts", "apps/web/postcss.config.mjs", "packages",
  "scripts/seed-dtc-growth-demo.mjs", "scripts/seed-tiktok-datalab.mjs", "scripts/lib/authenticated-test-client.mjs",
];

function within(base, name) {
  const p = resolve(base, name);
  if (!name || isAbsolute(name) || !p.startsWith(base + sep)) throw Error("Invalid build path: " + name);
  return p;
}

export function collect(dir) {
  const files = new Map();
  function visit(name) {
    const file = within(dir, name);
    const info = lstatSync(file);
    if (info.isSymbolicLink()) throw Error("Unexpected linked input: " + name);
    if (info.isDirectory()) {
      for (const entry of readdirSync(file).sort()) {
        if (entry.startsWith(".") || /^(node_modules|dist|coverage|__tests__|__snapshots__|target)$/.test(entry)
            || /(?:\.(?:spec|test)\.[cm]?[tj]sx?|\.tsbuildinfo|\.log|\.sqlite(?:-.*)?)$/i.test(entry)) continue;
        visit(name + "/" + entry);
      }
    } else if (info.isFile()) {
      files.set(name, { file, hash: sha(readFileSync(file)) });
    }
  }
  for (const entry of include) if (existsSync(within(dir, entry))) visit(entry);
  return files;
}

// Optional local integration of a feature worktree with the developer's current
// changes. The baseline records only the files where the two sources diverged.
function combine(files, data, work) {
  const layer = join(data, "desktop-layer");
  const description = join(layer, "sources.json");
  if (!existsSync(description)) return;
  const { feature, paths, landed } = json(description);
  if (landed && /^[\da-f]{40}$/.test(landed)) {
    const merged = spawnSync("git", ["merge-base", "--is-ancestor", landed, "HEAD"], { cwd: root, windowsHide: true });
    if (merged.status === 0) return;
    if (merged.status !== 1) throw Error("Cannot determine whether the desktop feature is integrated");
  }
  const extension = realpathSync(feature);
  for (const [name, item] of Object.entries(paths)) {
    if (!/^(apps\/(?:api|web)\/(?:src\/|public\/|package\.json$)|packages\/)/.test(name)) throw Error("Invalid layer input");
    const local = files.get(name);
    const other = within(extension, name);
    const read = p => existsSync(p) ? readFileSync(p) : null;
    const primary = local ? readFileSync(local.file) : null;
    const extra = read(other);
    const original = read(within(join(layer, "primary"), name));
    const secondary = read(within(join(layer, "feature"), name));
    let result = read(within(join(layer, "combined"), name));
    const equal = (a,b) => a === b || (a && b && a.equals(b));
    function apply(next, before) {
      if (equal(next, before) || equal(result, next)) return;
      if (equal(result, before)) { result = next; return; }
      if (!result || !before || !next || [result, before, next].some(b => b.includes(0))) {
        throw Error("Conflicting desktop edits in " + name + ". Resolve in the workspace before launching.");
      }
      const tmp = ["layer", "original", "change"].map(n => join(work, n + ".tmp"));
      [result, before, next].forEach((b, i) => writeFileSync(tmp[i], b.toString("utf8").replace(/\r\n/g, "\n")));
      const merge = spawnSync("git", ["merge-file", "-p", ...tmp], { cwd: root, windowsHide: true });
      if (merge.status !== 0) throw Error("Conflicting desktop edits in " + name);
      result = merge.stdout;
    }
    if (item.trackFeature) apply(extra, secondary);
    apply(primary, original);
    if (result === null) files.delete(name);
    else files.set(name, { bytes: result, hash: sha(result) });
  }
}

export function digest(files, tools) {
  return sha(JSON.stringify([tools, [...files].map(([name, f]) => [name, f.hash]).sort(([a],[b]) => a.localeCompare(b))]));
}

const needs = [".datafoundry-runtime", "node.exe", "web-server.js", "apps/api/dist/index.js",
  "apps/web/.next/BUILD_ID", "apps/web/.next/routes-manifest.json", "apps/web/.next/server/app/page.js",
  "storage/fixtures/dtc-growth-demo.sqlite", "storage/fixtures/tiktok-shop-th.sqlite"];
export function reusable(runtime, stamp) {
  return existsSync(join(runtime, marker)) && readFileSync(join(runtime, marker), "utf8") === stamp
    && needs.every(name => statSync(join(runtime, name), { throwIfNoEntry: false })?.isFile());
}

function workDir() {
  const path = join(root, ".cache", "desktop-live");
  mkdirSync(path, { recursive: true });
  if (realpathSync(path) !== path) throw Error("Workspace build location must not be redirected");
  return path;
}
function discard(work, folder) {
  const dir = within(work, folder);
  if (!existsSync(dir)) return;
  if (!["previous", "incoming"].includes(folder) || realpathSync(dir) !== dir ||
      !existsSync(join(dir, marker)) || lstatSync(dir).isSymbolicLink()) throw Error("Refusing to clear a non-build directory");
  rmSync(dir, { recursive: true, maxRetries: 3, retryDelay: 250 });
}
function bindPackages(dst, reset = false) {
  // Normal Node resolution finds dependencies in the repo above .cache. Keep
  // workspace packages bound to the isolated build, never to an older dist.
  for (const packageName of readdirSync(join(dst, "packages"))) {
    const pkg = join(dst, "packages", packageName);
    if (!existsSync(join(pkg, "package.json"))) continue;
    const name = json(join(pkg, "package.json")).name;
    const link = within(join(dst, "node_modules"), name);
    mkdirSync(dirname(link), { recursive: true });
    if (reset && lstatSync(link).isSymbolicLink()) unlinkSync(link);
    symlinkSync(pkg, link, "junction");
  }
}
function generate(files, dst, base) {
  const web = join(dst, "apps/web");
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    /^(PATH|PATHEXT|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|SystemRoot|WINDIR|SystemDrive|COMSPEC|TEMP|TMP|NUMBER_OF_PROCESSORS|ProgramFiles|ProgramData)$/i.test(k)));
  Object.assign(env, { NEXT_TELEMETRY_DISABLED:"1", AV_LOW_MEMORY_BUILD:"1", SKIP_DTC_GROWTH_REGISTER:"1",
    NEXT_PUBLIC_CONFIG_API_URL:"", NEXT_PUBLIC_AGENT_RUNTIME_URL:"" });
  const run = (cwd, args) => {
    const result = spawnSync(process.execPath, args, { cwd, env, windowsHide:true, stdio:"inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error(basename(args[0]) + " failed: " + (result.status ?? result.signal));
  };
  for (const [name, f] of files) {
    const to = within(dst, name);
    mkdirSync(dirname(to), { recursive: true });
    if (f.bytes) writeFileSync(to, f.bytes);
    else copyFileSync(f.file, to);
  }
  for (const name of ["node.exe", ".datafoundry-runtime", "web-server.js"]) copyFileSync(join(base, name), join(dst, name));
  bindPackages(dst);
  for (const entry of ["apps/web", "apps/api", ...readdirSync(join(dst, "packages")).map(n => "packages/" + n)]) {
    const deps = join(root, entry, "node_modules");
    if (existsSync(deps)) symlinkSync(deps, join(dst,entry,"node_modules"), "junction");
  }
  run(dst, [join(root, "node_modules/typescript/bin/tsc"), "-b", "tsconfig.build.json"]);
  run(web, [join(root, "node_modules/next/dist/bin/next"), "build"]);
  run(dst, ["scripts/seed-dtc-growth-demo.mjs"]);
  run(dst, ["--experimental-strip-types", "scripts/seed-tiktok-datalab.mjs", "storage/fixtures/tiktok-shop-th.sqlite"]);
}

export function launch({ base, data, output }) {
  const work = workDir();
  const runtime = join(work, "runtime");
  const tools = [process.version, sha(readFileSync(script)), basename(base), sha(readFileSync(join(base,"web-server.js")))];
  function inputs() {
    const files = collect(root);
    combine(files, data, work);
    return { files, stamp: digest(files, tools) };
  }
  const { files, stamp } = inputs();
  const done = () => {
    if (!reusable(runtime, stamp)) throw Error("Incomplete desktop build");
    writeFileSync(output, runtime);
  };
  if (reusable(runtime, stamp)) { console.log("Current workspace build", stamp); return done(); }
  console.log("Building local workspace", stamp, new Date().toISOString());
  discard(work, "previous");
  discard(work, "incoming");
  const next = join(work, "incoming");
  mkdirSync(next);
  writeFileSync(join(next, marker), "building:" + randomUUID());
  generate(files, next, base);
  if (inputs().stamp !== stamp) throw Error("Source changed during build. Please launch again.");
  writeFileSync(join(next, marker), stamp);
  if (!reusable(next, stamp)) throw Error("Build did not produce all required files");
  if (existsSync(runtime)) {
    if (realpathSync(runtime) !== runtime || !existsSync(join(runtime,marker))) throw Error("Unexpected existing runtime");
    renameSync(runtime, join(work,"previous"));
  }
  try {
    renameSync(next, runtime);
    bindPackages(runtime, true);
  }
  catch (error) {
    if (existsSync(runtime)) renameSync(runtime, next);
    if (existsSync(join(work,"previous"))) renameSync(join(work,"previous"),runtime);
    throw error;
  }
  done();
  discard(work,"previous");
  console.log("Workspace ready", stamp);
}
if (process.argv[1] && resolve(process.argv[1]) === script) {
  const { values } = parseArgs({ options: { base:{type:"string"}, data:{type:"string"}, output:{type:"string"} } });
  launch({base:realpathSync(values.base), data:realpathSync(values.data), output:values.output});
}
