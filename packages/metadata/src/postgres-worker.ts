import { parentPort } from "node:worker_threads";
import type { MessagePort } from "node:worker_threads";
import { Client, types } from "pg";
import { installPostgres } from "./postgres-schema.js";

types.setTypeParser(types.builtins.INT8, (value) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError("Unsafe metadata integer");
  return n;
});

let client: Client;
let disconnected = false;
const channel = parentPort!;
channel.on(
  "message",
  async ({
    port,
    flag,
    config,
    sql,
    values,
    close
  }: {
    port: MessagePort;
    flag?: SharedArrayBuffer;
    config?: { url: string; schema: string };
    sql: string;
    values: unknown[];
    close?: boolean;
  }) => {
    try {
      if (config) {
        client = new Client({
          connectionString: config.url,
          connectionTimeoutMillis: 5000,
          statement_timeout: 15000,
          idle_in_transaction_session_timeout: 20000,
          application_name: "agentverse-api"
        });
        client.on("error", () => {
          disconnected = true;
        });
        await client.connect();
        await client.query("BEGIN");
        await installPostgres(client, config.schema);
        await client.query("COMMIT");
        port.postMessage({});
      } else if (close) {
        await client.end();
        port.postMessage({});
        channel.close();
      } else {
        if (disconnected) throw new Error("Metadata connection lost");
        const result = await client.query(sql, values);
        port.postMessage({ rows: result.rows ?? [], changes: result.rowCount ?? 0 });
      }
    } catch (err) {
      const error = err as Error & { code?: string };
      port.postMessage({ error: error.message, code: error.code });
    } finally {
      port.close();
      if (flag) {
        const state = new Int32Array(flag);
        Atomics.store(state, 0, 1);
        Atomics.notify(state, 0);
      }
    }
  }
);
