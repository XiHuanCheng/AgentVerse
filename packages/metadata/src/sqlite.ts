import { Worker } from "node:worker_threads";
import type { QueryMode, QueryResult, Connection, Driver } from "./database.js";
import type { SQLInputValue } from "node:sqlite";

// SQLite's synchronous driver, including lock waits and migrations, runs off
// the request thread. Reserve the whole connection until a transaction ends.
export class SqliteDriver implements Driver {
  readonly dialect = "sqlite";
  private readonly worker: Worker;
  private serial = 0;
  private readonly pending = new Map<
    number,
    { resolve: (reply: QueryResult) => void; reject: (error: Error) => void }
  >();
  private tail = Promise.resolve();
  private failure?: Error;
  readonly ready: Promise<unknown>;

  constructor(path: string, schema: "metadata" | "posters" = "metadata") {
    const url = new URL(
      import.meta.url.endsWith(".ts") ? "../dist/sqlite-worker.js" : "./sqlite-worker.js",
      import.meta.url
    );
    this.worker = new Worker(url, { workerData: { path, schema }, execArgv: [] });
    this.ready = new Promise<QueryResult>((resolve, reject) => this.pending.set(0, { resolve, reject }));
    this.worker.on("message", (reply: QueryResult & { id: number; error?: string; code?: string }) => {
      const callback = this.pending.get(reply.id);
      if (!callback) return;
      this.pending.delete(reply.id);
      if (!this.pending.size) this.worker.unref();
      if (reply.error) callback.reject(Object.assign(new Error(reply.error), { code: reply.code }));
      else callback.resolve(reply);
    });
    this.worker.on("error", (error) => this.fail(error as Error));
    this.worker.on("exit", () => this.fail(new Error("SQLite worker closed")));
  }

  private fail(error: Error) {
    this.failure ??= error;
    for (const waiter of this.pending.values()) waiter.reject(error);
    this.pending.clear();
  }

  private request(mode: QueryMode | "close", sql: string, values: SQLInputValue[]) {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise<QueryResult>((resolve, reject) => {
      const id = ++this.serial;
      this.worker.ref();
      this.pending.set(id, { resolve, reject });
      try {
        this.worker.postMessage({ id, mode, sql, values });
      } catch (error) {
        this.pending.delete(id);
        if (!this.pending.size) this.worker.unref();
        reject(error);
      }
    });
  }

  async acquire(): Promise<Connection> {
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    return {
      execute: (sql, values, mode) => this.request(mode, sql, values),
      release: (discard) => {
        if (discard) this.fail(new Error("SQLite transaction could not roll back"));
        release();
      }
    };
  }

  async close() {
    await this.tail;
    try {
      if (!this.failure) await this.request("close", "", []);
    } finally {
      await this.worker.terminate();
    }
  }
}
