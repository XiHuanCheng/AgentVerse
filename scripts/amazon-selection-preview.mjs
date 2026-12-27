// Local, opt-in demo only. Production uses authenticated workspace models.
// Run from repo root with node --import tsx scripts/amazon-selection-preview.mjs
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { basename, join } from "node:path";
import { build } from "esbuild";
import { matchesModelRoute, ROUTE_MODELS } from "@datafoundry/contracts";
import { createModelProvider } from "@datafoundry/providers";
import { AmazonListingError, generateAmazonListing } from "../apps/api/src/amazon-listing.ts";
import { AmazonModelError, generateAmazonText } from "../apps/api/src/amazon-model.ts";
import { loadServerModelEnv } from "../apps/api/src/server-model-env.ts";
import { amazonCollectionRoute } from "../apps/api/src/modules/marketing/amazon-collection-route.ts";

const env = loadServerModelEnv();
function previewProvider(mode, key) {
  const { modelName, baseUrl } = ROUTE_MODELS[mode];
  return key?.trim() ? createModelProvider({
    LLM_PROVIDER: "openai-compatible", LLM_MODEL: modelName, LLM_BASE_URL: baseUrl, LLM_API_KEY: key.trim()
  }) : undefined;
}
const providers = {
  advanced: previewProvider("advanced", process.env.ARK_API_KEY),
  standard: previewProvider("standard", process.env.ZHIPU_API_KEY?.trim() || process.env.ZHIPUAI_API_KEY),
  "standard-qwen": previewProvider("standard-qwen", process.env.DASHSCOPE_API_KEY),
  fast: env.LLM_API_KEY && matchesModelRoute("fast", env.LLM_MODEL ?? "", env.LLM_BASE_URL ?? "")
    ? createModelProvider(env, { reasoningEffort: "off" }) : undefined
};
const port = Number(process.env.AMAZON_PREVIEW_PORT ?? 48338);
const host = "127.0.0.1:" + port;
const app = await build({
  stdin: {
    contents: 'import "tailwindcss/preflight.css";import {createRoot} from "react-dom/client";' +
      'import {Marketing} from "./apps/web/src/features/marketing/Marketing";' +
      'createRoot(document.getElementById("app")).render(<Marketing scopeKey="amazon-model-preview" locale="zh-CN"/>);',
    loader: "tsx", resolveDir: process.cwd(),
  },
  bundle: true, jsx: "automatic", minify: true, write: false, target: "chrome116", outdir: "preview", entryNames: "entry",
  define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_CONFIG_API_URL": '""' },
});
const files = new Map(app.outputFiles.map(file => ["/" + basename(file.path), file.contents]));
files.set("/", '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>AgentVerse · 亚马逊 AI 选品</title><link rel="stylesheet" href="/entry.css"><link rel="icon" href="data:,">' +
  '<style>html,body,#app{height:100%;margin:0;font-family:"Microsoft YaHei",sans-serif}</style>' +
  '<div id="app"></div><script src="/entry.js"></script></html>');

async function generate(mode, instruction, data) {
  const provider = providers[mode];
  if (!provider?.model) {
    throw new AmazonModelError(503, "PROVIDER_CONFIG_MISSING", "本机未配置 " + ROUTE_MODELS[mode].label + "。");
  }
  return generateAmazonText(provider, mode, instruction, data);
}

let busy = false;
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  const end = (code, type, body) => res.writeHead(code, { "Content-Type": type }).end(body);
  const fail = (status, message, code = "INTERNAL_ERROR") =>
    end(status, "application/json", JSON.stringify({ success: false, error: { code, message } }));
  if (req.headers.host !== host) return fail(403, "仅限本机");
  const path = req.url.split("?")[0].split("/").filter(Boolean);
  if (path.slice(0, 4).join("/") === "api/v1/marketing/amazon-collections") {
    if ((req.method !== "GET" || req.headers.origin) && req.headers.origin !== "http://" + host) {
      return fail(403, "仅限本机预览页面");
    }
    // A fixed demo owner keeps preview data apart from signed-in workspaces.
    const result = await amazonCollectionRoute(req, path.slice(4), {
      userId: "local-preview", workspaceId: "amazon-model-preview"
    });
    return end(result.status, "application/json", JSON.stringify(result.body));
  }
  if (req.method === "GET") {
    if (files.has(req.url)) return end(200, req.url === "/" ? "text/html; charset=utf-8" :
      req.url.endsWith(".css") ? "text/css" : "text/javascript", files.get(req.url));
    if (/^\/marketing\/[\w-]+\.(webp|mp4|png|jpg)$/.test(req.url)) {
      try {
        const bytes = await readFile(join("apps/web/public", req.url));
        const ext = req.url.split(".").pop();
        return end(200, ext === "mp4" ? "video/mp4" : "image/" + ext, bytes);
      } catch { /* missing media */ }
    }
    return fail(404, "没有该资源");
  }
  if (req.method !== "POST" || req.url !== "/api/v1/marketing/amazon-listing" ||
      req.headers.origin !== "http://" + host || req.headers["content-type"]?.split(";")[0] !== "application/json") {
    return fail(403, "仅限本机预览页面");
  }
  if (busy) return fail(429, "正在生成另一个方案，请稍后重试。");
  busy = true;
  try {
    let bytes = 0;
    const chunks = [];
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 160 * 1024) return fail(413, "资料过长");
      chunks.push(chunk);
    }
    const result = await generateAmazonListing(JSON.parse(Buffer.concat(chunks).toString()), generate);
    end(200, "application/json", JSON.stringify({ success: true, data: result }));
  } catch (error) {
    if (error instanceof AmazonModelError || error instanceof AmazonListingError) fail(error.status, error.message, error.code);
    else fail(400, "请求解析失败。");
  } finally { busy = false; }
}).listen(port, "127.0.0.1", () => console.log("Amazon preview http://" + host + "/"));
