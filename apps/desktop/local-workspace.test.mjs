import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { collect, digest } from "./local-workspace.mjs";

function sandbox(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "av-build-test-")));
  t.after(() => rmSync(root, {recursive:true, force:true, maxRetries:2}));
  const put = (file, text) => {
    const target = join(root, file);
    mkdirSync(dirname(target), {recursive:true});
    writeFileSync(target, text);
  };
  return {root, put};
}

test("fingerprint responds to additions, edits, renames and deletions across desktop inputs", t => {
  const {root, put} = sandbox(t);
  const id = () => digest(collect(root), ["test"]);
  const ids = new Set([id()]);
  put("apps/web/src/导购.tsx", "first"); ids.add(id());
  put("apps/web/src/导购.tsx", "other"); ids.add(id());
  put("apps/web/public/a.webp", "test"); ids.add(id());
  put("apps/api/src/test.ts", "offer"); ids.add(id());
  put("packages/contracts/src/types.ts", "v1"); ids.add(id());
  put("apps/web/src/导购2.tsx", "other");
  rmSync(join(root, "apps/web/src/导购.tsx")); ids.add(id());
  rmSync(join(root, "apps/web/src/导购2.tsx")); ids.add(id());
  assert.equal(ids.size, 8);
});

test("local secrets, workspace data, tests and generated files stay out of the build", t => {
  const {root, put} = sandbox(t);
  for (const file of [".env", "apps/web/.env.local", "apps/api/src/.env", "packages/test/node_modules/pkg/app.js",
      "apps/api/src/auth.test.ts", "packages/a/dist/old.js", "storage/workbench.sqlite", "apps/web/.next/build.js"])
    put(file, "private");
  assert.equal(collect(root).size, 0);
});

function example(t) {
  const {root, put} = sandbox(t);
  put("apps/web/src/index.ts", "first");
  put("apps/api/src/index.ts", "api");
  put("packages/example/package.json", JSON.stringify({name:"@demo/one"}));
  put("apps/api/node_modules/probe.txt", "survive");
  put("apps/desktop/local-workspace.mjs", "");
  copyFileSync(new URL("./local-workspace.mjs", import.meta.url), join(root, "apps/desktop/local-workspace.mjs"));
  for (const file of [".datafoundry-runtime", "node.exe", "web-server.js"]) put("base/"+file, "test");
  put("data/.init", "");
  put("node_modules/typescript/bin/tsc", "const fs=require('node:fs');fs.mkdirSync('apps/api/dist',{recursive:true});fs.copyFileSync('apps/api/src/index.ts','apps/api/dist/index.js');");
  put("node_modules/next/dist/bin/next", "const fs=require('node:fs');fs.mkdirSync('.next/server/app',{recursive:true});for(const f of ['BUILD_ID','routes-manifest.json','server/app/page.js'])fs.copyFileSync('src/index.ts','.next/'+f);");
  put("scripts/seed-dtc-growth-demo.mjs", "import fs from 'node:fs';fs.mkdirSync('storage/fixtures',{recursive:true});fs.writeFileSync('storage/fixtures/dtc-growth-demo.sqlite','test');");
  put("scripts/seed-tiktok-datalab.mjs", "import fs from 'node:fs';fs.writeFileSync(process.argv[2],'test');");
  const run = (success = true) => {
    const out = join(root,"result.txt");
    rmSync(out,{force:true});
    const result = spawnSync(process.execPath, ["apps/desktop/local-workspace.mjs", "--data",join(root,"data"),
      "--base",join(root,"base"),"--output",out],{cwd:root,encoding:"utf8",windowsHide:true});
    assert.equal(result.status === 0,success,result.stderr);
    assert.equal(existsSync(out),success);
    return result.stdout;
  };
  const runtime = join(root,".cache/desktop-live/runtime");
  const page = () => readFileSync(join(runtime,"apps/web/.next/server/app/page.js"),"utf8");
  return {put,run,page,root,runtime};
}

test("cold build, reuse, update, failed update and recovery preserve dependencies",t=>{
  const {put,run,root,runtime,page} = example(t);
  assert.match(run(),/Workspace ready/);
  assert.equal(page(),"first");
  assert.match(run(),/Current workspace build/);
  put("apps/web/src/index.ts","second");
  assert.match(run(),/Workspace ready/);
  assert.equal(page(),"second");
  assert.equal(realpathSync(join(runtime, "node_modules/@demo/one")),join(runtime,"packages/example"));
  assert.ok(existsSync(join(root,"apps/api/node_modules/probe.txt")));
  put("apps/web/src/index.ts","broken");
  put("scripts/seed-dtc-growth-demo.mjs","throw Error('test failure')");
  run(false);
  assert.equal(page(),"second");
  put("scripts/seed-dtc-growth-demo.mjs","import fs from 'node:fs';fs.mkdirSync('storage/fixtures',{recursive:true});fs.writeFileSync('storage/fixtures/dtc-growth-demo.sqlite','test');");
  put("apps/web/src/index.ts","fixed");
  run();
  assert.equal(page(),"fixed");
  rmSync(join(runtime,"apps/web/.next/BUILD_ID"));
  assert.match(run(),/Workspace ready/);
  assert.ok(existsSync(join(root,"apps/api/node_modules/probe.txt")));
});

test("feature changes are detected and conflicts never point the shell to stale output", t=>{
  const {put,run,root,page} = example(t);
  const name="apps/web/src/index.ts";
  const layer="data/desktop-layer/";
  put(layer+"sources.json",JSON.stringify({feature:join(root,"feature"),paths:{[name]:{trackFeature:true}}}));
  put(layer+"primary/"+name,"first");
  put(layer+"feature/"+name,"feature");
  put(layer+"combined/"+name,"feature");
  put("feature/"+name,"feature");
  run();
  assert.equal(page(),"feature");
  put("feature/"+name,"updated");
  run();
  assert.equal(page(),"updated");
  put(name,"conflict");
  run(false);
  assert.equal(page(),"updated");
});
