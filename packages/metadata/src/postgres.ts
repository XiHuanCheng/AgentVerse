import { Pool, types } from "pg";
import type { SQLInputValue } from "node:sqlite";
import { MetadataDatabase, type Connection, type Driver, type SqlRow } from "./database.js";
import { MetadataStore } from "./index.js";
import { installPostgres, schemaName } from "./postgres-schema.js";

// Only repository-owned statement templates enter this adapter, never user SQL.
function statement(template: string) {
  let index = 0;
  if (/^BEGIN IMMEDIATE;?$/i.test(template.trim())) {
    return "BEGIN; SELECT pg_advisory_xact_lock(hashtext(current_schema()), 1)";
  }
  let sql = template.replace(/'([^']|'')*'|\?/g, (s) => (s === "?" ? "$" + ++index : s));
  if (/^\s*INSERT OR IGNORE INTO/i.test(sql)) {
    sql = sql.replace(/INSERT OR IGNORE INTO/i, "INSERT INTO") + " ON CONFLICT DO NOTHING";
  }
  return sql.replace(
    /json_extract\(([\w.]+), '\$\.([\w.]+)'\)/g,
    (_match, col, path) => "(" + col + "::jsonb #>> '{" + path.replaceAll(".", ",") + "}')"
  );
}
class PostgresDriver implements Driver {
  readonly dialect = "postgres";
  constructor(private readonly pool: Pool) {}
  async acquire(): Promise<Connection> {
    const client = await this.pool.connect();
    let broken = false;
    const onError = () => {
      broken = true;
    };
    client.on("error", onError);
    return {
      async execute(template: string, values: SQLInputValue[]) {
        if (broken) throw new Error("Metadata connection lost");
        const result = await client.query<SqlRow>(statement(template), values);
        return { rows: result.rows ?? [], changes: result.rowCount ?? 0 };
      },
      release(discard) {
        client.off("error", onError);
        client.release(discard || broken);
      }
    };
  }
  async close() {
    await this.pool.end();
  }
}

export async function createPostgresMetadataStore(url: string, secretMasterKey?: string, schema?: string) {
  const name = schemaName(schema);
  const endpoint = new URL(url);
  endpoint.searchParams.set(
    "options",
    (endpoint.searchParams.get("options") ?? "") + " -c search_path=" + name
  );
  const pool = new Pool({
    connectionString: endpoint.href,
    application_name: "agentverse-api",
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
    idle_in_transaction_session_timeout: 20000,
    types: {
      getTypeParser(oid, format) {
        if (oid === types.builtins.INT8 && format !== "binary")
          return (value: string) => {
            const n = Number(value);
            if (!Number.isSafeInteger(n)) throw new RangeError("Unsafe metadata integer");
            return n;
          };
        return types.getTypeParser(oid, format);
      }
    }
  });
  pool.on("error", () => console.warn("Discarding idle metadata connection"));
  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await installPostgres(client, name);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    return new MetadataStore(new MetadataDatabase(new PostgresDriver(pool)), secretMasterKey);
  } catch (error) {
    await pool.end();
    throw error;
  }
}
