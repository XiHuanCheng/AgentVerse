import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { createMetadataStore, createPostgresMetadataStore } from "../../packages/metadata/dist/index.js";

/** Each suite uses a separate database file or a disposable schema. Never inherit the application schema. */
export function runtimeTestStore({ databasePath, secretMasterKey, postgresUrl }) {
  const schema = "av_test_" + randomUUID().replaceAll("-", "");
  let created = false;
  return {
    async open() {
      if (!postgresUrl) {
        return await createMetadataStore({ database_path: databasePath, secret_master_key: secretMasterKey });
      }
      const connection = await createPostgresMetadataStore(postgresUrl, secretMasterKey, schema);
      created = true;
      return connection;
    },
    async cleanup() {
      if (!created || !postgresUrl || !/^av_test_[0-9a-f]{32}$/.test(schema)) return;
      const client = new Client({ connectionString: postgresUrl, connectionTimeoutMillis: 5000 });
      await client.connect();
      try {
        await client.query("DROP SCHEMA " + schema + " CASCADE");
        created = false;
      } finally {
        await client.end();
      }
    }
  };
}
