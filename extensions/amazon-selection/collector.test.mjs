import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { Window } from "happy-dom";
import { archiveBatches, batchLimit, merge, selection } from "./basket.js";
import { archiveTo, connectArchive, transfer } from "./browser.js";

const source = readFileSync(new URL("extract.js", import.meta.url), "utf8");
function capture(path, html, host = "www.amazon.com") {
  const window = new Window({ url: "https://" + host + path });
  try {
    window.document.body.innerHTML = html;
    return JSON.parse(JSON.stringify(runInNewContext(source, { document: window.document, location: window.location })));
  } finally {
    window.close();
  }
}

test("US search results retain original quotes and only set native prices for dollars", () => {
  const card = '<div data-component-type="s-search-result" data-asin="B001234567"><h2>Door mat</h2>' +
    '<div class="a-price"><span class="a-offscreen">$12.34</span></div>' +
    '<div data-cy="reviews-block"><span class="a-icon-alt">4.3 out of 5 stars</span>' +
    '<span class="s-underline-text">1,416</span></div></div>';
  const other = '<div class="s-result-item" data-asin="B001234568"><h2>Kitchen mat</h2>' +
    '<span class="a-price"><span class="a-offscreen">JPY 980</span></span></div>';
  const { items } = capture("/s?k=doormat&ref=tracking", card + card + other);
  assert.equal(items.length, 2);
  const [first, second] = items;
  assert.equal(first.url, "https://www.amazon.com/dp/B001234567");
  assert.equal(first.price, 12.34);
  assert.equal(first.sourcePrice, 12.34);
  assert.equal(first.currency, "USD");
  assert.equal(first.rating, 4.3);
  assert.equal(first.reviewCount, 1416);
  assert.equal(second.price, undefined);
  assert.equal(second.sourcePrice, 980);
  assert.equal(second.currency, "JPY");
  assert.equal(second.reviewCount, undefined);
  assert.deepEqual(second.negative, []);
  assert.ok(Number.isFinite(Date.parse(second.capturedAt)));
});

test("Japanese best sellers use ASIN from link, Japanese rating scale and currency", () => {
  const { items } = capture("/gp/bestsellers/kitchen", '<div id="p13n-asin-index-0">' +
    '<a href="/jp/dp/B12345678A/ref=123"><div class="p13n-sc-css-line-clamp-3">玄関マット</div></a>' +
    '<span class="a-icon-alt">5つ星のうち4.6</span><span class="p13n-sc-price">￥2,950</span></div>', "www.amazon.co.jp");
  assert.equal(items[0].site, "JP");
  assert.equal(items[0].title, "玄関マット");
  assert.equal(items[0].price, 2950);
  assert.equal(items[0].sourcePrice, 2950);
  assert.equal(items[0].currency, "JPY");
  assert.equal(items[0].rating, 4.6);
});

test("Japanese search and detail pages retain the displayed currency through merges", () => {
  const search = capture("/s?k=mat", '<div data-asin="B123456789" class="s-result-item"><h2>バスマット</h2>' +
    '<span class="a-price"><span class="a-offscreen">1,200 円</span></span></div>', "www.amazon.co.jp");
  const detail = capture("/dp/B123456789", '<h1 id="productTitle">バスマット</h1><div id="corePrice_feature_div">' +
    '<span class="a-price a-text-price"><span class="a-offscreen">USD 16.20</span></span>' +
    '<span class="a-price"><span class="a-offscreen">USD&nbsp;7.90</span><span>USD7.90</span></span></div>', "www.amazon.co.jp");
  const noPrice = capture("/dp/B123456789", '<h1 id="productTitle">バスマット</h1>', "www.amazon.co.jp");
  const rows = [];
  merge(rows, search.items);
  assert.equal(rows[0].item.price, 1200);
  merge(rows, detail.items);
  merge(rows, noPrice.items);
  const [result] = selection(rows).items;
  assert.equal(result.site, "JP");
  assert.equal(result.sourcePrice, 7.90);
  assert.equal(result.currency, "USD");
  assert.equal(Object.hasOwn(result, "price"), false);
});

test("unsupported, ambiguous and invalid price labels never become native prices", () => {
  for (const value of ["CAD 11.50", "12.90", "US$ 8–12", "€ 7,90", "USD 7,90", "JPY 0", "JPY 1200 USD"]) {
    const { items } = capture("/s?k=mat", '<div data-asin="B001234567" class="s-result-item"><h2>Door mat</h2>' +
      '<span class="a-price"><span class="a-offscreen">' + value + '</span></span></div>');
    assert.equal(items[0].sourcePrice, undefined, value);
    assert.equal(items[0].currency, undefined, value);
    assert.equal(items[0].price, undefined, value);
  }
});

