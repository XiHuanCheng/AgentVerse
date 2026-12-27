import { execFile } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";

const execute = promisify(execFile);
const inSource = import.meta.url.endsWith(".ts");
const cli = fileURLToPath(new URL(inSource ? "./data-command-cli.ts" : "./data-command-cli.js", import.meta.url));
const permission = process.allowedNodeEnvironmentFlags.has("--permission") ? "--permission" : "--experimental-permission";
const usage = "compare <priorOrders> <priorClicks> <currentOrders> <currentClicks> (integer counts, clicks > 0) "
  + "or change <prior> <current> (signed decimals). Use plain numbers without separators.";

// Never pass a command string, path, shell flag, program name or environment from the model.
function parseDataCommand(command: string): string[] | undefined {
  const [operation, ...args] = command.trim().split(/[ \t]+/);
  if (operation === "compare" && args.length === 4 && args.every(arg => /^\d{1,12}$/.test(arg))
    && Number(args[1]) > 0 && Number(args[3]) > 0) {
    return [operation, ...args];
  }
  if (operation === "change" && args.length === 2 && args.every(arg => /^[+-]?\d{1,12}(?:\.\d{1,6})?$/.test(arg))) {
    return [operation, ...args];
  }
  return undefined;
}

export async function runDataCommand(command: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (process.env.WORKSPACE_COMMAND_ENABLED === "false") throw new Error("COMMAND_DISABLED");
  const argv = command.length <= 128 ? parseDataCommand(command) : undefined;
  if (!argv) return { ok: false, error: usage };
  try {
    const { stdout } = await execute(process.execPath, [
      permission, `--allow-fs-read=${cli}`,
      ...(inSource ? ["--experimental-strip-types"] : []),
      cli, ...argv
    ], {
      cwd: dirname(cli),
      env: {},
      shell: false,
      windowsHide: true,
      timeout: 5000,
      maxBuffer: 8192,
      encoding: "utf8",
      ...(signal ? { signal } : {})
    });
    return { ok: true, command: argv.join(" "), ...JSON.parse(stdout) as Record<string, number> };
  } catch {
    signal?.throwIfAborted();
    throw new Error("DATA_COMMAND_FAILED");
  }
}

export const createDataCommandTools = (signal?: AbortSignal) => process.env.WORKSPACE_COMMAND_ENABLED === "false"
  ? {}
  : {
      run_data_command: createTool({
        id: "run_data_command",
        description: "Run the local numeric CLI on already queried totals. " + usage
          + " compare separates observed order changes from estimated traffic and conversion effects. No shell or data access.",
        inputSchema: z.object({ command: z.string().min(1).max(128) }).strict(),
        execute: ({ command }) => runDataCommand(command, signal)
      })
    };
