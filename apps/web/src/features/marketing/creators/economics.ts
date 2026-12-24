import type { Translate } from "../types";
import { performance, type Creator } from "./campaign";
import type { Item } from "./library";
import type { Sku } from "./bundles";
import { matches } from "./videos";

export const pricing = {
  wagon: { price: 89.99, unit: 27, delivery: 8, returnShipping: 5, platformRate: 6 },
  throw: { price: 39.99, unit: 11, delivery: 4, returnShipping: 3, platformRate: 6 },
  chair: { price: 169.99, unit: 54, delivery: 16, returnShipping: 12, platformRate: 6 },
  pillow: { price: 34.99, unit: 8, delivery: 4, returnShipping: 3, platformRate: 6 },
  oak: { price: 119.99, unit: 36, delivery: 11, returnShipping: 9, platformRate: 6 },
  vase: { price: 49.99, unit: 14, delivery: 6, returnShipping: 4, platformRate: 6 },
};

export function defaultRate(c: Creator, item: Item) {
  return (item === "wagon" ? 8 : 10) + (c.conversion >= 4 ? 4 : c.conversion >= 3 ? 2 : 0);
}

export function strengthRule(t: Translate) {
  return t(
    "互动率占 40 分，商品点击率占 30 分，点击下单率占 30 分。分别达到 8%、3%、5% 得满分，各项按比例计分。互动率按点赞、评论和分享之和除以播放量计算。",
    "Engagement (likes, comments and shares per view), clicks per view and orders per click earn up to 40, 30 and 30 points, scaling linearly to 8%, 3% and 5% respectively.",
  );
}

const returnsPct: Record<string, number> = { alex: 10, jamie: 6, maya: 15, noah: 3, zoe: 9 };
const pct = (a: number, b: number) => b ? Math.round(a * 10000 / b) / 100 : 0;

export function performanceFor(c: Creator, round: number, item: Item) {
  const { views, clicks, orders } = performance(c.id, c.fee, round, item);
  const interactions = Math.round(views * c.engagement / 100);
  const returns = Math.round(orders * (returnsPct[c.id] ?? (4 + c.us % 8)) / 100);
  return {
    title: matches(c, item)[0].title, views, clicks, orders, returns,
    likes: Math.round(interactions * .88), shares: Math.round(interactions * .08),
    comments: Math.round(interactions * .04),
  };
}

type Signals = ReturnType<typeof performanceFor>;

// Each post incurs one sample and one flat fee. Returned items are fully refunded,
// with no inventory recovery assumed. Round each settlement line in cents.
export function settle(item: Sku, fee: number, rate: number, signals: Signals) {
  const { price, unit, delivery, returnShipping, platformRate } = pricing[item];
  const { views, clicks, likes, comments, shares, orders, returns } = signals;
  const gross = orders * Math.round(price * 100);
  const refunded = returns * Math.round(price * 100);
  const net = gross - refunded;
  const commission = Math.round(net * Math.round(rate * 10) / 1000);
  const platform = Math.round(net * platformRate / 100);
  const goods = orders * unit * 100;
  const shipping = (orders * delivery + returns * returnShipping) * 100;
  const sample = (unit + delivery) * 100;
  const total = Math.round(fee * 100) + commission + platform + goods + shipping + sample;
  const strength = Math.round(
    (views ? 40 * Math.min(1, (likes + comments + shares) / views / .08) + 30 * Math.min(1, clicks / views / .03) : 0) +
    (clicks ? 30 * Math.min(1, orders / clicks / .05) : 0),
  );
  return {
    ...signals, revenue: gross / 100, refunds: refunded / 100, netSales: net / 100, commission: commission / 100,
    platform: platform / 100, goods: goods / 100, shipping: shipping / 100, sample: sample / 100,
    totalCost: total / 100, profit: (net - total) / 100, conversion: pct(orders, clicks), returnRate: pct(returns, orders), strength,
  };
}

// Use only pre-campaign evidence. Actual seven-day results are never read here.
export function forecast(c: Creator, item: Item, fee: number, rate: number) {
  const videos = matches(c, item);
  const views = videos.map(v => v.views).sort((a, b) => a - b)[2];
  const clicks = Math.round(views * c.us / 100 * c.fit / 100 * .02);
  const orders = Math.round(clicks * c.conversion / 100);
  const returns = Math.round(orders * (item === "wagon" ? .08 : .06));
  return settle(item, fee, rate, {
    title: videos[0].title, views, clicks, orders, returns, likes: 0, shares: 0, comments: 0,
  });
}
