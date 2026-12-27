import { describe, expect, it, vi } from "vitest";

vi.mock("node:sqlite", () => ({ DatabaseSync: class {} }));

import { LongTermMemoryRepository, type LongTermMemoryRecord, type MetadataDatabase } from "@datafoundry/metadata";
import {
  containsSensitiveMemoryText,
  DeterministicLongTermMemoryExtractor,
  LongTermMemoryService,
} from "./long-term-memory.js";

function createInMemoryDb() {
  const rows = new Map<string, Record<string, unknown>>();
  const db = {
    async transaction<T>(fn: () => Promise<T> | T): Promise<T> {
      return await fn();
    },
    prepare(sql: string) {
      return {
        async run(...params: unknown[]) {
          if (sql.includes("INSERT INTO long_term_memories")) {
            const [id, user_id, scope, session_id, datasource_id, kind, content_json, content_text, memory_hash, confidence, source, source_run_id, created_at, updated_at] = params;
            const existing = [...rows.values()].find(r => r.user_id === user_id && r.memory_hash === memory_hash);
            const targetId = existing ? String(existing.id) : String(id);
            rows.set(`${user_id}:${targetId}`, {
              id: targetId,
              user_id,
              scope,
              session_id,
              datasource_id,
              kind,
              content_json,
              content_text,
              memory_hash,
              confidence,
              status: "active",
              source,
              source_run_id,
              created_at: existing ? existing.created_at : created_at,
              updated_at,
            });
            return { changes: 1 };
          }
          if (sql.includes("DELETE FROM long_term_memories")) {
            const [user_id, id] = params;
            const existed = rows.delete(`${user_id}:${id}`);
            return { changes: existed ? 1 : 0 };
          }
          return { changes: 1 };
        },
        async get(...params: unknown[]) {
          if (sql.includes("memory_hash = ?")) {
            const [user_id, hash] = params;
            return [...rows.values()].find(r => r.user_id === user_id && r.memory_hash === hash);
          }
          const [user_id, id] = params;
          return rows.get(`${user_id}:${id}`);
        },
        async all(...params: unknown[]) {
          const user_id = params[0];
          return [...rows.values()].filter(r => r.user_id === user_id);
        },
      };
    },
  } as unknown as MetadataDatabase;
  return new LongTermMemoryRepository(db);
}

describe("home business long-term memory extraction & Chinese recall", () => {
  it("extracts cross-border shop profile and compliance rules while filtering secrets", async () => {
    const repo = createInMemoryDb();
    const service = new LongTermMemoryService({
      extractor: new DeterministicLongTermMemoryExtractor({ businessChat: true }),
      repository: repo,
    });

    const profileExtracted = await service.extractAndPersist({
      userId: "u-1",
      sessionId: "s-1",
      runId: "r-1",
      currentUserRecord: {
        id: "m-1",
        user_id: "u-1",
        session_id: "s-1",
        run_id: "r-1",
        position: 1,
        role: "user",
        source: "client",
        content_text: "我们主营亚马逊日本站家居地毯类目，使用 FBA 发货",
        content_json: "{}",
        content_hash: "h-1",
        created_at: "2026-12-23T00:00:00Z",
      },
      assistantRecords: [],
    });
    expect(profileExtracted).toHaveLength(1);
    expect(profileExtracted[0]?.kind).toBe("shop_profile");

    const ruleExtracted = await service.extractAndPersist({
      userId: "u-1",
      sessionId: "s-1",
      runId: "r-2",
      currentUserRecord: {
        id: "m-2",
        user_id: "u-1",
        session_id: "s-1",
        run_id: "r-2",
        position: 2,
        role: "user",
        source: "client",
        content_text: "五点描述严禁虚构环保认证，客服一律用敬语",
        content_json: "{}",
        content_hash: "h-2",
        created_at: "2026-12-23T00:01:00Z",
      },
      assistantRecords: [],
    });
    expect(ruleExtracted).toHaveLength(1);
    expect(ruleExtracted[0]?.kind).toBe("business_rule");

    expect(containsSensitiveMemoryText("我的 api_key 是 sk-123")).toBe(true);
    expect(containsSensitiveMemoryText("主营越南 Shopee 家居收纳")).toBe(false);
  });

  it("recalls Chinese 2-gram matches, mixed CJK+ASCII terms, and pinned manual rules without keyword overlap", async () => {
    const repo = createInMemoryDb();
    const manualRule: LongTermMemoryRecord = await repo.upsert({
      id: "ltm:manual:1",
      user_id: "u-1",
      scope: "user",
      kind: "business_rule",
      content_text: "物流延误邮件绝不承诺未确认的到货日期",
      confidence: 1,
      source: "manual",
    });
    await repo.upsert({
      id: "ltm:fact:1",
      user_id: "u-1",
      scope: "user",
      kind: "product_fact",
      content_text: "主力硅藻泥地垫海外仓补货周期为25天，关注ACOS与退款比例",
      confidence: 0.85,
      source: "auto",
    });

    // Query mixes continuous Chinese ("看看上个月退款率") and attached ASCII ("亚马逊ACOS太高")
    const hits = await repo.listRelevant({
      user_id: "u-1",
      query: "亚马逊ACOS太高，看看上个月退款率和补货建议",
      limit: 6,
    });
    expect(hits.map(h => h.id)).toContain("ltm:fact:1");
    // Pinned manual business_rule is also recalled even with zero lexical overlap!
    expect(hits.map(h => h.id)).toContain(manualRule.id);

    const listed = await repo.listByUser({ user_id: "u-1" });
    expect(listed).toHaveLength(2);

    const deleted = await repo.delete({ user_id: "u-1", memory_id: manualRule.id });
    expect(deleted).toBe(true);
    expect(await repo.listByUser({ user_id: "u-1" })).toHaveLength(1);
  });
});
