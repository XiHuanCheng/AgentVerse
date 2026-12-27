import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { schemaName } from "@datafoundry/metadata";
import type { AmazonSample, AmazonSite } from "@datafoundry/contracts/amazon";
import type { Owner } from "./store.js";

type Filter = { site: AmazonSite | null; q: string; offset: number };
const pageSize = 20;

// A batch is an immutable observation, not a mutable catalog entry. The same ASIN
// at two different times can have different prices, ratings and review excerpts.
function snapshot(rows: AmazonSample[]) {
  const sorted = [...rows].sort((a, b) => a.asin.localeCompare(b.asin));
  const fields = [...new Set(rows.flatMap(row => Object.keys(row)))].sort();
  return {
    id: randomUUID(),
    site: rows[0]!.site,
    fingerprint: createHash("sha256").update(JSON.stringify(sorted, fields)).digest("hex"),
    captured: new Date(Math.max(...rows.map(row => Date.parse(row.capturedAt)))).toISOString(),
    title: rows[0]!.title,
    searchable: rows.map(row => row.asin + "\n" + row.title).join("\n"),
    reviewed: rows.filter(row => row.positive.length || row.negative.length).length,
    items: rows
  };
}

export class AmazonCollections {
  private readonly pool: Pool;
  private readonly schema: string;
  private setup?: Promise<void> | undefined;

  constructor(url: string, namespace?: string) {
    // Do not pre-create the metadata schema: it may still be a SQLite deployment.
    // This identifier is restricted to the repository's safe schema alphabet.
    this.schema = schemaName(namespace) + "_amz";
    this.pool = new Pool({
      connectionString: url, application_name: "agentverse-amazon", max: 4,
      connectionTimeoutMillis: 4000, statement_timeout: 8000, idle_in_transaction_session_timeout: 10000
    });
    this.pool.on("error", () => console.warn("Amazon collection database connection lost"));
  }

  private async install() {
    const db = await this.pool.connect();
    try {
      await db.query("BEGIN");
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [this.schema]);
      await db.query(`CREATE SCHEMA IF NOT EXISTS ${this.schema}`);
      await db.query(
        `CREATE TABLE IF NOT EXISTS ${this.schema}.amazon_collections (
          id uuid PRIMARY KEY,
          workspace_id text NOT NULL,
          user_id text NOT NULL,
          site text NOT NULL CHECK (site IN ('US','JP')),
          fingerprint text NOT NULL,
          captured_at timestamptz NOT NULL,
          saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
          title text NOT NULL,
          searchable text NOT NULL,
          reviewed integer NOT NULL,
          items jsonb NOT NULL CHECK (jsonb_array_length(items) BETWEEN 1 AND 100),
          UNIQUE (workspace_id, user_id, site, fingerprint)
        )`);
      await db.query(`CREATE INDEX IF NOT EXISTS amazon_collections_owner_time
        ON ${this.schema}.amazon_collections (workspace_id, user_id, saved_at DESC, id DESC)`);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      db.release();
    }
  }

  private ready() {
    return this.setup ??= this.install().catch(error => {
      this.setup = undefined;
      throw error;
    });
  }

  async save(owner: Owner, samples: AmazonSample[]) {
    const batches = (["JP", "US"] as const).map(site => samples.filter(row => row.site === site))
      .filter(rows => rows.length).map(snapshot);
    await this.ready();
    // Single statement for both marketplaces. A duplicate or simultaneous retry
    // cannot move an older batch ahead of a newer observation.
    const result = await this.pool.query(
      `INSERT INTO ${this.schema}.amazon_collections
        (workspace_id,user_id,id,site,fingerprint,captured_at,title,searchable,reviewed,items)
       SELECT $1, $2, id, site, fingerprint, captured, title, searchable, reviewed, items
       FROM jsonb_to_recordset($3::jsonb) AS b(id uuid, site text, fingerprint text, captured timestamptz,
         title text, searchable text, reviewed integer, items jsonb)
       ON CONFLICT (workspace_id,user_id,site,fingerprint) DO NOTHING`,
      [owner.workspaceId, owner.userId, JSON.stringify(batches)]
    );
    return { saved: samples.length, created: result.rowCount ?? 0 };
  }

  async list(owner: Owner, filter: Filter) {
    await this.ready();
    const result = await this.pool.query(
      `SELECT id, site,
              CASE WHEN $4::text = '' THEN title ELSE (
                SELECT (product->>'asin') || ' · ' || (product->>'title')
                FROM jsonb_array_elements(items) AS product
                WHERE strpos(lower(product->>'title'), lower($4)) > 0
                   OR strpos(lower(product->>'asin'), lower($4)) > 0
                LIMIT 1
              ) END AS title,
              jsonb_array_length(items) AS count, reviewed AS "withReviews",
              captured_at AS "capturedAt", saved_at AS "savedAt"
       FROM ${this.schema}.amazon_collections
       WHERE workspace_id=$1 AND user_id=$2 AND ($3::text IS NULL OR site=$3)
         AND ($4::text='' OR strpos(lower(searchable),lower($4)) > 0)
       ORDER BY saved_at DESC, id DESC LIMIT $5 OFFSET $6`,
      [owner.workspaceId, owner.userId, filter.site, filter.q, pageSize + 1, filter.offset]
    );
    return { batches: result.rows.slice(0, pageSize), hasMore: result.rows.length > pageSize };
  }

  async read(owner: Owner, id: string) {
    await this.ready();
    const { rows } = await this.pool.query<{ items: AmazonSample[] }>(
      `SELECT items FROM ${this.schema}.amazon_collections WHERE workspace_id=$1 AND user_id=$2 AND id=$3`,
      [owner.workspaceId, owner.userId, id]
    );
    return rows[0] && { version: 1, items: rows[0].items };
  }

  close() {
    return this.pool.end();
  }
}
