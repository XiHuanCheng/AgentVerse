import { posterSchema, schemaName } from "@datafoundry/metadata";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import type { MarketingJob } from "@datafoundry/contracts";

export type Owner = { userId: string; workspaceId: string };
type Row = {
  id: string;
  status: MarketingJob["status"];
  draft: string;
  created_at: string;
  attempt: number;
  reviewed: number;
  artifact_id: string | null;
  failure: string | null;
  claim_token: string;
  image?: Uint8Array;
  history: string;
};
type Bind = string | number | Buffer;
const fields = "id,status,draft,created_at,attempt,reviewed,artifact_id,failure,history";
const logEntry = (event: string) => JSON.stringify({ event, at: new Date().toISOString() }) + "\n";
const scope = "workspace_id=? AND user_id=?";
const serialize = (row: Row): MarketingJob => ({
  jobId: row.id,
  status: row.status,
  draft: JSON.parse(row.draft),
  createdAt: row.created_at,
  attempt: row.attempt,
  reviewed: Boolean(row.reviewed),
  history: row.history
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line)),
  ...(row.artifact_id
    ? { artifactId: row.artifact_id, artifactUrl: "/api/v1/marketing/jobs/" + row.id + "/artifact" }
    : {}),
  ...(row.failure ? { error: row.failure } : {})
});

// One row is the durable queue entry and publication record. The winning update
// commits both the image and its immutable version; no filesystem/DB race.
export class PosterStore {
  private readonly sqlite?: DatabaseSync;
  private readonly pg?: Pool;
  private readonly now: string;

  constructor(
    config: { url?: string; filename: string },
    readonly leaseMs = 30_000
  ) {
    if (config.url) {
      const url = new URL(config.url);
      url.searchParams.set("options", "-c search_path=" + schemaName(process.env.AV_PG_SCHEMA));
      this.pg = new Pool({
        connectionString: url.href,
        max: 6,
        connectionTimeoutMillis: 5000,
        statement_timeout: 15000
      });
      this.pg.on("error", () => console.error("Marketing database connection lost"));
      this.now = "(EXTRACT(EPOCH FROM clock_timestamp())*1000)::bigint";
    } else {
      const filename = resolve(config.filename);
      mkdirSync(dirname(filename), { recursive: true });
      this.sqlite = new DatabaseSync(filename);
      this.sqlite.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
      this.sqlite.exec(posterSchema);
      this.now = "CAST(unixepoch('subsec')*1000 AS INTEGER)";
    }
  }

  private async rows(sql: string, args: Bind[]): Promise<Row[]> {
    if (this.pg) {
      let n = 0;
      return (
        await this.pg.query<Row>(
          sql.replace(/\?/g, () => "$" + ++n),
          args
        )
      ).rows;
    }
    return this.sqlite!.prepare(sql).all(...args) as Row[];
  }

  async list(owner: Owner) {
    return (
      await this.rows(
        `SELECT ${fields} FROM av_poster_jobs WHERE ${scope}
      ORDER BY created_at DESC,id DESC LIMIT 50`,
        [owner.workspaceId, owner.userId]
      )
    ).map(serialize);
  }

  async create(owner: Owner, key: string, draft: object): Promise<MarketingJob | undefined> {
    const encoded = JSON.stringify(draft);
    const [row] = await this.rows(
      `INSERT INTO av_poster_jobs
      (id,workspace_id,user_id,request_key,draft,created_at,status) VALUES(?,?,?,?,?,?,'queued')
      ON CONFLICT(workspace_id,user_id,request_key) DO UPDATE SET request_key=excluded.request_key
      WHERE av_poster_jobs.draft=excluded.draft RETURNING ${fields}`,
      [randomUUID(), owner.workspaceId, owner.userId, key, encoded, new Date().toISOString()]
    );
    return row && serialize(row);
  }

  async get(owner: Owner, id: string) {
    const [row] = await this.rows(`SELECT ${fields} FROM av_poster_jobs WHERE ${scope} AND id=?`, [
      owner.workspaceId,
      owner.userId,
      id
    ]);
    return row && serialize(row);
  }

  async artifact(owner: Owner, id: string) {
    const [row] = await this.rows(
      `SELECT image FROM av_poster_jobs WHERE ${scope} AND id=? AND status='completed'`,
      [owner.workspaceId, owner.userId, id]
    );
    return row?.image && Buffer.from(row.image);
  }

  async act(owner: Owner, id: string, action: "cancel" | "retry" | "review", version: string) {
    const update = {
      review:
        "history=history || CASE WHEN reviewed=0 THEN ? ELSE '' END,reviewed=1 WHERE status='completed' AND artifact_id=?",
      retry: "history=history || ?,status='queued',failure=NULL WHERE status='failed'",
      cancel:
        "history=history || CASE WHEN status='canceled' THEN '' ELSE ? END,status='canceled',worker=NULL,claim_token=NULL,lease_until=NULL WHERE status IN ('queued','running','canceled')"
    }[action];
    const [row] = await this.rows(
      `UPDATE av_poster_jobs SET ${update} AND ${scope} AND id=? RETURNING ${fields}`,
      [logEntry(action), ...(action === "review" ? [version] : []), owner.workspaceId, owner.userId, id]
    );
    return row && serialize(row);
  }

  async claim(worker: string) {
    const [row] = await this.rows(
      `UPDATE av_poster_jobs
      SET history=history || CASE WHEN status='running' THEN ? ELSE ? END,
          worker=?,claim_token=?,lease_until=${this.now}+?,attempt=attempt+1,status='running'
      WHERE id=(SELECT id FROM av_poster_jobs WHERE status='queued'
        OR (status='running' AND lease_until<=${this.now})
        ORDER BY created_at,id LIMIT 1 ${this.pg ? "FOR UPDATE SKIP LOCKED" : ""})
      RETURNING id,draft,attempt,claim_token`,
      [logEntry("reclaimed"), logEntry("claimed"), worker, randomUUID(), this.leaseMs]
    );
    return row
      ? {
          jobId: row.id,
          draft: JSON.parse(row.draft),
          attempt: row.attempt,
          leaseToken: row.claim_token,
          leaseMs: this.leaseMs
        }
      : null;
  }

  async acknowledge(id: string, worker: string, token: string, outcome: Buffer | string | null) {
    const done = "history=history || ?,worker=NULL,claim_token=NULL,lease_until=NULL,";
    const set =
      outcome === null
        ? `lease_until=${this.now}+?`
        : done +
          (typeof outcome === "string"
            ? "status='failed',failure=?"
            : "status='completed',artifact_id=?,image=?");
    const values =
      outcome === null
        ? [this.leaseMs]
        : typeof outcome === "string"
          ? [logEntry("failed"), outcome]
          : [logEntry("completed"), randomUUID(), outcome];
    const result = await this.rows(
      `UPDATE av_poster_jobs SET ${set}
      WHERE id=? AND worker=? AND claim_token=? AND status='running' AND lease_until>${this.now} RETURNING id`,
      [...values, id, worker, token]
    );
    return result.length === 1;
  }

  async close() {
    this.sqlite?.close();
    await this.pg?.end();
  }
}
