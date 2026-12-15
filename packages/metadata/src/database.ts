import { AsyncLocalStorage } from "node:async_hooks";
import type { SQLInputValue, SQLOutputValue } from "node:sqlite";

export type SqlRow = Record<string, SQLOutputValue>;
export type QueryMode = "get" | "all" | "run" | "exec";
export type QueryResult = { rows: SqlRow[]; changes: number | bigint };
export interface Connection {
  execute(sql: string, values: SQLInputValue[], mode: QueryMode): Promise<QueryResult>;
  release(discard?: boolean): void;
}
export interface Driver {
  readonly dialect: "postgres" | "sqlite";
  acquire(): Promise<Connection>;
  close(): Promise<void>;
}

type Scope = { connection: Connection; active: boolean; failed: boolean };

// Each transaction borrows exactly one connection. AsyncLocalStorage propagates
// ownership through nested repositories, without leaking it to concurrent requests.
export class MetadataDatabase {
  private readonly scope = new AsyncLocalStorage<Scope>();
  private closing?: Promise<void>;

  constructor(private readonly driver: Driver) {}
  get dialect() {
    return this.driver.dialect;
  }

  private async execute(sql: string, values: SQLInputValue[], mode: QueryMode) {
    const scope = this.scope.getStore();
    if (scope) {
      if (!scope.active || scope.failed) throw new Error("METADATA_TRANSACTION_CLOSED");
      try {
        return await scope.connection.execute(sql, values, mode);
      } catch (error) {
        scope.failed = true;
        throw error;
      }
    }
    if (this.closing) throw new Error("METADATA_CLOSED");
    const connection = await this.driver.acquire();
    try {
      return await connection.execute(sql, values, mode);
    } finally {
      connection.release();
    }
  }

  prepare(sql: string) {
    return {
      get: async (...values: SQLInputValue[]) => (await this.execute(sql, values, "get")).rows[0],
      all: async (...values: SQLInputValue[]) => (await this.execute(sql, values, "all")).rows,
      run: async (...values: SQLInputValue[]) => ({
        changes: (await this.execute(sql, values, "run")).changes
      })
    };
  }

  async exec(sql: string): Promise<void> {
    if (/^\s*(BEGIN|START TRANSACTION|COMMIT|ROLLBACK)\b/i.test(sql)) {
      throw new Error("Use db.transaction() to keep the transaction on one connection");
    }
    await this.execute(sql, [], "exec");
  }

  async transaction<T>(operation: () => T | Promise<T>): Promise<T> {
    const outer = this.scope.getStore();
    if (outer) {
      if (!outer.active || outer.failed) throw new Error("METADATA_TRANSACTION_CLOSED");
      try {
        return await operation();
      } catch (error) {
        outer.failed = true;
        throw error;
      }
    }
    if (this.closing) throw new Error("METADATA_CLOSED");
    const connection = await this.driver.acquire();
    const state: Scope = { connection, active: true, failed: false };
    let discard = false;
    try {
      await connection.execute("BEGIN IMMEDIATE", [], "exec");
      const value = await this.scope.run(state, operation);
      state.active = false;
      if (state.failed) throw new Error("METADATA_TRANSACTION_ABORTED");
      await connection.execute("COMMIT", [], "exec");
      return value;
    } catch (error) {
      state.active = false;
      try {
        await connection.execute("ROLLBACK", [], "exec");
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      connection.release(discard);
    }
  }

  close() {
    if (this.scope.getStore()?.active) return Promise.reject(new Error("Cannot close an active transaction"));
    return (this.closing ??= this.driver.close());
  }
}
