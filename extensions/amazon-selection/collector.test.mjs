import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { Window } from "happy-dom";
import { merge, selection } from "./basket.js";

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

test("US search results only carry product fields, canonical URLs and same-currency prices", () => {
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
  assert.equal(first.rating, 4.3);
  assert.equal(first.reviewCount, 1416);
  assert.equal(second.price, undefined);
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
  assert.equal(items[0].rating, 4.6);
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
