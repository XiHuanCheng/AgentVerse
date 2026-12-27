/** @vitest-environment happy-dom */
import React, { act, createElement, type ChangeEvent, type TextareaHTMLAttributes } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "../../../i18n/locale-context";
import { LOCALE_STORAGE_KEY } from "../../../i18n/types";
import { ConfigApiError, configApi } from "../../../lib/config-api";
import type { ShopReviewDemoState } from "../../../lib/config-api/shop-review-demo";
import { ShopReviewDemoConversation } from "../components/chat/ShopReviewDemoConversation";
import { DataTaskWelcomeScreen } from "../components/chat/DataTaskWelcome";
import en from "../../../i18n/messages/en.json";

const modelSettings = vi.fn();
let activeLlmId: string | undefined;

vi.mock("@copilotkit/react-core/v2", () => ({ useAttachments: () => ({}) }));
vi.mock("../../../workbench/identity", () => ({
  identityInitials: () => "DU",
  useDataTaskIdentity: () => ({ currentUser: { displayName: "Demo User" } }),
}));
vi.mock("../components/chat/DataTaskChatInputBindingsContext", () => ({
  useDataTaskChatInputBindings: () => ({ activeLlmId, chatColumnWidth: 700, onOpenLlmConfig: modelSettings }),
}));
vi.mock("../components/chat/DataTaskChatInput", () => ({
  DataTaskChatInput: ({ value, onChange, onSubmitMessage, textArea, sendButton }: {
    value: string;
    onChange: (value: string) => void;
    onSubmitMessage?: (value: string) => void;
    textArea: TextareaHTMLAttributes<HTMLTextAreaElement>;
    sendButton: { "aria-label": string };
  }) => createElement(React.Fragment, null,
    createElement("textarea", { ...textArea, value, onChange: (event: ChangeEvent<HTMLTextAreaElement>) => onChange(event.currentTarget.value) }),
    createElement("button", { ...sendButton, disabled: !onSubmitMessage, onClick: () => onSubmitMessage?.(value) }, "Send"),
  ),
}));

const threadId = "demo-review-thread";
const prompt = "Where did the simulated shop lose sales?";
const editableState: ShopReviewDemoState = {
  prompt,
  report: { id: "report-1", title: "Shop review report", filename: "review.html", html: "<h1>Review</h1>", revision: 1 },
  draft: { diagnosis: "Sales dropped as traffic held steady.", action: "Test a different creative.", replacementCreative: "B · commuting demo" },
  inspection: {
    toolCallId: "call-inspect",
    messageId: "report-reply-1",
    storeName: "Simulated shop",
    profileName: "Configured demo model",
    baseline: { startDate: "2026-09-07", endDate: "2026-09-13" },
    comparison: { startDate: "2026-09-14", endDate: "2026-09-20" },
    summary: "Weekly sales dropped from 200 to 160.",
    diagnosis: "Sales dropped as traffic held steady.",
    signal: "decline",
    sales: { baseline: 200, current: 160, changePercent: -20 },
    visitors: { baseline: 7000, current: 7000 },
  },
};

