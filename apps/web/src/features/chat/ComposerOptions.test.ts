/** @vitest-environment happy-dom */
import { ROUTE_MODELS } from "@datafoundry/contracts";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { WorkspaceConfigItem } from "../../workbench/workspace-state";
import { isFlash, needsApproval, useChatModel } from "./ComposerOptions";

vi.mock("./ComposerOptions.module.css", () => ({default:{}}));
vi.mock("../../workbench/identity", () => ({ useDataTaskIdentity: () => ({ scopeKey: "test" }) }));
vi.mock("../../i18n/locale-context", () => ({ useLocale: () => ({ locale: "zh-CN" }) }));

it("keeps advanced, both standard providers and fast pinned without paid fallback", async () => {
  const flash: WorkspaceConfigItem = {
    id: "fast", name: "Fast", enabled: true, description: "", status: "connected",
    settings: { modelName: "deepseek-flash", baseUrl: "https://api.deepseek.com" }
  };
  const qwen = { ...flash, id: "qwen", name: "My Qwen", enabled: false,
    settings: { modelName: "qwen3.7-plus", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1" } };
  const glm = { ...flash, id: "glm", name: "My GLM", enabled: false,
    settings: { modelName: "glm-4.7-flash", baseUrl: "https://open.bigmodel.cn/api/paas/v4/" } };
  const doubao = { ...flash, id: "ark", name: "Doubao", settings: { ...ROUTE_MODELS.advanced } };
  const wrongEndpoint = { ...glm, id: "mismatch", name: "Different endpoint",
    settings: { ...glm.settings, baseUrl: "https://open.bigmodel.cn.example.test/api/paas/v4" } };
  const paid = { ...glm, id: "paid", name: "glm-4.7-flash", settings: { ...glm.settings, modelName: "glm-4.7-flashx" } };
  const fallback = { ...glm, id: "chain", name: "Paid fallback",
    settings: { ...glm.settings, fallbackProfileId: qwen.id } };
  const failed: WorkspaceConfigItem = { ...glm, id: "failed", name: "Unavailable", status: "failed" };
  const configure = vi.fn();
  let picker: ReturnType<typeof useChatModel>;
  function Harness({ models }: {models: WorkspaceConfigItem[]}) {
    picker = useChatModel(models, null, false, configure, true);
    return picker.control;
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  const open = () => act(async () => host.querySelector("button")!.click());
  const find = (label: string) => Array.from(document.querySelectorAll("button")).find(b => b.textContent?.includes(label));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 100, 50, 30));
  try {
    const models = [flash, qwen, wrongEndpoint, paid, fallback];
    await act(async () => root.render(createElement(Harness, { models })));
    expect(picker!.model).toBe(flash);
    expect(picker!.canAttach).toBe(true);
    await open();
    expect(find("标准模式")?.textContent).toContain("智谱 GLM-4.7-Flash · 免费 · 前往配置");
    await act(async () => find("标准模式")!.click());
    expect(configure).toHaveBeenCalledOnce();
    expect(picker!.model).toBeUndefined();
    await act(async () => root.render(createElement(Harness, { models: [...models, failed] })));
    await open();
    await act(async () => find("测试连接")!.click());
    expect(configure).toHaveBeenCalledTimes(2);
    expect(picker!.model).toBeUndefined();
    await act(async () => root.render(createElement(Harness, { models: [...models, failed, glm] })));
    await open();
    await act(async () => find("标准模式")!.click());
    expect(host.textContent).toBe("标准模式 · 智谱");
    expect(picker!.model).toBe(glm);
    expect(picker!.canAttach).toBe(false);
    expect(picker!.options).toEqual({modelRoute: "standard"});
    await act(async () => root.render(createElement(Harness, { models: [...models, { ...qwen, id: glm.id }] })));
    expect(picker!.model).toBeUndefined();
    await act(async () => root.render(createElement(Harness, { models: [...models, glm] })));
    await open();
    await act(async () => find("其他模型")!.click());
    expect(find(glm.name)).toBeUndefined();
    expect(find(wrongEndpoint.name)).toBeDefined();
    expect(find(paid.name)).toBeDefined();
    expect(find(qwen.name)).toBeUndefined();
    await act(async () => find("千问 · 按量计费")!.click());
    expect(picker!.model).toBe(qwen);
    expect(host.textContent).toBe("标准模式 · 千问");
    expect(picker!.options).toEqual({ modelRoute: "standard-qwen" });
    await act(async () => root.render(createElement(Harness, { models: [flash, glm] })));
    expect(picker!.model).toBeUndefined();
    await open();
    expect(find("高级模式")?.textContent).toContain("豆包 Seed 2.1 Lite · 按量计费");
    await act(async () => find("高级模式")!.click());
    expect(picker!.model).toBeUndefined();
    expect(configure).toHaveBeenCalledTimes(3);
    await act(async () => root.render(createElement(Harness, { models: [...models, glm, doubao] })));
    expect(picker!.model).toBe(doubao);
    expect(host.textContent).toContain("高级模式 · 豆包");
    expect(picker!.options).toEqual({ modelRoute: "advanced" });
    await open();
    await act(async () => find("快速模式")!.click());
    expect(picker!.model).toBe(flash);
    expect(picker!.options).toEqual({ modelRoute: "fast", reasoningEffort: "off" });

    localStorage.setItem("agentverse:chat-model:test", "advanced:ark-seed-2.2-turbo");
    const turbo = { ...doubao, id: "old-ark", settings: {
      ...doubao.settings, modelName: "doubao-seed-2-2-turbo-261215"
    } };
    await act(async () => root.render(createElement(Harness, { key: "restored", models: [flash, turbo] })));
    expect(picker!.options).toEqual({ modelRoute: "advanced" });
    expect(picker!.model).toBeUndefined();
    await act(async () => root.render(createElement(Harness, { key: "restored", models: [flash, turbo, doubao] })));
    expect(picker!.model).toBe(doubao);
  } finally {
    await act(async () => root.unmount());
    localStorage.removeItem("agentverse:chat-model:test");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

describe("approval choices stay within the chat surface", () => {
  it("asks for each action in the default mode", () => {
    for (const action of ["attachment", "download", "link", "full"] as const)
      expect(needsApproval("ask", action)).toBe(true);
  });
  it("only automatically approves selected image attachments in assisted mode", () => {
    expect(needsApproval("auto","attachment")).toBe(false);
    expect(needsApproval("auto","link")).toBe(true);
    expect(needsApproval("auto","download")).toBe(true);
  });
  it("always requires explicit elevation", () => {
    expect(needsApproval("full","link")).toBe(false);
    expect(needsApproval("full","download")).toBe(false);
    expect(needsApproval("auto","full")).toBe(true);
  });
  it("recognizes a Flash profile by model ID before considering the display name", () => {
    const model = {id: "server-default", enabled:true, name:"DeepSeek V4.1 Flash", description:""};
    expect(isFlash(model)).toBe(true);
    expect(isFlash({...model,settings:{modelName:"deepseek-flash"}})).toBe(true);
    expect(isFlash({...model,settings:{modelName:"some-other-provider"}})).toBe(false);
  });
});
