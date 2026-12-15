import type { Client } from "pg";
import { posterSchema } from "./poster-schema.js";
import { openSqliteSnapshot } from "./index.js";

export function schemaName(value = "av_core") {
  if (!/^av_[a-z0-9_]{1,55}$/.test(value)) throw new Error("Invalid AgentVerse schema name");
  return value;
}

// The empty, fully migrated SQLite catalog is the baseline for both backends.
// No DDL or SQL from a user's source database is ever executed on PostgreSQL.
export function baseline() {
  const reference = openSqliteSnapshot(":memory:");
  try {
    const objects = reference
      .prepare(
        `
      SELECT name, type, sql FROM sqlite_master
      WHERE type IN ('table','index') AND sql IS NOT NULL ORDER BY rowid
    `
      )
      .all() as { name: string; type: string; sql: string }[];
    const statements: string[] = [];
    const tables = new Set<string>();
    const pending = objects.filter((o) => o.type === "table");
    while (pending.length) {
      const index = pending.findIndex((o) =>
        Array.from(o.sql.matchAll(/REFERENCES\s+(\w+)/gi)).every(
          ([, ref]) => ref === o.name || tables.has(ref!)
        )
      );
      if (index < 0) throw new Error("Unresolved metadata FK dependency");
      const table = pending.splice(index, 1)[0]!;
      tables.add(table.name);
      statements.push(
        table.sql
          .replace(/\bINTEGER\b/g, "BIGINT")
          .replace(/\bREAL\b/g, "DOUBLE PRECISION")
          .replace(/REFERENCES\s+\w+\s*\([^)]+\)/gi, "$& DEFERRABLE INITIALLY IMMEDIATE")
          .replace(
            /CREATE TABLE (protocol_state_snapshots|protocol_event_journal)\s*\(/i,
            "$& rowid BIGSERIAL,"
          )
      );
    }
    statements.push(...objects.filter((o) => o.type === "index").map((o) => o.sql));
    statements.push(`
      CREATE TABLE knowledge_documents (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), collection_id TEXT NOT NULL,
        filename TEXT NOT NULL, file_asset_ref_id TEXT, mime_type TEXT NOT NULL,
        status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_knowledge_documents_scope ON knowledge_documents(user_id, collection_id, created_at DESC);
      CREATE TABLE knowledge_chunks (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), collection_id TEXT NOT NULL,
        document_id TEXT NOT NULL REFERENCES knowledge_documents(id), filename TEXT NOT NULL,
        chunk_index INTEGER NOT NULL, content TEXT NOT NULL
      );
      CREATE INDEX idx_knowledge_text ON knowledge_chunks USING gin(to_tsvector('simple', content));
      CREATE INDEX idx_knowledge_scope ON knowledge_chunks(user_id, collection_id, document_id, chunk_index)
    `);
    tables.add("knowledge_documents");
    tables.add("knowledge_chunks");
    tables.add("knowledge_embeddings");
    statements.push(posterSchema);
    const migrations = reference
      .prepare("SELECT id,description,applied_at FROM schema_migrations ORDER BY id")
      .all();
    return { tables, ddl: statements.join(";\n"), migrations };
  } finally {
    reference.close();
  }
}

// Caller owns the transaction. Concurrent bootstraps serialize before discovering
// the schema. Never mark an older installation current just because it exists.
export async function installPostgres(client: Pick<Client, "query">, schema: string, fresh = false) {
  const name = schemaName(schema);
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [name]);
  const exists = (await client.query("SELECT 1 FROM pg_namespace WHERE nspname=$1", [name])).rowCount;
  if (fresh && exists) throw new Error("Target schema already exists. Choose an unused schema.");
  const spec = baseline();
  if (!exists) await client.query("CREATE SCHEMA " + name);
  await client.query("SET search_path TO " + name);
  if (!exists) {
    await client.query(spec.ddl);
    if (!fresh)
      for (const row of spec.migrations) {
        await client.query("INSERT INTO schema_migrations VALUES ($1,$2,$3)", [
          row.id,
          row.description,
          row.applied_at
        ]);
      }
  } else {
    const current = (await client.query("SELECT id FROM schema_migrations ORDER BY id")).rows;
    if (JSON.stringify(current.map((r) => r.id)) !== JSON.stringify(spec.migrations.map((r) => r.id))) {
      throw new Error("Metadata schema version mismatch. Restore or migrate before starting.");
    }
  }
  // Early installations did not have the embeddings table. The schema lock above
  // also protects upgrades during concurrent API starts.
  const embeddings = exists && (await client.query("SELECT to_regclass('knowledge_embeddings') AS name")).rows[0].name;
  if (!embeddings) {
    await client.query(`
      CREATE TABLE knowledge_embeddings (
        chunk_id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
        collection_id TEXT NOT NULL, document_id TEXT NOT NULL, filename TEXT NOT NULL,
        content TEXT NOT NULL, vector_json TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE INDEX idx_knowledge_embeddings_scope ON knowledge_embeddings(user_id, collection_id)
    `);
  }
  return spec.tables;
}
