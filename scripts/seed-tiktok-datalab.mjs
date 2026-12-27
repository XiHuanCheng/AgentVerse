#!/usr/bin/env node
// Node 24: node scripts/seed-tiktok-datalab.mjs [new-file.sqlite]
// Offline rehearsal, all money in THB. Never write into an existing datasource.
import assert from "node:assert/strict";
import { closeSync, existsSync, mkdirSync, openSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { queryOps } from "../apps/api/src/platform-ops-data.ts";
import { tkAnalysis, tkTables, tkTotals } from "../apps/web/src/features/datalab/operations/tiktok-data.ts";

const money = n => Math.round(n * 100) / 100;

// Recover the actual refund amount from the same cost model as makeListing.
// Some orders were discounted. Multiplying refund count by list price overstates the loss.
function financials(row, price, usdRate) {
  const cost = row.orders * (price * .55 + 2.2 / usdRate);
  const refundAmount = money(row.revenue - cost - row.profit);
  assert(refundAmount >= 0 && refundAmount <= row.refunds * price);
  return {
    refunds: row.refunds, refundAmount, revenue: row.revenue, profit: row.profit,
    adSpend: row.adSpend, commission: row.commission, net: money(row.profit - row.adSpend - row.commission),
  };
}

export function buildTikTokTables() {
  const { shops, creators, assets } = tkTables;
  const target = tkTables.products[0];
  const filter = { platform: "tiktok", shopId: target.shopId, days: 7 };
  const shop = queryOps(filter);
  const { usdRate } = shop.shops.find(s => s.id === target.shopId);
  const offset = n => new Date(Date.parse(shop.startDate) + n * 86400000).toISOString().slice(0, 10);
  const dates = {
    previous: { weekStart: offset(-7), weekEnd: offset(-1) },
    current: { weekStart: shop.startDate, weekEnd: shop.endDate },
  };
  const performance = tkTables.performance.map(row => ({ ...row, ...dates[row.period] }));
  const settlements = tkAnalysis.rows.map(row => ({ id: row.id, ...financials(row, target.price, usdRate) }));

  // The other five products give the shop-wide ranking context. This last table
  // is already aggregated, so never add it to the 30 material × audience rows.
  const products = shop.groups.product.map(({ id, name, detail, metrics }) => {
    if (id === target.productId) return target;
    // No discounts during the latest week, and one item sold per order.
    const price = metrics.revenue / metrics.orders;
    assert(Number.isInteger(price) && price > 0);
    return { shopId: target.shopId, productId: id, name, spec: detail, price };
  });
  const weekly = [];
  for (const { shopId, productId, price } of products) {
    for (const channel of shop.channels) {
      const data = queryOps({ ...filter, productId, channel });
      for (const [period, source] of [["previous", data.previous], ["current", data.totals]]) {
        let row = source;
        if (productId === target.productId) {
          row = tkTotals(tkAnalysis.rows.filter(r => r.period === period && r.channel === channel));
          for (const key of ["views", "clicks", "orders", "revenue", "refunds", "adSpend", "commission", "profit"]) {
            assert.equal(row[key], source[key], "Dashboard disagrees with alert sample for " + key);
          }
        }
        const { views, clicks, carts, checkouts, orders } = row;
        weekly.push({
          shopId, productId, channel, period, ...dates[period],
          views, clicks, carts, checkouts, orders, ...financials(row, price, usdRate),
        });
      }
    }
  }
  return { shops, products, creators, assets, performance, settlements, sku_channel_weekly: weekly };
}

const financialColumns = `
  refunds INTEGER NOT NULL, refundAmount REAL NOT NULL, revenue REAL NOT NULL, profit REAL NOT NULL,
  adSpend REAL NOT NULL, commission REAL NOT NULL, net REAL NOT NULL`;
const weeklyColumns = `
  period TEXT NOT NULL CHECK(period IN ('current', 'previous')), weekStart TEXT NOT NULL, weekEnd TEXT NOT NULL,
  views INTEGER NOT NULL, clicks INTEGER NOT NULL, carts INTEGER NOT NULL, checkouts INTEGER NOT NULL, orders INTEGER NOT NULL`;
const schema = `
  CREATE TABLE shops (shopId TEXT PRIMARY KEY, name TEXT NOT NULL, currency TEXT NOT NULL);
  CREATE TABLE products (
    shopId TEXT NOT NULL REFERENCES shops(shopId), productId TEXT NOT NULL, name TEXT NOT NULL,
    spec TEXT NOT NULL, price REAL NOT NULL, PRIMARY KEY (shopId, productId)
  );
  CREATE TABLE creators (
    creatorId TEXT PRIMARY KEY, name TEXT NOT NULL, partnership TEXT NOT NULL, commissionRate REAL NOT NULL
  );
  CREATE TABLE assets (
    assetId TEXT PRIMARY KEY, creatorId TEXT NOT NULL REFERENCES creators(creatorId), name TEXT NOT NULL,
    channel TEXT NOT NULL, shopId TEXT NOT NULL, productId TEXT NOT NULL,
    FOREIGN KEY (shopId, productId) REFERENCES products(shopId, productId)
  );
  CREATE TABLE performance (
    id TEXT PRIMARY KEY, assetId TEXT NOT NULL REFERENCES assets(assetId), audience TEXT NOT NULL,
    completed INTEGER NOT NULL, ${weeklyColumns}, UNIQUE(period, assetId, audience)
  );
  CREATE TABLE settlements (id TEXT PRIMARY KEY REFERENCES performance(id), ${financialColumns});
  CREATE TABLE sku_channel_weekly (
    shopId TEXT NOT NULL, productId TEXT NOT NULL, channel TEXT NOT NULL, ${weeklyColumns}, ${financialColumns},
    PRIMARY KEY (shopId, productId, channel, period),
    FOREIGN KEY (shopId, productId) REFERENCES products(shopId, productId)
  );
`;

export function seedTikTokDataLab(path) {
  const tables = buildTikTokTables();
  const output = resolve(path);
  mkdirSync(dirname(output), { recursive: true });
  closeSync(openSync(output, "wx"));
  const db = new DatabaseSync(output);
  try {
    db.exec("PRAGMA foreign_keys = ON; BEGIN;" + schema);
    for (const [table, rows] of Object.entries(tables)) {
      const keys = Object.keys(rows[0]);
      const insert = db.prepare(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`);
      for (const row of rows) insert.run(...keys.map(key => row[key]));
    }
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    db.exec("COMMIT");
  } finally {
    db.close();
  }
  return output;
}

if (process.argv[1] && !relative(process.argv[1], fileURLToPath(import.meta.url))) {
  if (process.argv.length > 3) throw new Error("Usage: node scripts/seed-tiktok-datalab.mjs [new-file.sqlite]");
  const fixture = fileURLToPath(new URL("../storage/fixtures/tiktok-shop-th.sqlite", import.meta.url));
  if (!process.argv[2] && existsSync(fixture)) console.log("Keeping existing fixture", fixture);
  else console.log(seedTikTokDataLab(process.argv[2] ?? fixture));
}
