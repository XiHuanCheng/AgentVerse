import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { afterEach, expect, it, vi } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext } from "../../config-api.js";

const route = "/api/v1/marketing/creator-assist";
const creator = { name: "Mia", topic: "Home", video: "Bathroom makeover", fee: 320 };
const input = { task: "invite", product: "浴室吸水地垫", price: 29, locale: "zh-CN", goal: "orders", creators: [creator] };
const invite = {
  text: "Hi Mia, would you feature our bath mat in your next bathroom makeover?",
  translation: "你好 Mia，愿意在下一次浴室改造视频中展示我们的地垫吗？"
};

function setup() {
  const scope = { user_id: "operator", workspace_id: "store", kind: "model-profile" };
  const profile = { ...scope, id: "default", default_enabled: true, status: "connected",
    payload: { modelName: "gpt-5", baseUrl: "https://workspace.example.test/v1" }, secret_ref: "test-ref" };
  const list = vi.fn(async ({ kind }: { kind: string }) => kind === "model-profile" ? [profile] : []);
  const find = vi.fn(async () => profile);
  const get = vi.fn(async () => ({ apiKey: "test" }));
  const context = {
    userId: scope.user_id, workspaceId: scope.workspace_id, serverModelEnv: {},
    metadataStore: { dataSources: { list: async () => [] }, configResources: { list, find }, secrets: { get } }
  } as unknown as ConfigApiContext;
  const request = (body: object | string, method = "POST") =>
    handleConfigApiRequest(Object.assign(Readable.from([Buffer.from(typeof body === "string" ? body : JSON.stringify(body))]), {
      method, url: route, headers: { "content-type": "application/json" }
    }) as IncomingMessage, route, context);
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("No model stub provided"));
  function reply(result: unknown) {
    fetch.mockResolvedValueOnce(Response.json({
      id: "test", object: "chat.completion", model: "gpt-5", created: 1,
      choices: [{ index: 0, message: { role: "assistant",
        content: typeof result === "string" ? result : JSON.stringify(result) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
    }));
  }
  return { request, fetch, reply, scope, list, find, get };
}
afterEach(() => { vi.restoreAllMocks(); });

it("validates the campaign before looking up any provider", async () => {
  const { request, list, fetch } = setup();
  await expect(request(input, "GET")).resolves.toMatchObject({ status: 405 });
  await expect(request({ padding: "x".repeat(1024 * 1024) })).resolves.toMatchObject({ status: 413 });
  for (const body of [
    "{", {}, { ...input, task: "send" }, { ...input, task: "review" }, { ...input, price: -1 },
    { ...input, creators: [] }, { ...input, creators: [creator, creator] },
    { ...input, creators: [{ ...creator, name: "  " }] }, { ...input, creators: [{ ...creator, orders: 1.5 }] },
    { ...input, reference: "x".repeat(241) }, { ...input, sellingPoint: { invalid: true } },
    { ...input, creators: [{ ...creator, angle: "x".repeat(361) }] },
    { ...input, task: "review", creators: Array(31).fill({ ...creator, orders: 0 }) }
  ]) await expect(request(body)).resolves.toMatchObject({ status: 400 });
  expect(list).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("uses only the scoped default profile and projects private campaign fields out of the invitation", async () => {
  const { request, fetch, reply, scope, find, get } = setup();
  reply({ ...invite, extra: "ignore" });
  const result = await request({ ...input, modelId: "untrusted", baseUrl: "https://ignore.example.test",
    creators: [{ ...creator, orders: 2, notes: "private" }] });
  expect(result).toEqual({ status: 200, body: { success: true, data: invite } });
  expect(find).toHaveBeenCalledWith({ ...scope, id: "default" });
  expect(get).toHaveBeenCalledWith({ user_id: scope.user_id, workspace_id: scope.workspace_id, ref: "test-ref" });
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, init] = fetch.mock.calls[0]!;
  expect(String(url)).toBe("https://workspace.example.test/v1/chat/completions");
  const body = JSON.parse(String(init?.body));
  expect(body.model).toBe("gpt-5");
  expect(body.tools).toBeUndefined();
  expect(JSON.parse(body.messages[1].content)).toEqual({ product: input.product, goal: input.goal,
    creators: [{ name: creator.name, topic: creator.topic, video: creator.video }] });
  expect(init?.signal).toBeDefined();
});

it("passes the selected asset title, selling point and creator angle to the invitation model", async () => {
  const { request, reply, fetch } = setup();
  const angle = "Unfold the wagon at the trunk and haul the tent to camp.";
  const details = { product: "户外折叠推车", reference: "户外露营", sellingPoint: "折叠收纳，方便搬运营地装备" };
  const draft = {
    text: "Hi Alex Parker, would you film an unfolding demo as you haul a tent from your trunk to camp?",
    translation: "你好 Alex Parker，愿意拍一条展开推车，从后备箱搬运帐篷到营地的视频吗？"
  };
  reply(draft);
  const person = { name: "Alex Parker", topic: "户外露营", video: "What Fits in My Trunk", angle };
  await expect(request({ ...input, ...details, creators: [{ ...person, fee: 900 }] }))
    .resolves.toMatchObject({ status: 200, body: { data: draft } });
  const body = JSON.parse(String(fetch.mock.calls[0]![1]?.body));
  expect(JSON.parse(body.messages[1].content)).toEqual({ ...details, goal: input.goal, creators: [person] });
  for (const field of ["angle", "reference", "sellingPoint"]) expect(body.messages[0].content).toContain(field);
});

it("separates follow-up from invitation and matches the review language and objective", async () => {
  const { request, reply, fetch } = setup();
  const reminder = { text: "Hi Mia, how is the bath mat video coming along?", translation: "你好 Mia，地垫视频进展如何？" };
  reply(reminder);
  await expect(request({ ...input, task: "remind" })).resolves.toMatchObject({ body: { data: reminder } });
  expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body)).messages[0].content).toContain("交稿");
  const creators = [{ ...creator, orders: 0, views: 500 }, { ...creator, name: "Uma", orders: 2, views: 400 }];
  for (const [locale, goal, text] of [
    ["zh-CN", "orders", "Uma 的订单表现更好。建议邀请 Uma 试拍新视频。"],
    ["en", "reach", "Mia had more views than Uma. Test another makeover with Mia."]
  ]) {
    reply({ text });
    await expect(request({ ...input, task: "review", creators, locale, goal }))
      .resolves.toEqual({ status: 200, body: { success: true, data: { text } } });
    const body = JSON.parse(String(fetch.mock.calls.at(-1)![1]?.body));
    expect(JSON.parse(body.messages[1].content)).toMatchObject({ creators, goal, leader: goal === "reach" ? "Mia" : "Uma" });
  }
});