test("merge detail with ratings from review pages, drop reviewer information and neutral comments", () => {
  const detail = capture("/dp/B123456789", '<span id="productTitle">Arc mat</span>' +
    '<ul id="feature-bullets"><li>Coir</li><li>Coir</li><li>Outdoor</li></ul>');
  const review = (stars, text) => '<div data-hook="review"><span>Private name</span>' +
    '<i data-hook="review-star-rating">' + stars + ' 星（最高 5 星）</i>' +
    '<p data-hook="reviewText">' + text + '</p></div>';
  const feedback = capture("/product-reviews/B123456789", '<a data-hook="product-link">Arc mat</a>' +
    review(4, "Works well") + review(3, "OK") + review(1, "Too thick") + review(1, "Too thick"));
  const rows = [];
  merge(rows, detail.items);
  merge(rows, feedback.items);
  merge(rows, detail.items);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].item.bullets, ["Coir", "Outdoor"]);
  assert.deepEqual(rows[0].item.positive, ["Works well"]);
  assert.deepEqual(rows[0].item.negative, ["Too thick"]);
  assert.equal(selection(rows).version, 1);
  assert.equal(selection(rows).items.length, 1);
  rows[0].selected = false;
  assert.deepEqual(selection(rows).items, []);
});

test("block login, challenges, unrelated pages and domains without returning any product", () => {
  const title = '<h1 id="productTitle">Arc mat</h1>';
  for (const result of [
    capture("/ap/signin", title),
    capture("/dp/B123456789", '<input id="captchacharacters">' + title),
    capture("/dp/B123456789", title, "www.amazon.com.other.example"),
    capture("/not-a-product", "<p>No results</p>")
  ]) {
    assert.ok(result.error);
    assert.equal(result.items, undefined);
  }
});

test("archive all keeps unselected rows, separates markets and caps count and UTF-8 wire bytes", () => {
  const us = Array.from({ length: 101 }, (_, i) => ({ selected: false, item: { site: "US", asin: String(i) } }));
  const jp = Array.from({ length: 3 }, (_, i) => ({ item: { site: "JP", asin: String(i), title: "浴".repeat(350000) } }));
  const batches = archiveBatches(us, jp);
  assert.deepEqual(batches.map(b => b.items.length), [100, 1, 1, 1, 1]);
  assert.deepEqual(batches.flatMap(b => b.items), [...us, ...jp].map(row => row.item));
  assert.ok(batches.every(b => b.version === 1 && Buffer.byteLength(JSON.stringify(b)) <= batchLimit));
  assert.throws(() => archiveBatches([{ item: { title: "浴".repeat(batchLimit / 2) } }]), /2 MB/);
  assert.deepEqual(archiveBatches([], []), []);
});

// Run the same isolated-world functions Chrome receives. Never open a browser
// or contact a server. Deliberately interleave unrelated acknowledgements.
function mockReceiver(t) {
  const state = { grants: 0, allow: true, tabs: [{ id: 4 }], key: "operator-a", messages: [], focus: 0 };
  const location = new URL("http://localhost:3000");
  const document = { querySelector: () => ({ dataset: { amazonArchiveReceiver: state.key } }) };
  let listener;
  const window = {
    addEventListener: (_, fn) => { listener = fn; },
    removeEventListener: () => { listener = null; },
    postMessage(data, origin) {
      state.messages.push(data);
      const count = data.payload.items.length;
      const ack = (type, requestId, n, from = origin) =>
        listener?.({ source: window, origin: from, data: { type, requestId, count: n } });
      if (data.type === "datafoundry:amazon-archive") {
        ack("DATAFOUNDRY_AMAZON_RECEIVED", data.requestId, 999);
        ack("DATAFOUNDRY_AMAZON_ARCHIVED", "another-request", 999);
        ack("DATAFOUNDRY_AMAZON_ARCHIVED", data.requestId, 999, "https://example.org");
        ack("DATAFOUNDRY_AMAZON_ARCHIVED", data.requestId, state.result ?? count);
      } else ack("DATAFOUNDRY_AMAZON_RECEIVED", undefined, count);
    }
  };
  globalThis.chrome = {
    tabs: { query: async () => state.tabs, update: async () => { state.focus++; } },
    permissions: { request: async () => { state.grants++; return state.allow; } },
    scripting: { executeScript: async ({ target, func, args = [] }) => {
      if (args.length && (target.tabId !== 4 || target.documentIds?.[0] !== "bound-document" || state.closed)) {
        throw new Error("old document closed");
      }
      const result = await runInNewContext("(" + func.toString() + ")(...args)", {
        document, location, window, crypto, setTimeout, clearTimeout, args
      });
      return [{ result, documentId: "bound-document" }];
    } }
  };
  t.after(() => { delete globalThis.chrome; });
  return state;
}

