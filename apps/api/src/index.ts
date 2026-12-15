import { config as loadDotenv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { loadApiConfig } from "./config.js";
import { createServer } from "./server.js";
import { startTracing } from "./telemetry.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
loadDotenv({ path: resolve(repoRoot, ".env") });

const config = loadApiConfig();
const traces = await startTracing();
const server = await createServer();

function stop() {
  const timeout = setTimeout(() => process.exit(1), 25_000).unref();
  server.close(async () => {
    await traces?.shutdown();
    clearTimeout(timeout);
  });
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);

try {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  console.log(`Agent runtime server listening at http://${config.host}:${config.port}`);
} catch (error) {
  console.error(error);
  process.exit(1);
}
