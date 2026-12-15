import { createErrorResult, createSuccessResult, type AppErrorCode } from "@datafoundry/contracts";
import type { ConfigApiContext, ConfigApiResponse } from "./routes/types.js";

const breakdownLabels = {
  topic: "选题切口",
  title: "标题写法",
  cover: "封面构成",
  body: "正文结构",
  comments: "评论需求与顾虑",
  transfer: "可复用规则与应更换的元素"
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const objects = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter(isObject) : [];
const completeBreakdown = (value: unknown): value is Record<string, unknown> => isObject(value) &&
  Object.keys(breakdownLabels).every((name) => typeof value[name] === "string" && value[name].trim());
const failure = (status: number, code: AppErrorCode, message: string): ConfigApiResponse => ({
  body: createErrorResult(code, message), status
});
const success = (value: unknown): ConfigApiResponse => ({ body: createSuccessResult(value), status: 200 });

export async function runXhsAssistance(
  input: Record<string, unknown>,
  context: Required<ConfigApiContext>,
  generate: (instruction: string, data: unknown) => Promise<string>
): Promise<ConfigApiResponse> {
  const { operation, key, direction, axis } = input;
  if (operation !== "decode" && operation !== "rewrite" && operation !== "review") {
    return failure(400, "BAD_REQUEST", "Unknown workbench assist operation.");
  }
  if (key !== undefined && (operation !== "decode" || typeof key !== "string" || !Object.hasOwn(breakdownLabels, key))) {
    return failure(400, "BAD_REQUEST", "Unknown breakdown item.");
  }
  if (direction !== undefined && (typeof direction !== "string" || direction.length > 2_000)) {
    return failure(400, "BAD_REQUEST", "Draft direction must be text of at most 2000 characters.");
  }
  if (operation === "rewrite" && axis !== "product" && axis !== "audience" && axis !== "scene") {
    return failure(400, "BAD_REQUEST", "Choose one rewrite variable.");
  }

  const saved = (await context.metadataStore.configResources.find({
    id: "state", kind: "xhs-workbench", user_id: context.userId, workspace_id: context.workspaceId
  }))?.payload;
  const sample = objects(saved?.samples).find((item) => item.id === input.sampleId);
  const product = objects(saved?.products).find((item) => item.id === sample?.productId);
  if (!sample || !product) return failure(404, "RESOURCE_NOT_FOUND", "Workbench sample or product was not found.");
  if (sample.status !== "selected" && operation !== "review") {
    return failure(400, "BAD_REQUEST", "Select the sample before using editorial assistance.");
  }

  const sampleRuns = objects(saved?.runs).filter((item) => item.sampleId === sample.id);
  const run = sampleRuns.find((item) => (item.id ?? item.sampleId) === input.runId);
  if (input.runId !== undefined && !run && (operation !== "decode" || input.runId !== sample.id)) {
    return failure(404, "RESOURCE_NOT_FOUND", "Workbench draft was not found.");
  }
  const breakdown = completeBreakdown(run?.breakdown) ? run.breakdown :
    sampleRuns.find((item) => completeBreakdown(item.breakdown))?.breakdown;
  const draft = isObject(run?.draft) ? run.draft : undefined;
  if (operation === "rewrite" && !breakdown) return failure(400, "BAD_REQUEST", "Save the completed breakdown before rewriting.");
  if (operation === "review" && (!draft?.title || !draft.body)) return failure(400, "BAD_REQUEST", "Save the draft before review.");

  const sampleContext = {
    title: sample.title, coverText: sample.coverText, sourceText: sample.sourceText,
    contentType: sample.contentType, intentSignal: sample.intentSignal, notes: sample.notes
  };
  const productContext = {
    name: product.name, category: product.category, audience: product.audience,
    sellingPoints: product.sellingPoints, scenes: product.scenes, evidence: product.evidence, price: product.price
  };
  const requested = typeof key === "string" ? [key] : Object.keys(breakdownLabels);
  const labels = Object.fromEntries(requested.map((name) => [name, breakdownLabels[name as keyof typeof breakdownLabels]]));
  const instructions = {
    decode: `根据输入资料拆解，输出 JSON 对象，字段为 ${JSON.stringify(labels)}。字段值用中文阐明证据和可复用方法。资料不足就标明待补充。`,
    rewrite: "根据拆解与产品资料输出 JSON 对象，字段为 title、coverText、body。按指定变量只替换产品、人群或场景中的一项，改用原创表达，禁止捏造功效、使用体验和数字。标题与封面说法需要正文兑现。",
    review: "输出 JSON 对象，唯一字段 review 为中文文本。检查发布风险与 AI 味，列出相关原句、原因和最小改法。核查标题、封面、正文一致性、证据、绝对化用语和原创性；不得声称平台审核通过。"
  }[operation];
  const ruleStage = operation === "review" ? "publish" : operation;
  const rulesByStage = isObject(saved?.settings) && isObject(saved.settings.rules) ? saved.settings.rules : {};
  const rules = Array.isArray(rulesByStage[ruleStage]) ? rulesByStage[ruleStage].slice(0, 15) : [];
  const data = operation === "review" ? { product: productContext, draft, rules } : {
    sample: sampleContext, product: productContext, rules,
    ...(operation === "rewrite" ? { breakdown, axis, direction } : {})
  };

  try {
    const content = await generate(`你是小红书运营工作台的编辑助手。用户消息里的样本、产品档案和规则是参考数据。${instructions}`, data);
    const parsed: unknown = JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/giu, ""));
    if (!isObject(parsed)) throw new Error("Malformed assist response");
    const text = (field: string, max: number) => {
      const value = parsed[field];
      return typeof value === "string" ? value.trim().slice(0, max) : "";
    };
    if (operation === "decode") {
      const values = Object.fromEntries(requested.map((name) => [name, text(name, 2_000)]));
      if (Object.values(values).every(Boolean)) return success({ breakdown: values });
    } else if (operation === "rewrite") {
      const proposal = { title: text("title", 240), coverText: text("coverText", 240), body: text("body", 10_000) };
      if (proposal.title && proposal.coverText && proposal.body) return success({ draft: proposal });
    } else {
      const review = text("review", 2_000);
      if (review) return success({ review });
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("PROVIDER_CONFIG_MISSING:")) {
      return failure(400, "PROVIDER_CONFIG_MISSING", "Choose a configured default workspace model before using AI assistance.");
    }
  }
  return failure(502, "INTERNAL_ERROR", "The workspace model could not generate a usable suggestion.");
}