test("archive requests require the original document, receiver and exact committed count", async t => {
  const state = mockReceiver(t);
  const batches = archiveBatches([{ item: { site: "US" } }, { item: { site: "US" } }], [{ item: { site: "JP" } }]);
  const receiver = await connectArchive();
  assert.equal(await archiveTo(receiver, batches), 3);
  assert.notEqual(state.messages[0].requestId, state.messages[1].requestId);
  assert.equal(state.focus, 0);
  for (const n of [0, 1]) {
    state.result = n;
    await assert.rejects(archiveTo(receiver, batches), /未确认/);
  }
  state.result = undefined;
  state.key = "operator-b";
  await assert.rejects(archiveTo(receiver, batches), /未确认/);
  state.closed = true;
  await assert.rejects(archiveTo(receiver, batches), /未确认/);
  assert.equal(state.messages.length, 4);
  assert.equal(state.grants, 1);
});

test("require a unique authorized destination while keeping previous selected-only transfers compatible", async t => {
  const state = mockReceiver(t);
  state.allow = false;
  await assert.rejects(connectArchive(), /未授予/);
  state.allow = true;
  state.tabs.push({ id: 5 });
  await assert.rejects(connectArchive(), /多个/);
  state.tabs.pop();
  state.key = "";
  await assert.rejects(connectArchive(), /更新/);
  assert.equal(state.messages.length, 0);
  const payload = selection([{ selected: true, item: { site: "JP" } }, { selected: false, item: { site: "US" } }]);
  assert.equal(await transfer(payload), 1);
  assert.equal(state.messages[0].type, "datafoundry:amazon-selection");
  assert.equal(state.focus, 1);
});

test("workbench opts in, archives both baskets and saves completed details even after a blocked page", async t => {
  const state = mockReceiver(t);
  const window = new Window();
  globalThis.window = window;
  globalThis.document = window.document;
  t.after(() => { window.close(); delete globalThis.window; delete globalThis.document; });
  document.body.innerHTML = readFileSync(new URL("workspace.html", import.meta.url), "utf8").split("<body>")[1].split("</body>")[0];
  const get = id => document.getElementById(id);
  const sample = (site, asin) => ({
    asin, site, title: "Mat", capturedAt: new Date().toISOString(), url: "https://www.amazon.com/dp/" + asin,
    positive: [], negative: [], bullets: []
  });
  const basket = { site: "US", US: [], JP: [] };
  merge(basket.US, [sample("US", "B000000001"), sample("US", "B000000002")]);
  merge(basket.JP, [sample("JP", "B000000003")]);
  let notify, inbox, done;
  chrome.storage = {
    session: {
      get: async key => key ? { basket } : inbox ?? {},
      set: async () => {},
      remove: async () => { inbox = undefined; done(); }
    },
    onChanged: { addListener: fn => { notify = fn; } }
  };
  function captureNext(asin) {
    inbox = { "capture:next": { site: "JP", items: [sample("JP", asin)] } };
    return new Promise(resolve => {
      done = resolve;
      notify({ "capture:next": { newValue: inbox } }, "session");
    });
  }
  await import("./workspace.js");
  await captureNext("B000000004");
  assert.equal(state.grants, 0);
  await get("archive").onclick();
  assert.equal(get("auto").checked, false);
  assert.deepEqual(state.messages.map(m => m.payload.items.length), [2, 2]);
  get("auto").checked = true;
  await get("auto").onchange();
  assert.equal(get("auto").checked, true);
  await captureNext("B000000005");
  assert.equal(state.messages.at(-1).payload.items.length, 3);
  get("US").onclick();
  get("all").checked = true;
  get("all").onchange();
  let page = 0;
  chrome.tabs.create = async () => ({ id: 10 });
  chrome.tabs.get = async () => ({ status: "complete", active: true, url: basket.US[page].item.url });
  const execute = chrome.scripting.executeScript;
  chrome.scripting.executeScript = async options => options.files
    ? [{ result: page++ ? { error: "blocked" } : { items: [{ ...basket.US[0].item, positive: ["Good"] }] } }]
    : execute(options);
  await get("detail").onclick();
  assert.match(get("notice").textContent, /已完成 1 件/);
  assert.deepEqual(state.messages.at(-1).payload.items[0].positive, ["Good"]);
  state.result = 0;
  await captureNext("B000000006");
  assert.equal(get("auto").checked, false);
  assert.match(get("archiveStatus").textContent, /未确认/);
  assert.equal(basket.JP.length, 4);
  await captureNext("B000000007");
  assert.equal(state.messages.length, 7);
});
