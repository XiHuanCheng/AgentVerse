import { mkdtempSync, rmSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { createMetadataStore, createVerifiedTestIdentity } from "@datafoundry/metadata";
import { expect, it } from "vitest";
import { handleConfigApiRequest, type ConfigApiContext } from "./config-api.js";
import { SHOP_REVIEW_DEMO_KIND } from "./shop-review-demo.js";
import { getShopReview } from "./shop-review-workflow.js";

function uploadFixture() {
  const form = new FormData();
  form.set("action", "import");
  form.set("storeName", "通勤用品自营店");
  const dates = Array.from({ length: 14 }, (_, day) => `2024-01-${String(day + 1).padStart(2, "0")}`);
  const rows = dates.map((date, day) => `${date},${day < 7 ? 20 : 16}`);
  form.set("productFile", new Blob(["date,sku,productName,paidUnits\n", rows.map((row) => row.replace(",", ",bag,通勤包,")).join("\n")]), "商品日报.csv");
  form.set("shopFile", new Blob(["date,paidUnits,visitors,payingBuyers,buyerMemo\n", rows.map((row, day) => `${row},100,${day < 7 ? 10 : 8},never-store-ignored`).join("\n")]), "店铺日报.csv");
  return form;
}

it("projects the confirmed demo report into the scoped, read-only rectification workbench", async () => {
  const root = mkdtempSync(join(tmpdir(), "datalab-demo-rectification-"));
  const metadataStore = await createMetadataStore({ database_path: join(root, "metadata.sqlite") });
  try {
    const identity = await createVerifiedTestIdentity(metadataStore);
    const otherIdentity = await createVerifiedTestIdentity(metadataStore);
    const taskId = "demo-report";
    const sessionId = "demo-session";
    const path = "/api/v1/xhs-workbench/rectifications";
    const key = { kind: SHOP_REVIEW_DEMO_KIND, id: sessionId, user_id: identity.userId, workspace_id: identity.workspaceId } as const;
    const payload = {
      report: { id: taskId, revision: 2 },
      analysis: {
        primaryMetric: "paidOrders",
        products: [{ sku: "trail-bag", name: "轻量通勤包", baseline: 100, current: 80 }],
        metrics: [{ key: "conversion", source: "shop", baseline: 2.76, current: 2.19 }]
      },
      draft: { diagnosis: "支付转化率下降。", action: "按复盘建议换素材。", replacementCreative: "新素材" },
      inspection: {
        storeName: "山径日用店",
        baseline: { startDate: "2026-09-07", endDate: "2026-09-13" },
        comparison: { startDate: "2026-09-14", endDate: "2026-09-20" },
        summary: "支付订单数环比下降。",
        sales: { baseline: 200, current: 160 }
      }
    };
    const save = async (state: Record<string, unknown>) => await metadataStore.configResources.upsert({ ...key, name: "模拟店铺复盘", payload: state });
    const request = (actor = identity, pathname = path, body?: Record<string, unknown>) => {
      const incoming = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
        method: body ? "POST" : "GET", url: pathname, headers: { "content-type": "application/json" }
      }) as IncomingMessage;
      return handleConfigApiRequest(incoming, pathname, { ...actor, metadataStore } as unknown as ConfigApiContext);
    };

    await save(payload);
    const empty = { status: 200, body: { data: { records: [] } } };
    expect(await request()).toMatchObject(empty);
    await save({ ...payload, approvedRevision: 1 });
    expect(await request()).toMatchObject(empty);

    const approvedAt = "2026-12-09T09:00:00Z";
    const approved = { ...payload, approvedRevision: 2, approvedAt, approvedBy: "运营负责人" };
    const pendingRecord = {
      taskId, reportId: taskId, sessionId, simulation: true, status: "pending", sku: "trail-bag",
      createdAt: approvedAt, approvedAt, createdBy: "运营负责人",
      draft: { target: "轻量通勤包", replacementCreative: "新素材", action: "按复盘建议换素材。" },
      evidence: { shopSales: [{ key: "paidOrders", baseline: 200, current: 160 }] }
    };
    await save(approved);
    expect(await request()).toMatchObject({ status: 200, body: { data: { records: [pendingRecord] } } });
    expect(await request(otherIdentity)).toMatchObject(empty);
    expect(await request({ ...identity, workspaceId: otherIdentity.workspaceId })).toMatchObject(empty);

    const before = await metadataStore.configResources.find(key);
    expect(await request(identity, `${path}/${taskId}`, { note: "不能手工登记模拟任务" })).toMatchObject({ status: 404 });
    expect(await metadataStore.configResources.find(key)).toEqual(before);

    const execution = { beforeCreative: "原素材", afterCreative: "新素材", executedAt: "2026-12-09T09:30:00Z",
      profileName: "workspace-model", toolCallId: "demo-execution-tool-call" };
    await save({ ...approved, execution });
    expect(await request()).toMatchObject({
      status: 200, body: { data: { records: [{ ...pendingRecord, status: "executed", execution }] } }
    });
  } finally {
    await metadataStore.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it("requires report acceptance and a chat request before creating one scoped rectification task", async () => {
  const root = mkdtempSync(join(tmpdir(), "datalab-shop-review-"));
  const database_path = join(root, "metadata.sqlite");
  let metadataStore = await createMetadataStore({ database_path });
  const identity = await createVerifiedTestIdentity(metadataStore);
  const otherIdentity = await createVerifiedTestIdentity(metadataStore);
  const scope = { ...identity, sessionId: "thread-shop-review-test" };
  const pathname = `/api/v1/sessions/${scope.sessionId}/shop-review`;

  const request = async (body?: FormData | Record<string, unknown>, actor = identity, path = pathname) => {
    const headers: Record<string, string> = {};
    let content: Uint8Array[] = [];
    if (body instanceof FormData) {
      const multipart = new Request("http://localhost", { method: "POST", body });
      headers["content-type"] = multipart.headers.get("content-type")!;
      content = [Buffer.from(await multipart.arrayBuffer())];
    } else if (body) {
      headers["content-type"] = "application/json";
      content = [Buffer.from(JSON.stringify(body))];
    }
    const message = Object.assign(Readable.from(content), { method: body ? "POST" : "GET", url: path, headers }) as IncomingMessage;
    return handleConfigApiRequest(message, path, { ...actor, metadataStore } as unknown as ConfigApiContext);
  };

  const read = async () => await getShopReview(metadataStore, scope);
  try {
    const rectificationsPath = "/api/v1/xhs-workbench/rectifications";
    const list = (actor = identity) => request(undefined, actor, rectificationsPath);
    expect(await request()).toMatchObject({ body: { data: { state: null } } });
    expect(await list()).toMatchObject({ status: 200, body: { data: { records: [] } } });
    expect(await request(uploadFixture())).toMatchObject({ status: 200, body: { data: { state: { stage: "imported" } } } });
    const imported = (await read())!;
    expect(imported.analysis).toBeUndefined();
    expect(imported.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "shop", filename: "店铺日报.csv" }),
      expect.objectContaining({ kind: "product", filename: "商品日报.csv" })
    ]));
    expect(JSON.stringify(await request())).not.toContain("normalizedSources");
    const storeKey = { id: scope.sessionId, user_id: identity.userId, workspace_id: identity.workspaceId, kind: "xhs-shop-review" as const };
    expect(JSON.stringify((await metadataStore.configResources.find(storeKey))?.payload)).not.toContain("never-store-ignored");
    expect(await request({ action: "generate_report", importId: imported.importId })).toMatchObject({ status: 409 });
    expect(await request({ action: "analyze", importId: "old-data" })).toMatchObject({ status: 409 });
    expect(await request({ action: "analyze", importId: imported.importId })).toMatchObject({
      status: 200, body: { data: { state: { stage: "analyzed", analysis: { signal: "decline" } } } }
    });
    expect(await request({ action: "generate_report", importId: imported.importId })).toMatchObject({ status: 200 });
    const report = (await read())!.report!;
    expect(report.html).toContain("通勤用品自营店");
    expect(report.html).toContain("店铺日报.csv");
    const draft = { target: "通勤包", action: "核对商品主图", owner: "运营", dueDate: "2026-02-01", metric: "支付转化率" };
    const accept = { action: "accept_report", reportId: report.id };
    const saveDraft = { action: "save_action", reportId: report.id, revision: 1, draft };
    const startRectification = { action: "request_rectification", reportId: report.id, revision: 1, text: "请发起整改" };
    const confirm = { action: "confirm_rectification", reportId: report.id, revision: 1, requestId: "missing" };
    expect(await request(saveDraft)).toMatchObject({ status: 409 });
    expect(await request(startRectification)).toMatchObject({ status: 409 });
    expect(await request(confirm)).toMatchObject({ status: 409 });
    expect(await request({ ...accept, reportId: "older-report" })).toMatchObject({ status: 409 });
    expect(await request({ action: "confirm_action", reportId: report.id, revision: 1 })).toMatchObject({ status: 409 });
    expect(await request(accept, otherIdentity)).toMatchObject({ status: 409 });
    const [accepted, duplicateAcceptance] = await Promise.all([request(accept), request(accept)]);
    expect(accepted).toMatchObject({ status: 200 });
    expect(accepted).toEqual(duplicateAcceptance);
    const reportAcceptance = (await read())?.reportAcceptance;
    expect(reportAcceptance).toMatchObject({ reportId: report.id, confirmedBy: expect.any(String), confirmedAt: expect.any(String) });
    expect(await request(uploadFixture())).toMatchObject({ status: 409 });
    expect(await request({ ...startRectification, text: "  " })).toMatchObject({ status: 400 });
    expect(await request(confirm)).toMatchObject({ status: 409 });
    expect(await request(startRectification)).toMatchObject({ status: 200 });
    const staleRequestId = (await read())!.rectificationRequest!.id;
    expect((await read())?.rectificationTask).toBeUndefined();
    expect(await request({ ...saveDraft, draft: { ...draft, dueDate: "2026-02-30" } })).toMatchObject({ status: 400 });
    expect(await request(saveDraft)).toMatchObject({
      status: 200, body: { data: { state: { action: { revision: 2, draft } } } }
    });
    expect((await read())?.rectificationRequest).toBeUndefined();
    expect(await request({ ...confirm, requestId: staleRequestId })).toMatchObject({ status: 409 });
    expect(await request({ ...confirm, revision: 2, requestId: staleRequestId })).toMatchObject({ status: 409 });
    const revisedRequest = { ...startRectification, revision: 2, text: "请按本次复盘意见发起整改。" };
    const [initiated, duplicateRequest] = await Promise.all([request(revisedRequest), request(revisedRequest)]);
    expect(initiated).toMatchObject({ status: 200 });
    expect(initiated).toEqual(duplicateRequest);
    const rectificationRequest = (await read())!.rectificationRequest!;
    expect(rectificationRequest).toMatchObject({ id: expect.any(String), reportId: report.id, revision: 2, text: revisedRequest.text });
    expect((await read())?.rectificationTask).toBeUndefined();
    expect(await list()).toMatchObject({ status: 200, body: { data: { records: [] } } });

    await metadataStore.close();
    metadataStore = await createMetadataStore({ database_path });
    expect(await read()).toMatchObject({ stage: "report_ready", report, reportAcceptance, rectificationRequest });
    expect(await request(undefined, otherIdentity)).toMatchObject({ body: { data: { state: null } } });
    expect(await getShopReview(metadataStore, { ...scope, workspaceId: otherIdentity.workspaceId })).toBeNull();
    const confirmRevision = { ...confirm, revision: 2, requestId: rectificationRequest.id };
    expect(await request(confirmRevision, otherIdentity)).toMatchObject({ status: 409 });
    expect(await request({ ...confirmRevision, reportId: "older-report" })).toMatchObject({ status: 409 });
    const [confirmed, retry] = await Promise.all([request(confirmRevision), request(confirmRevision)]);
    expect(confirmed).toMatchObject({ status: 200 });
    expect(confirmed).toEqual(retry);
    const rectificationTask = (await read())!.rectificationTask!;
    expect(rectificationTask).toMatchObject({ id: expect.any(String), status: "pending", reportId: report.id, revision: 2, requestId: rectificationRequest.id, draft, createdBy: expect.any(String), createdAt: expect.any(String) });
    expect(await read()).toMatchObject({ stage: "confirmed", report, action: { revision: 2, draft, confirmation: { confirmedBy: rectificationTask.createdBy, confirmedAt: rectificationTask.createdAt } } });
    await metadataStore.close();
    metadataStore = await createMetadataStore({ database_path });
    expect((await read())?.rectificationTask).toEqual(rectificationTask);
    expect(await request(confirmRevision)).toEqual(confirmed);
    expect(await request(uploadFixture())).toMatchObject({ status: 409 });
    expect(await request({ ...saveDraft, revision: 2 })).toMatchObject({ status: 409 });

    const productKey = JSON.stringify(["通勤用品自营店", "product", "bag"]);
    const pendingRecord = {
      taskId: rectificationTask.id, sessionId: scope.sessionId, reportId: report.id, storeName: "通勤用品自营店",
      productKey, target: "通勤包", targetScope: "product", sku: "bag", productName: "通勤包", status: "pending", draft,
      evidence: {
        baseline: { startDate: "2024-01-01", endDate: "2024-01-07" }, comparison: { startDate: "2024-01-08", endDate: "2024-01-14" },
        shopSales: [{ key: "paidUnits", baseline: 140, current: 112 }], shopConversion: { baseline: 10, current: 8 },
        productSales: { key: "paidUnits", baseline: 140, current: 112 }
      }
    };
    expect(await list()).toMatchObject({ status: 200, body: { data: { records: [pendingRecord] } } });
    expect(JSON.stringify(await list())).not.toMatch(/normalizedSources|<!doctype/i);
    const otherWorkspace = { ...identity, workspaceId: `${identity.workspaceId}-another` };
    const taskPath = `${rectificationsPath}/${encodeURIComponent(rectificationTask.id)}`;
    const execution = { note: "已发布新版主图，保留原价格。" };
    for (const actor of [otherIdentity, otherWorkspace]) {
      expect(await list(actor)).toMatchObject({ status: 200, body: { data: { records: [] } } });
      expect(await request(execution, actor, taskPath)).toMatchObject({ status: 404 });
    }
    expect(await request({ note: " " }, identity, taskPath)).toMatchObject({ status: 400 });
    const [recorded, retryRecording] = await Promise.all([request(execution, identity, taskPath), request(execution, identity, taskPath)]);
    expect(recorded).toMatchObject({ status: 200, body: { data: { record: {
      ...pendingRecord, status: "recorded", execution: { ...execution, recordedBy: rectificationTask.createdBy, recordedAt: expect.any(String) }
    } } } });
    expect(recorded).toEqual(retryRecording);
    expect(await request({ note: "其他记录" }, identity, taskPath)).toMatchObject({ status: 409 });
    await metadataStore.close();
    metadataStore = await createMetadataStore({ database_path });
    expect(await list()).toMatchObject({ status: 200, body: { data: { records: [{ ...pendingRecord, status: "recorded", execution }] } } });
    expect((await read())?.rectificationTask).toMatchObject({ ...rectificationTask, status: "recorded", execution });

    // Restore the same review as it was stored by the earlier action-confirmation flow.
    const resource = (await metadataStore.configResources.find(storeKey))!;
    const { reportAcceptance: _acceptance, rectificationRequest: _request, rectificationTask: _task, ...legacy } = resource.payload as NonNullable<Awaited<ReturnType<typeof read>>>;
    await metadataStore.configResources.upsert({ ...storeKey, name: resource.name, payload: legacy, expected_revision: resource.revision });
    const legacyConfirmation = legacy.action?.confirmation;
    expect(await read()).toMatchObject({ stage: "confirmed", action: { revision: 2, draft, confirmation: legacyConfirmation } });
    expect(await request({ action: "confirm_action", reportId: report.id, revision: 2 })).toMatchObject({ status: 200 });
    expect((await read())?.rectificationTask).toBeUndefined();
    const legacyTaskId = `legacy-${report.id}`;
    const legacyRecord = { ...pendingRecord, taskId: legacyTaskId, createdBy: legacyConfirmation?.confirmedBy, createdAt: legacyConfirmation?.confirmedAt };
    expect(await list()).toMatchObject({ status: 200, body: { data: { records: [legacyRecord] } } });
    expect(await request(accept)).toMatchObject({ status: 200 });
    expect(await request(revisedRequest)).toMatchObject({ status: 200 });
    const legacyRequestId = (await read())!.rectificationRequest!.id;
    expect(await request({ ...confirmRevision, requestId: legacyRequestId })).toMatchObject({ status: 200 });
    expect((await read())?.action?.confirmation).toEqual(legacyConfirmation);
    expect((await read())?.rectificationTask?.id).toBe(legacyTaskId);
    expect(await request(execution, identity, `${rectificationsPath}/${legacyTaskId}`)).toMatchObject({
      status: 200, body: { data: { record: { ...legacyRecord, status: "recorded", execution } } }
    });

    await metadataStore.sessions.delete({ user_id: identity.userId, session_id: scope.sessionId });
    expect(await read()).toBeNull();
    expect(await list()).toMatchObject({ status: 200, body: { data: { records: [] } } });
  } finally {
    await metadataStore.close();
    rmSync(root, { recursive: true, force: true });
  }
});
