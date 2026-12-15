/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  createChatSession,
  loadChatSessions,
  mergeServerChatSessions,
  persistChatSessions,
} from "../../../workbench/workspace-state";

const template = "shop-review-demo";
const scope = "shop-review-demo-test";

afterEach(() => window.localStorage.clear());

describe("shop review demo task entry", () => {
  it("offers a blank task and routes the demo template to its own conversation", () => {
    const source = readFileSync(resolve("src/features/datalab/data-tasks-app.tsx"), "utf8");

    expect(source).toMatch(/aria-expanded=\{templatesOpen\}[\s\S]*?t\("sidebar\.newTask"\)/);
    expect(source).toMatch(/onClick=\{\(\) => chooseTask\(\)\}[\s\S]*?t\("shopReviewDemo\.blankTask"\)/);
    expect(source).toMatch(/onClick=\{\(\) => chooseTask\("shop-review-demo"\)\}[\s\S]*?t\("shopReviewDemo\.title"\)/);
    expect(source).toContain('activeSession?.taskTemplate === "shop-review-demo"');
    expect(source).toMatch(/shopReviewDemoOpen && activeThreadId \? \(\s*<ShopReviewDemoConversation/);
  });

  it("preserves an unstarted demo in the scoped cache and when older server metadata is merged", () => {
    const demo = createChatSession("Shop review", template);
    const blank = createChatSession();

    persistChatSessions([demo, blank], scope);

    const restored = loadChatSessions(scope);
    expect(restored.find(({ id }) => id === demo.id)?.taskTemplate).toBe(template);
    expect(restored.find(({ id }) => id === blank.id)?.taskTemplate).toBeUndefined();
    expect(loadChatSessions(`${scope}-other`)).toEqual([]);

    const merged = mergeServerChatSessions(restored, [{ sessionId: demo.id, title: "Renamed demo" }]);
    expect(merged.find(({ id }) => id === demo.id)).toMatchObject({ title: "Renamed demo", taskTemplate: template });
  });

  it("restores a persisted demo from the server on a fresh client", () => {
    const sessions = mergeServerChatSessions([], [
      { sessionId: "server-demo", title: "Saved demo", taskTemplate: template },
      { sessionId: "server-blank", title: "Existing analysis" },
    ]);

    expect(sessions.find(({ id }) => id === "server-demo")?.taskTemplate).toBe(template);
    expect(sessions.find(({ id }) => id === "server-blank")?.taskTemplate).toBeUndefined();
  });
});
