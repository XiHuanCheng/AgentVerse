import type { Translate } from "../types";
import { pricing, type settle } from "./economics";
import type { Item } from "./library";
import { money } from "./shared";
import css from "./details.module.css";

export function CostBreakdown({ result, item, fee, rate, t }: {
  result: ReturnType<typeof settle>; item: Item; fee: number; rate: number; t: Translate;
}) {
  const { price, unit, delivery, returnShipping, platformRate } = pricing[item];
  const { orders, returns, netSales, totalCost, profit } = result;
  const rows = [
    [t("成交额", "Gross sales"), orders + " × " + money(price, 2), result.revenue],
    [t("退货退款", "Refunds"), returns + " × " + money(price, 2), -result.refunds],
    [t("净销售额", "Net sales"), t("扣除退款", "After refunds"), netSales],
    [t("固定合作费", "Flat fee"), t("单条视频", "One post"), fee],
    [t("达人佣金", "Commission"), money(netSales, 2) + " × " + rate + "%", result.commission],
    [t("样品及寄送", "Sample"), money(unit) + " + " + money(delivery), result.sample],
    [t("商品成本", "Inventory"), orders + " × " + money(unit), result.goods],
    [t("发货及退回运费", "Shipping"), orders + " × " + money(delivery) + " + " + returns + " × " + money(returnShipping), result.shipping],
    [t("平台费", "Platform"), money(netSales, 2) + " × " + platformRate + "%", result.platform],
    [t("总成本", "Total cost"), t("上述六项成本", "Six cost items"), totalCost],
    [t("预估净收益", "Est. profit"), t("净销售额 − 总成本", "Net sales − costs"), profit],
  ] as const;
  return <div>
    <dl className={css.lines}>
      {rows.map(([label, formula, n], i) => <div key={label} data-total={i === 2 || i >= 9}>
        <dt>{label}<small>{formula}</small></dt><dd data-loss={n < 0}>{money(n, 2)}</dd>
      </div>)}
    </dl>
    <small>{t("每单一件，退货全额退款，未计残值。单条视频承担一份样品和寄送费。收益未计税费及固定运营费用。",
      "One unit per order. Returns are fully refunded with no salvage value. Each post includes one shipped sample. Excludes taxes and overhead.")}</small>
  </div>;
}
