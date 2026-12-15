import { MessageChannel, receiveMessageOnPort, Worker } from "node:worker_threads";
import type { SQLOutputValue, SQLInputValue } from "node:sqlite";
import { MetadataStore } from "./index.js";
import { schemaName } from "./postgres-schema.js";

type Row = Record<string, SQLOutputValue>;
type Reply = { rows: Row[]; changes: number; error?: string; code?: string };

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
function checked(reply: Reply) {
  if (reply.error) throw Object.assign(new Error(reply.error), { code: reply.code });
  return reply;
}

// Keep one transaction-bound pg client in an I/O thread. New async reads use
// messages directly. The bounded synchronous bridge is for existing SQLite-style
// repository calls only and never retries an ambiguous commit.
class PostgresConnection {
  readonly dialect = "postgres";
  private readonly worker = new Worker(new URL("./postgres-worker.js", import.meta.url), { execArgv: [] });
  private closed = false;

  constructor() {
    this.worker.on("error", () => {
      this.closed = true;
    });
    this.worker.unref();
  }
  async request(message: object) {
    if (this.closed) throw new Error("Metadata connection closed");
    const { port1, port2 } = new MessageChannel();
    const reply = await new Promise<Reply>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.terminate();
        port1.close();
        reject(new Error("Metadata request timed out"));
      }, 25000);
      port1.once("message", (data) => {
        clearTimeout(timeout);
        port1.close();
        resolve(data);
      });
      this.worker.postMessage({ ...message, port: port2 }, [port2]);
    });
    return checked(reply);
  }
  async allAsync(sql: string, values: SQLInputValue[]) {
    return (await this.request({ sql: statement(sql), values })).rows;
  }
  private sync(sql: string, values: SQLInputValue[] = [], close = false) {
    if (this.closed) throw new Error("Metadata connection closed");
    const { port1, port2 } = new MessageChannel();
    const flag = new SharedArrayBuffer(4);
    this.worker.postMessage({ sql, values, close, flag, port: port2 }, [port2]);
    Atomics.wait(new Int32Array(flag), 0, 0, 20000);
    const reply = receiveMessageOnPort(port1);
    port1.close();
    if (!reply) {
      this.terminate();
      throw new Error("Postgres timeout. Check transaction outcome before retrying.");
    }
    return checked(reply.message);
  }
  prepare(template: string) {
    const sql = statement(template);
    return {
      run: (...args: SQLInputValue[]) => this.sync(sql, args),
      all: (...args: SQLInputValue[]) => this.sync(sql, args).rows,
      get: (...args: SQLInputValue[]) => this.sync(sql, args).rows[0]
    };
  }
  exec(sql: string) {
    this.sync(statement(sql));
  }
  terminate() {
    this.closed = true;
    void this.worker.terminate();
  }
  close() {
    if (this.closed) return;
    try {
      this.sync("", [], true);
    } finally {
      this.terminate();
    }
  }
}

export async function createPostgresMetadataStore(url: string, secretMasterKey?: string, schema?: string) {
  const name = schemaName(schema);
  const db = new PostgresConnection();
  try {
    await db.request({ config: { url, schema: name } });
    return new MetadataStore(db, secretMasterKey);
  } catch (error) {
    db.terminate();
    throw error;
  }
}
