import { parentPort, workerData } from "node:worker_threads";
import type { SQLInputValue } from "node:sqlite";
import { openSqliteSnapshot } from "./index.js";
import type { QueryMode } from "./database.js";

const channel = parentPort!;
const db = openSqliteSnapshot(workerData.path, workerData.schema);
channel.on(
  "message",
  ({
    id,
    sql,
    values,
    mode
  }: {
    id: number;
    sql: string;
    values: SQLInputValue[];
    mode: QueryMode | "close";
  }) => {
    try {
      if (mode === "close") {
        db.close();
        channel.postMessage({ id });
        channel.close();
        return;
      }
      if (mode === "exec") {
        db.exec(sql);
        channel.postMessage({ id, rows: [], changes: 0 });
        return;
      }
      const statement = db.prepare(sql);
      if (mode === "run") {
        channel.postMessage({ id, rows: [], changes: statement.run(...values).changes });
      } else if (mode === "get") {
        const row = statement.get(...values);
        channel.postMessage({ id, rows: row ? [row] : [], changes: 0 });
      } else {
        channel.postMessage({ id, rows: statement.all(...values), changes: 0 });
      }
    } catch (error) {
      const cause = error as Error & { code?: string };
      channel.postMessage({ id, error: cause.message, code: cause.code });
    }
  }
);
channel.postMessage({ id: 0 });
