import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { tkAnalysis } from "../apps/web/src/features/datalab/operations/tiktok-data.ts";
import { queryOps } from "../apps/api/src/platform-ops-data.ts";
import { seedTikTokDataLab } from "./seed-tiktok-datalab.mjs";

test("TikTok SQL joins reproduce the alert and the shop without duplicating orders", () => {
  const directory = mkdtempSync(join(tmpdir(), "tk-demo-"));
  const file = seedTikTokDataLab(join(directory, "sample.sqlite"));
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    assert.throws(() => seedTikTokDataLab(file), { code: "EEXIST" });
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    const weeks = db.prepare(`
      SELECT period, COUNT(*) AS n, COUNT(DISTINCT p.id) AS ids, SUM(orders) AS orders,
        ROUND(100.0 * SUM(orders) / SUM(clicks), 2) AS clickConversion,
        ROUND(SUM(net), 2) AS net, ROUND(SUM(refundAmount), 2) AS refunded
      FROM performance p JOIN settlements s USING(id) JOIN assets a USING(assetId)
        JOIN creators c USING(creatorId) JOIN products k USING(shopId, productId)
        JOIN shops b USING(shopId)
      GROUP BY period`).all();
    assert.equal(weeks.length, 2);
    for (const week of weeks) {
      assert.equal(week.n, 15);
      assert.equal(week.ids, week.n);
      for (const key of ["orders", "clickConversion", "net"]) assert.equal(week[key], tkAnalysis[week.period][key]);
      assert.equal(week.refunded, week.period === "current" ? 1197 : 3072.3);
    }
    const shop = queryOps({ platform: "tiktok", shopId: "tiktok-th", days: 7 });
    const totals = db.prepare(`
      SELECT period, COUNT(*) AS n, COUNT(DISTINCT productId) AS products, COUNT(DISTINCT channel) AS channels,
        SUM(orders) AS orders, SUM(refunds) AS refunds, ROUND(SUM(revenue), 2) AS revenue
      FROM sku_channel_weekly JOIN products USING(shopId, productId) GROUP BY period`).all();
    assert.equal(totals.length, 2);
    for (const row of totals) {
      assert.equal(row.n, 24);
      assert.equal(row.products, 6);
      assert.equal(row.channels, 4);
      const expected = row.period === "current" ? shop.totals : shop.previous;
      for (const key of ["orders", "refunds", "revenue"]) assert.equal(row[key], expected[key]);
    }
  } finally {
    db.close();
    unlinkSync(file);
    rmdirSync(directory);
  }
});
