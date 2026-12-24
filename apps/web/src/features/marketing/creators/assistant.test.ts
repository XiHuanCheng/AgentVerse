import { afterEach, expect, it, vi } from "vitest";
import { assist, type AssistInput } from "./assistant";

const input: AssistInput = {
  task: "invite", locale: "zh-CN", product: "浴室地垫", price: 29, goal: "orders",
  reference: "浴室场景图", sellingPoint: "条纹吸水，防滑底面",
  creators: [{ name: "Mia", video: "Bathroom makeover", topic: "Home", angle: "Show the textured surface.", fee: 200 }],
};

afterEach(() => { vi.restoreAllMocks(); });

it("gets a bilingual suggestion from the dedicated marketing endpoint and propagates cancellation", async () => {
  const controller = new AbortController();
  const data = { text: "Hi Mia, shall we collaborate?", translation: "你好 Mia，有兴趣合作吗？" };
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ success: true, data }));
  await expect(assist(input, controller.signal)).resolves.toEqual(data);
  const [url, init] = fetch.mock.calls[0];
  expect(String(url)).toMatch(/\/api\/v1\/marketing\/creator-assist$/);
  expect(init).toMatchObject({ method: "POST", body: JSON.stringify(input), credentials: "same-origin" });
  controller.abort();
  expect(init?.signal?.aborted).toBe(true);
});

it("rejects incomplete messages and failed API results so the caller can use the local template", async () => {
  const signal = new AbortController().signal;
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ success: true, data: { text: "No translation" } }))
    .mockResolvedValueOnce(Response.json({ success: false, error: { code: "INTERNAL_ERROR", message: "unavailable" } }, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { text: "Mia 的订单表现更好。" } }));
  await expect(assist(input, signal)).rejects.toThrow("Invalid creator suggestion");
  await expect(assist(input, signal)).rejects.toThrow("unavailable");
  await expect(assist({ ...input, task: "review" }, signal)).resolves.toEqual({ text: "Mia 的订单表现更好。" });
});