describe("shop review demo conversation", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("React", React);
    modelSettings.mockClear();
    activeLlmId = undefined;
    vi.spyOn(configApi, "getSessionMessageFeedback").mockResolvedValue({ feedback: [] });
    localStorage.setItem(LOCALE_STORAGE_KEY, "en");
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function findButton(label: string) {
    return [...host.querySelectorAll("button")].find((button) =>
      (button.getAttribute("aria-label") ?? button.textContent?.trim()) === label);
  }

  async function click(label: string) {
    const button = findButton(label);
    expect(button, label).toBeDefined();
    expect(button?.disabled, label).toBe(false);
    await act(async () => button?.click());
  }

  async function enter(textarea: HTMLTextAreaElement | null | undefined, text: string) {
    expect(textarea).toBeDefined();
    if (!textarea) throw new Error("Expected an editable textarea.");
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setValue?.call(textarea, text);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  function mount(onViewReport = vi.fn(), props: Partial<Parameters<typeof ShopReviewDemoConversation>[0]> = {}) {
    return act(async () => root.render(createElement(LocaleProvider, {
      children: createElement(ShopReviewDemoConversation, { threadId, onViewReport, ...props }),
    })));
  }

  it("allows replacing an editable demo draft or switching templates without sending", async () => {
    vi.spyOn(configApi, "getShopReviewDemo").mockResolvedValue({ state: null });
    const update = vi.spyOn(configApi, "updateShopReviewDemo");
    const switchPrompt = vi.fn();
    await mount(vi.fn(), {
      renderWelcome: refill => createElement(DataTaskWelcomeScreen, {
        tikTokAvailable: true,
        shopReviewSelected: true,
        onUsePrompt: (text, template) => template === "shop-review-demo" ? refill(text) : switchPrompt(text, template),
      }),
    });
    const textarea = host.querySelector("textarea");
    expect(document.activeElement).toBe(textarea);
    expect(textarea?.value).toBe(en.shopReviewDemo.prompt);
    await enter(textarea, prompt);
    expect(textarea?.value).toBe(prompt);
    await click(en.shopReviewDemo.title);
    expect(textarea?.value).toBe(en.shopReviewDemo.prompt);
    await click(en.welcome.tkTask);
    expect(switchPrompt).toHaveBeenLastCalledWith(en.welcome.tkSqlPrompt, "tiktok-sql");
    await click(en.welcome.channelSales);
    expect(switchPrompt).toHaveBeenLastCalledWith(en.welcome.channelSalesPrompt, undefined);
    await click(en.welcome.returnToChat);
    expect(switchPrompt).toHaveBeenLastCalledWith("", undefined);
    expect(update).not.toHaveBeenCalled();
  });

  it("opens the revised report and executes the explicitly confirmed revision", async () => {
    const revised: ShopReviewDemoState = {
      ...editableState,
      report: { ...editableState.report, html: "<h1>Review</h1><p>Creative C</p>", revision: 2 },
      draft: { ...editableState.draft, replacementCreative: "Creative C" },
    };
    const approved = { ...revised, approvedRevision: 2 };
    const executed: ShopReviewDemoState = { ...approved, execution: {
      toolCallId: "call-apply",
      messageId: "execution-reply-1",
      profileName: "Configured demo model",
      beforeCreative: "Creative A",
      afterCreative: "Creative C",
      executedAt: "2026-12-09T00:00:00.000Z",
    } };
    vi.spyOn(configApi, "getShopReviewDemo").mockResolvedValue({ state: null });
    const update = vi.spyOn(configApi, "updateShopReviewDemo")
      .mockResolvedValueOnce({ state: editableState })
      .mockResolvedValueOnce({ state: { ...editableState, approvedRevision: 1 } })
      .mockResolvedValueOnce({ state: revised })
      .mockResolvedValueOnce({ state: approved })
      .mockResolvedValueOnce({ state: executed });
    const viewReport = vi.fn();
    await mount(viewReport);

    await enter(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Shop review question"]'), prompt);
    await click("Send");
    expect(update).toHaveBeenLastCalledWith(threadId, { action: "start", prompt }, expect.any(AbortSignal));
    expect(host.querySelector('[data-testid="shop-review-demo-inspection"]')?.getAttribute("data-tool-call-id")).toBe("call-inspect");
    expect(viewReport).toHaveBeenLastCalledWith(editableState.report);
    expect(findButton("Execute simulated rectification")).toBeUndefined();

    await click("Confirm this version");
    expect(findButton("Execute simulated rectification")?.disabled).toBe(false);
    await click("Edit report");
    const replacement = [...host.querySelectorAll("label")]
      .find((label) => label.querySelector("span")?.textContent === "Replacement creative")?.querySelector("textarea");
    await enter(replacement, "Creative C");
    await click("Save report");
    expect(update).toHaveBeenLastCalledWith(threadId, {
      action: "save", reportId: revised.report.id, revision: 1, draft: revised.draft,
    }, expect.any(AbortSignal));
    expect(viewReport).toHaveBeenLastCalledWith(revised.report);
    expect(findButton("Execute simulated rectification")).toBeUndefined();

    await click("Confirm this version");
    expect(update).toHaveBeenLastCalledWith(threadId, {
      action: "confirm", reportId: revised.report.id, revision: 2,
    }, expect.any(AbortSignal));
    await click("Execute simulated rectification");
    expect(update).toHaveBeenLastCalledWith(threadId, {
      action: "execute", reportId: revised.report.id, revision: 2,
    }, expect.any(AbortSignal));
    const receipt = host.querySelector('[data-testid="shop-review-demo-execution"]');
    expect(receipt?.getAttribute("data-tool-call-id")).toBe("call-apply");
    expect(receipt?.textContent).toContain("Creative C");
    expect(findButton("Execute simulated rectification")).toBeUndefined();
  });

  it("preserves the question and opens model settings when no model is configured", async () => {
    vi.spyOn(configApi, "getShopReviewDemo").mockResolvedValue({ state: null });
    vi.spyOn(configApi, "updateShopReviewDemo").mockRejectedValue(
      new ConfigApiError("PROVIDER_CONFIG_MISSING", "Choose a model", 400),
    );
    const viewReport = vi.fn();
    await mount(viewReport);

    await enter(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Shop review question"]'), prompt);
    await click("Send");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Choose a model");
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Shop review question"]')?.value).toBe(prompt);
    expect(viewReport).not.toHaveBeenCalled();
    await click("Open model settings");
    expect(modelSettings).toHaveBeenCalledOnce();
  });

  it("continues with the shared composer and restores follow-ups after execution", async () => {
    activeLlmId = "workspace-selected-profile";
    const executed: ShopReviewDemoState = { ...editableState, approvedRevision: 1, execution: {
      toolCallId: "call-applied", messageId: "execution-reply-1", profileName: "Original profile", beforeCreative: "A", afterCreative: "B",
      executedAt: "2026-12-09T00:00:00.000Z",
    } };
    const user = "Explain what happened without applying another change";
    const assistant = "The receipt records a change from A to B. The next comparison is still pending.";
    const get = vi.spyOn(configApi, "getShopReviewDemo").mockResolvedValue({ state: executed });
    let restored: ShopReviewDemoState | undefined;
    const update = vi.spyOn(configApi, "updateShopReviewDemo").mockImplementationOnce(async (_id, command) => {
      if (command.action !== "chat") throw new Error("Expected a follow-up command");
      restored = { ...executed, turns: [{ id: command.messageId, user, assistant, profileName: "Selected profile", assistantMessageId: "follow-up-reply-1" }] };
      return { state: restored };
    });
    const onReportChange = vi.fn();
    const onOpenRectification = vi.fn();
    await mount(vi.fn(), { onReportChange, onOpenRectification });
    expect(onReportChange).toHaveBeenCalledExactlyOnceWith(executed.report);
    await click("View rectification task");
    expect(onOpenRectification).toHaveBeenCalledExactlyOnceWith(executed.report.id);

    await enter(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Shop review question"]'), user);
    await click("Send");
    expect(update).toHaveBeenCalledExactlyOnceWith(threadId, { action: "chat", messageId: expect.any(String), text: user,
      modelProfileId: activeLlmId }, expect.any(AbortSignal));
    expect(host.querySelector('[data-testid="shop-review-demo-turn"]')?.textContent).toContain(assistant);
    expect(onReportChange).toHaveBeenCalledTimes(1);

    if (!restored) throw new Error("Expected a saved conversation.");
    get.mockResolvedValue({ state: restored });
    await act(async () => root.render(null));
    await mount();
    expect(host.querySelector('[data-testid="shop-review-demo-turn"]')?.textContent).toContain("Selected profile");
    expect(host.querySelector('[data-testid="shop-review-demo-execution"]')?.getAttribute("data-tool-call-id")).toBe("call-applied");
  });

  it("shows author names and 24-hour reply times and supports copy and feedback in Chinese", async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "zh-CN");
    const repliedAt = new Date(2026, 11, 9, 17, 5).toISOString();
    const text = "支付订单减少四十笔，建议先核对支付转化。";
    const state: ShopReviewDemoState = {
      ...editableState,
      promptSentAt: new Date(2026, 11, 9, 17, 4).toISOString(),
      inspection: { ...editableState.inspection, repliedAt },
      turns: [{ id: "follow-up-1", user: "怎么看订单下滑？", assistant: text,
        profileName: "Configured demo model", assistantMessageId: "follow-up-reply-1", assistantRepliedAt: repliedAt }],
    };
    vi.spyOn(configApi, "getShopReviewDemo").mockResolvedValue({ state });
    vi.mocked(configApi.getSessionMessageFeedback).mockResolvedValue({
      feedback: [{ messageId: "follow-up-reply-1", vote: "like", updatedAt: repliedAt }],
    });
    const saveFeedback = vi.spyOn(configApi, "setSessionMessageFeedback")
      .mockImplementation(async (_id, messageId, vote) => ({ messageId, vote }));
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await mount();

    const user = host.querySelector('[data-testid="shop-review-demo-user-message"]');
    expect(user?.textContent).toContain("Demo User");
    expect(user?.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Demo User");
    const userTime = user?.querySelector("time");
    expect(userTime?.textContent).toBe("17:04");
    if (!userTime) throw new Error("Expected a timestamp for the shop review question.");
    const question = [...(user?.querySelectorAll("div") ?? [])].find((element) => element.textContent === prompt);
    expect(question?.compareDocumentPosition(userTime)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    const reply = host.querySelector('[data-testid="shop-review-demo-turn"] [data-testid="shop-review-demo-assistant-message"]');
    expect(reply?.textContent).toContain("DataLab");
    expect(reply?.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("DataLab");
    const actions = reply?.querySelector('[role="group"][aria-label="回复操作"]');
    const buttonsAndTime = [...(actions?.querySelectorAll("button, time") ?? [])];
    expect(buttonsAndTime.slice(-3).map((element) => element.getAttribute("aria-label") ?? element.textContent)).toEqual([
      "点赞", "点踩", "17:05",
    ]);
    expect(reply?.querySelector('button[aria-label="点赞"]')?.getAttribute("aria-pressed")).toBe("true");

    await act(async () => reply?.querySelector<HTMLButtonElement>('button[aria-label="点踩"]')?.click());
    expect(saveFeedback).toHaveBeenLastCalledWith(threadId, "follow-up-reply-1", "dislike");
    expect(reply?.querySelector('button[aria-label="点踩"]')?.getAttribute("aria-pressed")).toBe("true");
    await act(async () => reply?.querySelector<HTMLButtonElement>('button[aria-label="复制此消息"]')?.click());
    expect(copy).toHaveBeenCalledExactlyOnceWith(text);
  });
});
