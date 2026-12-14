/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import {
  findCopilotChatScrollContainer,
  restoreCopilotChatScrollTop,
  restoreCopilotChatScrollTopWithRetries,
  scrollCopilotChatToBottom,
  scrollCopilotChatToBottomWithRetries,
} from "../chat-scroll";
import {
  consumeConversationScrollIntent,
  isChatAutoScrollLockedNone,
  peekConversationScrollIntent,
  setConversationScrollIntent,
} from "../conversation-branch-scroll";

function createViewport(scrollHeight: number, clientHeight: number) {
  const scroll = document.createElement("div");
  scroll.style.overflowY = "auto";
  Object.defineProperties(scroll, {
    scrollHeight: { value: scrollHeight },
    clientHeight: { value: clientHeight },
  });
  return scroll;
}

function createScrollFixture(scrollHeight = 400) {
  const root = document.createElement("div");
  const scroll = createViewport(scrollHeight, 300);
  const content = document.createElement("div");
  content.dataset.testid = "copilot-scroll-content";
  scroll.append(content);
  root.append(scroll);
  return { root, scroll, content };
}

describe("chat scroll helpers", () => {
  it("finds the scroll container above copilot-scroll-content", () => {
    const { root, scroll } = createScrollFixture();
    expect(findCopilotChatScrollContainer(root)).toBe(scroll);
  });

  it("scrolls the chat container to the bottom", () => {
    const { root, scroll } = createScrollFixture();
    expect(scrollCopilotChatToBottom(root)).toBe(true);
    expect(scroll.scrollTop).toBe(scroll.scrollHeight);
  });

  it("uses instant scroll even when the container has smooth scroll behavior", () => {
    const { root, scroll } = createScrollFixture();
    const scrollTo = vi.spyOn(scroll, "scrollTo");
    scroll.style.scrollBehavior = "smooth";

    expect(scrollCopilotChatToBottom(root)).toBe(true);
    expect(scroll.scrollTop).toBe(scroll.scrollHeight);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ top: scroll.scrollHeight, behavior: "auto" });
    expect(scroll.style.scrollBehavior).toBe("smooth");
  });

  it("skips hidden chat sessions when finding the active scroll container", () => {
    const { scroll: hiddenScroll } = createScrollFixture();
    hiddenScroll.style.display = "none";
    const { scroll, root } = createScrollFixture();
    root.prepend(hiddenScroll);

    expect(findCopilotChatScrollContainer(root)).toBe(scroll);
  });

  it("prefers the ancestor that actually scrolls over a non-scrolling overflow wrapper", () => {
    const { root, scroll, content } = createScrollFixture(800);
    const innerOverflow = createViewport(800, 800);
    innerOverflow.append(content);
    scroll.append(innerOverflow);

    expect(findCopilotChatScrollContainer(root)).toBe(scroll);
  });

  it("retries scrolling until attempts are exhausted", () => {
    const { root, scroll } = createScrollFixture();
    const calls: number[] = [];

    const cancel = scrollCopilotChatToBottomWithRetries({
      root,
      attempts: 3,
      intervalMs: 10,
      schedule: (callback) => {
        callback();
        return 0;
      },
      delay: (callback, waitMs) => {
        calls.push(waitMs);
        callback();
        return calls.length;
      },
    });

    expect(calls).toEqual([10, 10]);
    expect(scroll.scrollTop).toBe(scroll.scrollHeight);
    cancel();
  });

  it("restores a preserved scrollTop after branch switching", () => {
    const { root, scroll } = createScrollFixture(900);

    expect(restoreCopilotChatScrollTop(240, root)).toBe(true);
    expect(scroll.scrollTop).toBe(240);
  });

  it("clamps preserved scrollTop to the new content height", () => {
    const { root, scroll } = createScrollFixture();

    expect(restoreCopilotChatScrollTop(900, root)).toBe(true);
    expect(scroll.scrollTop).toBe(100);
  });

  it("retries restoring scrollTop until attempts are exhausted", () => {
    const { root, scroll } = createScrollFixture(900);
    const calls: number[] = [];

    const cancel = restoreCopilotChatScrollTopWithRetries({
      scrollTop: 180,
      root,
      attempts: 3,
      intervalMs: 10,
      schedule: (callback) => {
        callback();
        return 0;
      },
      delay: (callback, waitMs) => {
        calls.push(waitMs);
        callback();
        return calls.length;
      },
    });

    expect(calls).toEqual([10, 10]);
    expect(scroll.scrollTop).toBe(180);
    cancel();
  });

  it("tracks preserve scroll intent and locks autoScroll off StickToBottom", () => {
    setConversationScrollIntent({ kind: "bottom" });
    expect(peekConversationScrollIntent()).toEqual({ kind: "bottom" });
    expect(isChatAutoScrollLockedNone()).toBe(false);
    setConversationScrollIntent({ kind: "preserve", scrollTop: 180 });
    expect(isChatAutoScrollLockedNone()).toBe(true);
    expect(consumeConversationScrollIntent()).toEqual({ kind: "preserve", scrollTop: 180 });
    expect(peekConversationScrollIntent()).toEqual({ kind: "bottom" });
    expect(isChatAutoScrollLockedNone()).toBe(true);
  });
});
