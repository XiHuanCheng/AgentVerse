import type { IncomingMessage } from "node:http";
import {
  advancePlatformOps,
  getPlatformOps,
  getPlatformOpsIndex,
  parseOpsCommand,
  PlatformOpsError,
  queryPlatformOps
} from "../../platform-ops.js";
import { fail, methodNotAllowed, ok } from "../../routes/results.js";
import type { ConfigApiContext, ConfigApiResponse } from "../../routes/types.js";
import { newSessionKind } from "../../run-input.js";
import {
  advanceShopReviewDemo,
  getShopReviewDemo,
  parseShopReviewDemoCommand,
  SHOP_REVIEW_DEMO_KIND,
  ShopReviewDemoError
} from "../../shop-review-demo.js";

type Workspace = Pick<Required<ConfigApiContext>, "metadataStore" | "userId" | "workspaceId">;
type ReadBody = (request: IncomingMessage) => Promise<Record<string, unknown>>;
type Services = Pick<Parameters<typeof advancePlatformOps>[0], "transaction" | "resolveModel"> & {
  readBody: ReadBody;
};

export async function dataLabHistory(context: Workspace, kind: "general" | "datalab", ids: string[]) {
  const { metadataStore, userId, workspaceId } = context;
  const reviews = new Set(kind === "general" ? [] : (await metadataStore.configResources.list({
    kind: SHOP_REVIEW_DEMO_KIND, user_id: userId, workspace_id: workspaceId
  })).map(({ id }) => id));
  const ops = await getPlatformOpsIndex(metadataStore, context, ids);
  return {
    visible: (id: string) => ops.get(id) !== "other",
    template(id: string) {
      if (ops.get(id) === "local") return { taskTemplate: "platform-ops-demo" as const };
      if (reviews.has(id)) return { taskTemplate: "shop-review-demo" as const };
      return {};
    }
  };
}

function isDataLabDemo(action?: string): action is "shop-review-demo" | "platform-ops-demo" {
  return action === "shop-review-demo" || action === "platform-ops-demo";
}

// Session records are user-scoped. Run the workspace check even on shared
// session routes (rename, feedback, export, deletion) before dispatching them.
export async function dataLabSessionRoute(
  request: IncomingMessage,
  context: Workspace,
  segments: string[],
  services: Services
) {
  const [sessionId, action] = segments;
  if (!sessionId) return;
  const { metadataStore, userId } = context;
  const owner = (await getPlatformOpsIndex(metadataStore, context, [sessionId])).get(sessionId);
  if (owner === "other") return fail(404, "RESOURCE_NOT_FOUND", "Session not found.");
  if (!isDataLabDemo(action) && action !== "shop-review" && action !== "mock-operations") return;
  if (owner && action !== "platform-ops-demo") {
    return fail(409, "CONFLICT", "请在普通数据任务中使用此功能。");
  }
  const existing = await metadataStore.sessions.find({ user_id: userId, session_id: sessionId });
  if ((existing?.session_kind ?? newSessionKind(sessionId, undefined)) === "general") {
    return fail(409, "CONFLICT", "Open a DataLab session to use this workflow.");
  }
  if (isDataLabDemo(action) && segments.length === 2) {
    return dataLabDemo(request, context, sessionId, action, services);
  }
}

function demoError(error: unknown): ConfigApiResponse {
  if (error instanceof ShopReviewDemoError || error instanceof PlatformOpsError) {
    const code = error.status === 400 ? "BAD_REQUEST" : error.status === 409 ? "CONFLICT" : "INTERNAL_ERROR";
    return fail(error.status, code, error.message);
  }
  const message = error instanceof Error ? error.message : String(error);
  if (message.startsWith("PROVIDER_CONFIG_MISSING:")) {
    return fail(400, "PROVIDER_CONFIG_MISSING", "请选择或配置当前工作区中支持工具调用的模型。");
  }
  throw error;
}

export async function platformOpsQuery(request: IncomingMessage, context: Workspace, read: ReadBody) {
  if (request.method !== "POST") return methodNotAllowed();
  try {
    return ok(await queryPlatformOps(context.metadataStore, context, await read(request)));
  } catch (error) {
    return demoError(error);
  }
}

async function dataLabDemo(
  request: IncomingMessage,
  context: Workspace,
  sessionId: string,
  action: "shop-review-demo" | "platform-ops-demo",
  { readBody, transaction, resolveModel }: Services
): Promise<ConfigApiResponse> {
  const { metadataStore: metadata, userId, workspaceId } = context;
  const scope = { sessionId, userId, workspaceId };
  const ops = action === "platform-ops-demo";
  try {
    if (request.method === "GET") {
      return ok({ state: ops ? await getPlatformOps(metadata, scope) : await getShopReviewDemo(metadata, scope) });
    }
    if (request.method !== "POST") return methodNotAllowed();
    const body = await readBody(request);
    const input = { metadata, scope, transaction, resolveModel };
    const state = ops
      ? await advancePlatformOps({ ...input, command: parseOpsCommand(body) })
      : await advanceShopReviewDemo({ ...input, command: parseShopReviewDemoCommand(body) });
    return ok({ state });
  } catch (error) {
    return demoError(error);
  }
}