it("grounds reviews in cost efficiency rather than the raw order count, including zero orders", async () => {
  const { request, fetch, reply } = setup();
  const creators = [{ ...creator, orders: 20, fee: 100 }, { ...creator, name: "Uma", orders: 25, fee: 300 }];
  reply({ text: "Mia 每美元带来的订单更多。建议测试下一条视频。" });
  await expect(request({ ...input, task: "review", creators })).resolves.toMatchObject({ status: 200 });
  reply({ text: "Mia 暂时没有订单。建议先测试商品页。" });
  await expect(request({ ...input, task: "review", creators: [{ ...creator, orders: 0 }] }))
    .resolves.toMatchObject({ status: 200 });
  const leaders = fetch.mock.calls.map(([, init]) => JSON.parse(JSON.parse(String(init?.body)).messages[1].content).leader);
  expect(leaders).toEqual(["Mia", null]);
});

it("preserves losses and post metrics for review and validates percentage inputs", async () => {
  const { request, fetch, reply } = setup();
  const post = { ...creator, orders: 20, views: 200000, clicks: 1800, likes: 11792, returns: 2,
    returnRate: 10, conversion: 1.11, strength: 49, profit: -616.75, commission: 194.38, totalCost: 2236.57, fee: 1200 };
  reply({ text: "Mia 流量可观，但未能覆盖成本。建议先下调报价。" });
  await expect(request({ ...input, task: "review", creators: [post] })).resolves.toMatchObject({ status: 200 });
  const body = JSON.parse(String(fetch.mock.calls[0]![1]?.body));
  expect(JSON.parse(body.messages[1].content).creators).toEqual([post]);
  await expect(request({ ...input, task: "review", creators: [{ ...post, returnRate: 105 }] }))
    .resolves.toMatchObject({ status: 400 });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("rejects ungrounded numbers, wrong language, missing translations and invalid model JSON", async () => {
  const { request, reply } = setup();
  for (const result of [
    "not JSON", { text: invite.text }, { ...invite, text: "你好 Mia" },
    { ...invite, text: "Hi Mia, we will pay $700." }, { ...invite, text: "Hi Taylor, interested?" }
  ]) {
    reply(result);
    await expect(request(input)).resolves.toMatchObject({ status: 502, body: { error: { code: "PARSE_FAILED" } } });
  }
  reply({ text: "Mia 获得了 7000 个订单。" });
  await expect(request({ ...input, task: "review", creators: [{ ...creator, orders: 0 }] }))
    .resolves.toMatchObject({ status: 502 });
});

it("fails safely for missing profiles and provider errors without replaying or leaking SDK errors", async () => {
  const { list, request, fetch } = setup();
  list.mockResolvedValueOnce([]);
  await expect(request(input)).resolves.toMatchObject({ status: 503, body: { error: { code: "PROVIDER_CONFIG_MISSING" } } });
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockRejectedValueOnce(new Error("private details"));
  const result = await request(input);
  expect(result?.status).toBe(502);
  expect(JSON.stringify(result)).not.toContain("private details");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("reports the bounded timeout without submitting a second model request", async () => {
  const { request, fetch } = setup();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(AbortSignal.abort());
  await expect(request(input)).resolves.toMatchObject({ status: 504 });
  expect(timeout).toHaveBeenCalledWith(12_000);
  expect(fetch.mock.calls.length).toBeLessThanOrEqual(1);
});

it("only returns product plans covering three selected creators and every offered SKU exactly once", async () => {
  const { request, fetch, reply } = setup();
  const creators = ["jamie", "grace", "ana"].map(id => ({ id, topic: "Home", video: "Weekend", private: "omit" }));
  const products = ["wagon", "throw", "chair", "pillow", "oak", "vase"].map(id => ({ id, name: id, feature: "sample", price: 20 }));
  const plan = { task: "products", goal: "orders", locale: "zh-CN", creators, products };
  const recommendations = creators.map(({ id }, i) => ({
    creatorId: id, products: products.slice(i * 2, i * 2 + 2).map(p => p.id), reason: "作品和两款商品的使用场景吻合。",
  }));
  await expect(request({ ...plan, creators: [creators[0], creators[0], creators[1]] })).resolves.toMatchObject({ status: 400 });
  await expect(request({ ...plan, products: products.slice(1) })).resolves.toMatchObject({ status: 400 });
  expect(fetch).not.toHaveBeenCalled();
  reply({ recommendations });
  await expect(request(plan)).resolves.toMatchObject({ status: 200, body: { data: { recommendations } } });
  expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body)).messages[1].content).not.toContain("private");
  for (const invalid of [{ products: ["wagon", "throw"] }, { creatorId: "unknown" }, { reason: "请点击 https://example.com" }]) {
    reply({ recommendations: [{ ...recommendations[1], ...invalid }, recommendations[2], recommendations[0]] });
    await expect(request(plan)).resolves.toMatchObject({ status: 502 });
  }
});
