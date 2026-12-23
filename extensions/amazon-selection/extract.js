// Runs in the isolated world of the tab. Only return product fields, never HTML,
// session identifiers, account information, reviewer names or navigation history.
(() => {
  const site = /^(www\.)?amazon\.co\.jp$/.test(location.hostname) ? "JP"
    : /^(www\.)?amazon\.com$/.test(location.hostname) ? "US" : null;
  if (!site || location.protocol !== "https:") return { error: "当前页面不是亚马逊美国站或日本站。" };
  const capturedAt = new Date().toISOString();
  const path = location.pathname;
  const blocked = /\/(?:ap\/(?:signin|cvf)|errors\/validateCaptcha|captcha)(?:\/|$)/i.test(path)
    || document.querySelector('#captchacharacters, #authportal-main-section, form[action*="validateCaptcha"], #challenge-container')
    || /robot check|captcha|automated access|Amazon Sign-In|ロボットチェック|验证码|申し訳ございません/i.test(document.title);
  if (blocked) return { site, error: "页面需要登录或验证，已停止采集。请自行检查页面后再试。" };

  const clean = text => (text || "").replace(/\s+/g, " ").trim();
  const value = (root, selector) => clean(root.querySelector(selector)?.textContent);
  const asinFrom = url => url?.match(/\/(?:dp|gp\/product|gp\/aw\/d|product-reviews)\/([A-Z0-9]{10})(?=[/?#]|$)/i)?.[1]?.toUpperCase();
  const valid = id => typeof id === "string" && /^[A-Z0-9]{10}$/.test(id);
  const unique = (list, limit) => [...new Set(list)].slice(0, limit);

  function stars(raw) {
    const text = clean(raw).normalize("NFKC").replace(",", ".");
    // Japanese labels typically put the scale before the score.
    const match = text.match(/5つ星のうち\s*(\d(?:\.\d+)?)/) || text.match(/^(\d(?:\.\d+)?)(?!\d)/);
    const n = Number(match?.[1]);
    return n > 0 && n <= 5 ? n : undefined;
  }

  function count(text) {
    const part = text.normalize("NFKC").replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*([kKmM万]?)/);
    if (!part) return;
    const multiplier = { k: 1000, m: 1000000, 万: 10000 }[part[2].toLowerCase()] || 1;
    return Math.round(Number(part[1]) * multiplier);
  }

  function quote(root) {
    const selector = '.a-price:not(.a-text-price), .p13n-sc-price, #priceblock_ourprice, #price_inside_buybox';
    for (const el of root.querySelectorAll(selector)) {
      const text = (value(el, ".a-offscreen") || clean(el.textContent)).normalize("NFKC");
      if (!text) continue;
      // Delivery preferences can change the display currency. Never infer
      // a currency from the domain, or mistake a price range for one quote.
      const match = text.match(/^(US\$|USD\s*\$?|\$|JP¥|JPY\s*¥?|¥)?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*(円|JPY|USD)?$/i);
      if (!match || !!match[1] === !!match[3]) return;
      const currency = /^(?:US|\$)/i.test(match[1] || match[3]) ? "USD" : "JPY";
      const sourcePrice = Number(match[2].replace(/,/g, ""));
      if (!(sourcePrice > 0) || !Number.isFinite(sourcePrice)) return;
      const native = currency === (site === "JP" ? "JPY" : "USD");
      return { sourcePrice, currency, ...(native ? { price: sourcePrice } : {}) };
    }
  }

  function product(root, asin, title, detail) {
    const prefix = site === "JP" ? "https://www.amazon.co.jp" : "https://www.amazon.com";
    const cost = detail ? root.querySelector('#corePriceDisplay_desktop_feature_div, #corePrice_feature_div, #apex_desktop, #price, #buybox') : root;
    const score = detail ? root.querySelector("#acrPopover, #averageCustomerReviews .a-icon-alt, [data-hook=rating-out-of-text]")
      : root.querySelector('[data-cy="reviews-block"] .a-icon-alt, .a-icon-star-small .a-icon-alt, .a-icon-star .a-icon-alt, .a-icon-alt, [aria-label*="out of 5 stars"]');
    const scoreText = score?.getAttribute("title") || score?.getAttribute("aria-label") || score?.textContent;
    const countText = detail ? value(root, '#acrCustomerReviewText, [data-hook="total-review-count"]')
      : value(root, '[data-cy="reviews-block"] .s-underline-text, a[href*="customerReviews"] .a-size-base, .a-icon-row .a-size-small, .a-icon-row .a-size-base, .s-underline-text');
    const fields = {
      site, asin, title: clean(title).slice(0, 420), url: prefix + "/dp/" + asin, capturedAt,
      ...(cost && quote(cost)), rating: stars(scoreText), reviewCount: count(countText),
      bullets: [], positive: [], negative: []
    };
    // Chrome's tab bridge may coerce undefined values to null.
    return Object.fromEntries(Object.entries(fields).filter(([, field]) => field !== undefined));
  }

  const detailAsin = asinFrom(path);
  if (detailAsin || document.querySelector("#productTitle")) {
    const asin = document.querySelector("#ASIN")?.value?.toUpperCase() || detailAsin;
    const title = value(document, "#productTitle") || value(document, '[data-hook="product-link"], .product-title a, .product-title, #title span');
    if (!valid(asin) || !title) return { site, error: "商品编号或标题不可用，请打开完整商品详情页后重试。" };
    const item = product(document, asin, title, true);
    const features = document.querySelectorAll('#feature-bullets li, #featurebullets_feature_div li, #productFactsDesktopExpander li, #productFacts li, #productOverview_feature_div tr');
    item.bullets = unique([...features].filter(node => !node.closest('[hidden],.aok-hidden,.a-hidden,.a-text-italic'))
      .map(node => clean(node.innerText || node.textContent).slice(0, 360))
      .filter(t => t.length > 1 && !/report an issue|see more|もっと見る|查看更多|反馈问题/i.test(t)), 10);
    for (const review of document.querySelectorAll('[data-hook="review"], div.review[id^=customer_review-]')) {
      const rating = stars(value(review, '[data-hook="review-star-rating"], [data-hook="cmps-review-star-rating"], .review-rating .a-icon-alt'));
      const body = review.querySelector('[data-hook="review-body"], [data-hook="reviewText"], .review-text-content');
      if (!rating || (rating > 2 && rating < 4) || !body) continue;
      const text = clean(body.innerText || body.textContent)
        .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|\+?\d[\d .()-]{8,}\d/gi, "…")
        .replace(/(?:read more|続きを読む|阅读更多)$/i, "").trim().slice(0, 320);
      const group = rating >= 4 ? item.positive : item.negative;
      if (text && !group.includes(text) && group.length < 8) group.push(text);
    }
    return { site, items: [item] };
  }

  const items = new Map();
  const cards = document.querySelectorAll('[data-component-type="s-search-result"], .s-result-item[data-asin], [id^="p13n-asin-index-"], .zg-grid-general-faceout, .zg-item-immersion');
  for (const card of cards) {
    if (card.closest('[hidden], .aok-hidden, .a-hidden')) continue;
    const href = card.querySelector('a[href*="/dp/"], a[href*="/gp/product/"]')?.getAttribute("href");
    const asin = card.dataset.asin || card.querySelector("[data-asin]")?.dataset.asin || asinFrom(href);
    const title = value(card, "h2, .p13n-sc-truncate, .p13n-sc-truncated, [class*=p13n-sc-css-line-clamp], .zg-text-center + div a")
      || clean(card.querySelector("img[alt]")?.alt);
    if (valid(asin) && title && !items.has(asin)) items.set(asin, product(card, asin, title, false));
  }
  return items.size ? { site, items: [...items.values()] }
    : { site, error: "未识别到可用商品。请打开搜索结果、畅销榜或商品页，待页面显示后重试。" };
})()
