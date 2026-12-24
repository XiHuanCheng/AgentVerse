import type { Pair } from "./bundles";
import type { Creator } from "./campaign";
import { bundleForecast, type BundleSettlement } from "./bundleEconomics";
import { count, money, type Context } from "./shared";
import css from "./report.module.css";

type Props = {
  ctx: Context; row: Creator; pair: Pair; fee: number; rate: number; result?: BundleSettlement;
};

export function BundleCosts({ ctx, row, pair, fee, rate, result: actual }: Props) {
  const { catalog, t } = ctx;
  const result = actual ?? bundleForecast(row, pair, fee, rate);
  const { parts, fees } = result;
  const products = pair.map(key => catalog[key]);
  const split = (key: keyof Pick<BundleSettlement,
    "revenue" | "refunds" | "netSales" | "commission" | "goods" | "shipping" | "sample" | "platform" | "totalCost" | "profit">) =>
    [parts[0][key], parts[1][key], result[key]];
  const charges = [
    [t("成交额", "Gross sales"), split("revenue")],
    [t("退款", "Refunds"), split("refunds").map(v => -v)],
    [t("净销售额", "Net sales"), split("netSales")],
    [t("固定费", "Flat fee"), [...fees, fee]],
    [t("佣金 ", "Commission ") + rate + "%", split("commission")],
    [t("样品及寄送", "Samples"), split("sample")],
    [t("货品成本", "Inventory"), split("goods")],
    [t("往返运费", "Shipping"), split("shipping")],
    [t("平台费", "Platform"), split("platform")],
    [t("总成本", "Total costs"), split("totalCost")],
    [t("预估净收益", "Est. profit"), split("profit")],
  ] as const;
  return <div className={css.breakdown}>
    {!actual && <section>
      <h3>{t("预计订单 ", "Estimated orders ")}{result.orders} · {t("退货 ", "Returns ")}{result.returns}</h3>
      <small>{t("以五条历史视频的播放量中位数为基准，再按美国受众占比、内容匹配度和 2% 点击率估算。", "Estimates use median views for five videos, US audience share, content fit and a 2% click rate.")}</small>
      <p>{count(result.views)} × {row.us}% × {row.fit}% × 2% ≈ {count(result.clicks)} {t("点击", "clicks")}</p>
      <p>{count(result.clicks)} × {row.conversion}% ≈ {result.orders} {t("单", "orders")} · {t("假设退货率 ", "Assumed returns ")}{pair.includes("wagon") ? 8 : 6}%</p>
    </section>}
    <small>{t("两款商品各寄一件样品。一条视频计一次固定费，两款各分摊一半。", "One sample per product. The two products share one fixed fee equally.")}</small>
    <table>
      <thead><tr>
        <th scope="col">{t("收支明细", "Breakdown")}</th>
        {products.map(p => <th scope="col" key={p.product.id}>{p.product.name}<small>{money(p.price, 2)}</small></th>)}
        <th scope="col">{t("合计", "Total")}</th>
      </tr></thead>
      <tbody>
        <tr><th scope="row">{t("订单", "Orders")}</th><td>{parts[0].orders}</td><td>{parts[1].orders}</td><td>{result.orders}</td></tr>
        <tr><th scope="row">{t("退货", "Returns")}</th><td>{parts[0].returns}</td><td>{parts[1].returns}</td><td>{result.returns}</td></tr>
        {charges.map(([label, values], i) => <tr key={label} data-total={i === 2 || i >= 9}>
          <th scope="row">{label}</th>
          {values.map((value, j) => <td className={value < 0 ? css.negative : undefined} key={j}>{money(value, 2)}</td>)}
        </tr>)}
      </tbody>
    </table>
    <small>{t("每单一件。模拟订单按主推款 60%、搭配款 40% 拆分，取整后按各款订单占比分配退货。佣金按各款扣退款后的销售额计算，退货全额退款，未计残值、税费和固定运营费用。",
      "One item per order. Simulated orders split 60/40, with returns allocated proportionally. Both products use the same commission rate on sales after full refunds. Excludes salvage value, taxes and overhead.")}</small>
  </div>;
}
