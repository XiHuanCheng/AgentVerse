import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadServerModelEnv } from "./server-model-env.js";

describe("WorkBuddy deployment model", () => {
  let root: string;
  let path: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "datalab-workbuddy-model-"));
    path = join(root, "models.json");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  const entry = {
    id: "deepseek-flash",
    url: "https://api.deepseek.com/v1/chat/completions",
    apiKey: "test-direct-key",
  };

  it("imports a documented alias with its key without mutating the service environment", () => {
    writeFileSync(path, JSON.stringify({ models: [{ ...entry, id: "nonmatching-model" }, entry] }));
    const env = Object.freeze({ WORKBUDDY_MODEL_CONFIG: path });
    expect(loadServerModelEnv(env)).toEqual({
      LLM_PROVIDER: "openai-compatible",
      LLM_BASE_URL: "https://api.deepseek.com/v1",
      LLM_MODEL: "deepseek-flash",
      LLM_API_KEY: "test-direct-key",
    });
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("resolves a whole-value environment reference and keeps the exact configured model", () => {
    writeFileSync(path, JSON.stringify({ models: [{
      id: "DeepSeek-V4.1-Flash-1017",
      url: "https://provider.example/gateway/openai/v1/chat/completions/",
      apiKey: "${TEST_DEEPSEEK_BYOK}",
    }] }));
    expect(loadServerModelEnv({ WORKBUDDY_MODEL_CONFIG: path, TEST_DEEPSEEK_BYOK: "test-env-key" })).toEqual({
      LLM_PROVIDER: "openai-compatible",
      LLM_BASE_URL: "https://provider.example/gateway/openai/v1",
      LLM_MODEL: "DeepSeek-V4.1-Flash-1017",
      LLM_API_KEY: "test-env-key",
    });
  });

  it("supports the desktop WorkBuddy top-level model array", () => {
    writeFileSync(path, JSON.stringify([entry]));
    expect(loadServerModelEnv({ WORKBUDDY_MODEL_CONFIG: path }).LLM_API_KEY).toBe(entry.apiKey);
  });

  it("uses explicit LLM credentials ahead of a file without inspecting the file", () => {
    const deployment = {
      LLM_PROVIDER: "openai-compatible", LLM_BASE_URL: "https://deployment.example/v1",
      LLM_MODEL: "deployment-model", LLM_API_KEY: "test-deployment-key",
    };
    expect(loadServerModelEnv({ ...deployment, WORKBUDDY_MODEL_CONFIG: path })).toEqual(deployment);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each([
    { ...entry, id: "deepseek-flash-preview" },
    { ...entry, url: "http://api.deepseek.com/v1/chat/completions" },
    { ...entry, url: "https://api.deepseek.com/v1" },
    { ...entry, url: "https://user:secret@api.deepseek.com/v1/chat/completions" },
    { ...entry, url: "https://api.deepseek.com/v1/chat/completions?api_key=secret" },
    { ...entry, apiKey: "${UNCONFIGURED_KEY}" },
  ])("rejects an incompatible or unresolved model entry %#", (invalidEntry) => {
    writeFileSync(path, JSON.stringify({ models: [invalidEntry] }));
    expect(loadServerModelEnv({ WORKBUDDY_MODEL_CONFIG: path }).LLM_API_KEY).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith("[data-foundry] WORKBUDDY_MODEL_CONFIG does not provide a usable DeepSeek Flash model.");
  });

  it("reports unreadable or malformed files without exposing the path or file contents", () => {
    const env = { WORKBUDDY_MODEL_CONFIG: path };
    expect(loadServerModelEnv(env).LLM_API_KEY).toBeUndefined();
    writeFileSync(path, "broken manifest containing test-secret-value");
    expect(loadServerModelEnv(env).LLM_API_KEY).toBeUndefined();
    expect(console.warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/models\.json|test-secret-value/u);
  });
});
