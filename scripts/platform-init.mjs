import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const key = () => randomBytes(32).toString("hex");
const path = fileURLToPath(new URL("../.env", import.meta.url));
const local = [
  "# AgentVerse local Compose only. Keep these keys across restarts.",
  "AV_PG_PASSWORD=" + key(),
  "AV_REDIS_PASSWORD=" + key(),
  "AV_WORKER_TOKEN=" + key(),
  "AUTH_SESSION_SECRET=" + key(),
  "SECRET_MASTER_KEY=" + key(),
  "AUTH_PUBLIC_BASE_URL=http://127.0.0.1:3000",
  "AUTH_REGISTRATION_MODE=open",
  "AUTH_EMAIL_DELIVERY=test",
  "PY_API_ENABLED=0",
  ""
].join("\n");
try {
  writeFileSync(path, local, { flag: "wx", mode: 0o600 });
  console.log("Local Compose settings created. Back up .env privately before storing data.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log("Existing .env preserved. Check the Compose variables in .env.example.");
}
