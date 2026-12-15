/** @vitest-environment happy-dom */
import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configApi } from "../../../lib/config-api";
import type { XhsWorkbenchDto } from "../../../lib/config-api";
import type { XhsRectificationRecord } from "../../../lib/config-api/shop-review";
import XhsWorkbenchPanel from "../components/XhsWorkbenchPanel";
import { createDemoXhsWorkbench, XHS_DEMO_RECTIFICATION_PRODUCT_ID } from "../components/xhs-demo-workbench";
import { xhsStages } from "../components/xhs-workflow";

vi.mock("../../../workbench/identity", () => ({ useDataTaskIdentity: () => ({ scopeKey: "xhs-workspace-test" }) }));
vi.mock("../components/XhsWorkbenchPanel.module.css", () => ({ default: {} }));
vi.mock("../components/XhsRectificationPanel.module.css", () => ({ default: {} }));

const fixture = createDemoXhsWorkbench();
const empty: XhsWorkbenchDto = {
  revision: 0,
  state: { ...fixture.state, activeProductId: null, products: [], samples: [], runs: [] },
};

const rectification: XhsRectificationRecord = {
  taskId: "demo-rectification", sessionId: "demo-session", reportId: "demo-report",
  storeName: "山径日用店", productKey: "demo-bag", target: "轻量通勤包",
  targetScope: "product", productName: "轻量通勤包",
  createdAt: "2026-12-09T01:00:00.000Z", simulation: true, status: "executed",
  draft: { target: "轻量通勤包", action: "替换开箱素材", metric: "支付订单", replacementCreative: "通勤装载实测" },
  execution: { beforeCreative: "通勤包开箱", afterCreative: "通勤装载实测", executedAt: "2026-12-09T01:01:00.000Z", profileName: "演练模型", toolCallId: "demo-tool" },
};

describe("Xiaohongshu workbench demo mode", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("React", React);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const render = (props: { initialDemo?: boolean; focusedRectificationId?: string } = {}) =>
    act(async () => root.render(createElement(XhsWorkbenchPanel, { onBack: vi.fn(), onBackToReview: vi.fn(), ...props })));

  const menuButton = (name: string) => Array.from(host.querySelectorAll<HTMLButtonElement>('nav[aria-label="小红书运营页面"] button'))
    .find((button) => button.firstElementChild?.textContent === name || button.textContent?.trim() === name);

  async function click(button: HTMLButtonElement | undefined) {
    expect(button).toBeDefined();
    await act(async () => button?.click());
  }

  const buttonWithText = (name: string) => Array.from(host.querySelectorAll("button"))
    .find((button) => button.textContent?.trim() === name);

  it("shows no queue counts while loading and opens six stages with usable demo records in an empty workspace", async () => {
    let resolveWorkspace!: (workspace: XhsWorkbenchDto) => void;
    vi.spyOn(configApi, "getXhsWorkbench").mockReturnValue(new Promise((resolve) => { resolveWorkspace = resolve; }));
    const save = vi.spyOn(configApi, "saveXhsWorkbench").mockResolvedValue(empty);
    await render();
    expect(host.textContent).toContain("正在加载工作台");
    for (const stage of xhsStages) {
      expect(menuButton(stage.label)?.querySelector('[aria-hidden="true"]')).toBeNull();
    }
    await act(async () => resolveWorkspace(empty));
    expect(host.querySelector('[role="note"]')?.textContent).toContain("当前使用演练数据");
    for (const stage of xhsStages) {
      expect(Number(menuButton(stage.label)?.querySelector('[aria-hidden="true"]')?.textContent)).toBeGreaterThan(0);
    }

    await click(menuButton("找爆款"));
    expect(host.textContent).toContain("早高峰手上还拎着早餐，我就这样开杯盖");
    await click(menuButton("拆解"));
    expect(host.querySelector('#xhs-breakdown-title')?.textContent).toBe("拆解记录");
    expect(Array.from(host.querySelectorAll("textarea")).some((input) => input.value.length > 0)).toBe(true);
    await click(menuButton("改写生成"));
    expect(host.querySelector('#xhs-rewrite-title')?.textContent).toBe("改写草稿");
    await click(menuButton("定稿与发布"));
    expect(host.textContent).toContain("笔记预览");
    expect(buttonWithText("确认模拟发布")).toBeDefined();
    await click(menuButton("回填与评级"));
    expect(host.textContent).toContain("回填演练数据");
    expect(host.textContent).toContain("61,840");
    expect(host.querySelector('input[type="number"]')).toBeTruthy();
    const historical = buttonWithText("另一只手拎早餐也能开？");
    await click(historical);
    expect(host.querySelector('[aria-label="模拟运营指标"]')).toBeTruthy();
    await click(menuButton("诊断与决策"));
    expect(host.textContent).toContain("模拟运营诊断");
    expect(save).not.toHaveBeenCalled();
  });

  it("remembers an explicit return to the empty actual workspace across ordinary reopens", async () => {
    vi.spyOn(configApi, "getXhsWorkbench").mockResolvedValue(empty);
    await render();
    await click(buttonWithText("返回我的工作区"));
    expect(host.textContent).toContain("从产品档案开始");
    await act(async () => root.render(null));
    await render();
    expect(host.textContent).toContain("从产品档案开始");
    expect(buttonWithText("查看演练数据")).toBeDefined();
    expect(host.querySelector('[role="note"]')).toBeNull();
  });

  it("preserves saved workspace data and uses the matching demo product for a simulated receipt", async () => {
    const actualProduct = { ...fixture.state.products[0]!, id: "actual-product", name: "我的真实产品" };
    const actual = {
      revision: 1,
      state: { ...empty.state, products: [actualProduct], activeProductId: actualProduct.id },
    };
    vi.spyOn(configApi, "getXhsWorkbench").mockResolvedValue(actual);
    vi.spyOn(configApi, "listXhsRectifications").mockResolvedValue({ records: [rectification] });
    await render();
    expect(host.querySelector('#xhs-overview')?.textContent).toBe(actualProduct.name);
    expect(host.querySelector('[role="note"]')).toBeNull();

    await click(menuButton("商品整改"));
    await click(Array.from(host.querySelectorAll<HTMLButtonElement>('section[aria-label="商品整改"] li button')).at(0));
    await click(menuButton("回填与评级"));
    expect(host.querySelector<HTMLSelectElement>("header select")?.value).toBe(XHS_DEMO_RECTIFICATION_PRODUCT_ID);
    expect(host.textContent).toContain("通勤装载实测");
    await click(buttonWithText("返回我的工作区"));
    expect(host.querySelector('#xhs-overview')?.textContent).toBe(actualProduct.name);

    await act(async () => root.render(null));
    await render({ focusedRectificationId: rectification.taskId, initialDemo: true });
    await click(menuButton("回填与评级"));
    expect(host.querySelector<HTMLSelectElement>("header select")?.value).toBe(XHS_DEMO_RECTIFICATION_PRODUCT_ID);
  });
});
