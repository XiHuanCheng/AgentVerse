import { tkAnalysis } from "./tiktok-data";

export const TK_DATASOURCE_ID = "tiktok-shop-th";

export const tkReviewPrompt = "请复盘泰国店浴室吸水地垫的两周表现。关联达人、素材、客群与结算，拆解漏斗，量化各素材的订单缺口和扣费贡献，给出可验证的整改方案。";

export function tkConsultPrompt() {
  const { previous, current, breakdown } = tkAnalysis;
  return [
    tkReviewPrompt,
    "按上周转化率拆解流量和转化的影响，分清实际订单差与估算缺口。考虑促销结束和流量结构，给出同价对照与七天复验条件。",
    "以下为同一店铺商品的演练周汇总，金额为泰铢。贡献额为已扣退款的毛利减广告和佣金。分组与总计不可重复相加。",
    "素材,负责人,上期点击,本期点击,上期支付,本期支付,本期广告费,本期佣金,本期贡献额",
    ...[...breakdown, {asset:"全渠道", creator:"合计", previous, current}].map(row => [
      row.asset, row.creator, row.previous.clicks, row.current.clicks, row.previous.orders, row.current.orders,
      row.current.adSpend, row.current.commission, row.current.net,
    ].join(",")),
  ].join("\n");
}
