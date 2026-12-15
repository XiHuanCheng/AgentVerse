// Offline migration from a frozen storage directory. Usage in docs/zh/architecture/platform.md.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { cp, mkdir, realpath, lstat, readdir } from "node:fs/promises";
import { isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { Client } from "pg";
import { createMetadataStore, installPostgres, schemaName } from "@datafoundry/metadata";

const digest = () => createHash("sha256");
async function sha(file) {
  const hash = digest();
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function inventory(root, name = "", files = new Map()) {
  for (const entry of await readdir(join(root, name), { withFileTypes: true })) {
    const path = join(name, entry.name);
    if (entry.isDirectory()) await inventory(root, path, files);
    else if (entry.isFile()) files.set(path, await sha(join(root, path)));
    else throw new Error("Unexpected link or special file in snapshot: " + path);
  }
  return files;
}

async function checkSnapshot(source, target, verify) {
  const files = await inventory(source);
  if (!files.has(join("metadata", "workbench.sqlite"))) throw new Error("Missing metadata/workbench.sqlite");
  if (!verify) {
    const dest = join(await realpath(resolve(target, "..")), relative(resolve(target, ".."), target));
    const rel = relative(source, dest);
    if (!rel || (!isAbsolute(rel) && !rel.startsWith(".." + sep))) throw new Error("Target inside source");
    await mkdir(target, { mode: 0o700 }); // exclusive, never reuse an existing snapshot
    for (const entry of await readdir(source)) {
      await cp(join(source, entry), join(target, entry), {
        recursive: true,
        force: false,
        errorOnExist: true
      });
    }
  }
  const copy = await inventory(target);
  for (const [name, hash] of files) {
    // The destination metadata may have been upgraded on the first pass.
    if (verify && name.startsWith(join("metadata", "workbench.sqlite"))) continue;
    if (hash !== copy.get(name)) throw new Error("Content mismatch: " + name);
  }
  const mastra = join("mastra", "agent-state.sqlite");
  if (copy.has(mastra)) {
    const state = new DatabaseSync(join(target, mastra), { readOnly: true });
    try {
      if (state.prepare("PRAGMA quick_check").get().quick_check !== "ok")
        throw new Error("Invalid Mastra backup");
    } finally {
      state.close();
    }
  }
  return copy;
}

function fingerprint(row) {
  if (row.image instanceof Uint8Array) row.image = Buffer.from(row.image).toString("base64");
  return digest()
    .update(JSON.stringify(Object.entries(row).sort(([a], [b]) => a.localeCompare(b))))
    .digest("hex");
}
async function transfer(pg, db, table, files, mount, verify) {
  const found = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
  const expected = [];
  if (found)
    for (const record of db.prepare("SELECT * FROM " + table + " ORDER BY rowid").iterate()) {
      if (table === "file_assets") {
        const hash = record.sha256;
        const path = [hash.slice(0, 2), hash.slice(2, 4), hash];
        if (!/^[a-f0-9]{64}$/.test(hash) || files.get(join("files", ...path)) !== hash)
          throw new Error("Asset missing or corrupt: " + hash);
        record.storage_path = mount.startsWith("/")
          ? posix.join(mount, "files", ...path)
          : join(mount, "files", ...path);
      }
      if (table === "artifacts" && record.storage_path && !record.file_asset_ref_id) {
        throw new Error("Convert legacy path-only artifacts to file references before migration");
      }
      if (table === "knowledge_documents") record.file_asset_ref_id ??= null;
      if (table === "knowledge_chunks") record.chunk_index = Number(record.chunk_index);
      const names = Object.keys(record);
      if (names.some((n) => !/^\w+$/.test(n))) throw new Error("Invalid source column");
      if (!verify)
        await pg.query(
          "INSERT INTO " +
            table +
            " (" +
            names.map((n) => '"' + n + '"').join(",") +
            ") VALUES (" +
            names.map((_, i) => "$" + (i + 1)).join(",") +
            ")",
          Object.values(record)
        );
      expected.push(fingerprint(record));
    }
  const ordered = ["protocol_state_snapshots", "protocol_event_journal"].includes(table);
  const actual = [];
  await pg.query(
    "DECLARE rows_to_check CURSOR FOR SELECT * FROM " + table + (ordered ? " ORDER BY rowid" : "")
  );
  while (true) {
    const { rows } = await pg.query("FETCH 256 FROM rows_to_check");
    if (!rows.length) break;
    for (const row of rows) {
      if (ordered) delete row.rowid;
      actual.push(fingerprint(row));
    }
  }
  await pg.query("CLOSE rows_to_check");
  // seq is part of every event hash. Protocol snapshots use their implicit insertion order.
  if (!ordered) {
    expected.sort();
    actual.sort();
  }
  if (expected.length !== actual.length || expected.some((v, i) => actual[i] !== v))
    throw new Error("Row mismatch: " + table);
  return actual.length;
}

export async function migrate({ source, target, schema, mount, url, verify = false }) {
  if (!source || !target || !url || !schema)
    throw new Error("Supply --source, --target, --schema and AV_POSTGRES_URL");
  const name = schemaName(schema);
  source = await realpath(source);
  target = resolve(target);
  mount ??= target;
  if (!isAbsolute(mount) && !mount.startsWith("/")) throw new Error("Mount must be absolute");
  if (verify && (await lstat(target)).isSymbolicLink()) throw new Error("Invalid target");
  const files = await checkSnapshot(source, target, verify);
  const path = join(target, "metadata", "workbench.sqlite");
  const db = verify
    ? new DatabaseSync(path, { readOnly: true })
    : createMetadataStore({ database_path: path }).db;
  const pg = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  pg.setTypeParser(20, Number);
  try {
    if (
      db.prepare("PRAGMA quick_check").get().quick_check !== "ok" ||
      db.prepare("PRAGMA foreign_key_check").get()
    ) {
      throw new Error("Invalid source data or relationships");
    }
    if (db.prepare("SELECT 1 FROM runs WHERE status IN ('running','queued')").get()) {
      throw new Error("Drain active runs before migration");
    }
    await pg.connect();
    await pg.query(verify ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
    if (verify && !(await pg.query("SELECT 1 FROM pg_namespace WHERE nspname=$1", [name])).rowCount)
      throw new Error("Missing schema");
    const tables = await installPostgres(pg, name, !verify);
    if (!verify) await pg.query("SET CONSTRAINTS ALL DEFERRED");
    const counts = {};
    for (const table of tables) counts[table] = await transfer(pg, db, table, files, mount, verify);
    const posters = join("metadata", "posters.sqlite");
    if (files.has(posters)) {
      const jobs = new DatabaseSync(join(target, posters), { readOnly: true });
      try {
        if (jobs.prepare("SELECT 1 FROM av_poster_jobs WHERE status='running'").get())
          throw new Error("Drain active posters");
        counts.av_poster_jobs = await transfer(pg, jobs, "av_poster_jobs", files, mount, verify);
      } finally {
        jobs.close();
      }
    }
    await pg.query("COMMIT");
    return {
      schema: name,
      verified: true,
      files: files.size,
      mastra: files.has(join("mastra", "agent-state.sqlite")),
      counts
    };
  } catch (error) {
    await pg.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.close();
    await pg.end();
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      source: { type: "string" },
      target: { type: "string" },
      schema: { type: "string" },
      mount: { type: "string" },
      verify: { type: "boolean" }
    }
  });
  try {
    console.log(JSON.stringify(await migrate({ ...values, url: process.env.AV_POSTGRES_URL }), null, 2));
  } catch (e) {
    console.error("Migration stopped:", e.message);
    process.exitCode = 1;
  }
}
