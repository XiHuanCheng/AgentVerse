import { useState } from "react";
import { Artwork, catalog, type Product } from "../../workbench/previews/catalog";
import { Bars, Explorer, Facts, Timeline, type Tabs, type Translate } from "../../workbench/previews/shared";
import css from "../../workbench/previews/preview.module.css";

const usd = (n: number) => "$" + n.toLocaleString("en-US");

function Quote({ product, t }: { product: Product; t: Translate }) {
  const [quantity, setQuantity] = useState("100");
  const count = Number(quantity);
  const invalid = !Number.isInteger(count) || count < 1 || count > product.stock;
  return <>
    <h2>{product.name}</h2>
    <p>{product.spec}</p>
    <Facts entries={[[t("可用库存", "Available"), product.stock], [t("单价（美元）", "Unit price (USD)"), usd(product.price)]]} />
    <div className={css.quote}>
      <label>{t("报价数量", "Quantity")}
        <input type="number" min="1" max={product.stock} step="1" value={quantity}
          aria-invalid={invalid} onChange={e => setQuantity(e.target.value)} />
      </label>
      <output aria-live="polite">
        {invalid ? t("请输入整数，范围为 1 至 ", "Enter a whole number from 1 to ") + product.stock
          : <>{t("货款小计", "Subtotal")} <strong>{usd(count * product.price)}</strong></>}
      </output>
    </div>
    <small>{t("试算金额不含运费和税费。", "Estimate excludes freight and taxes.")}</small>
  </>;
}

export function bizTabs(t: Translate): Tabs {
  const products = catalog(t);
  const markets = [
    {
      name: t("日本", "Japan"), region: "JP", clients: 32, orders: 64, leader: products[0],
      trend: [2180, 3140, 2790, 4260, 3870, 4420, 5260],
      note: t("大阪客户追加两批通勤包，建议提前核对下一批补货日期。", "An Osaka customer ordered two more batches of backpacks. Verify the next restock date."),
    },
    {
      name: t("越南", "Vietnam"), region: "VN", clients: 21, orders: 39, leader: products[1],
      trend: [1930, 1490, 1840, 1590, 1320, 2210, 2560],
      note: t("保温杯询盘集中在 500 毫升规格，优先准备越南语包装说明。", "Most inquiries concern the 500 ml flask. Prioritize Vietnamese packaging instructions."),
    },
    {
      name: t("泰国", "Thailand"), region: "TH", clients: 18, orders: 25, leader: products[2],
      trend: [1120, 860, 934, 1400, 820, 1130, 1560],
      note: t("旅行收纳套装周末订单增加，需跟进曼谷仓发货排期。", "Packing cube orders rose over the weekend. Check the Bangkok shipping schedule."),
    },
  ];
  const orders = [
    {
      account: "Nami Supply", id: "SO-1028", product: products[0], qty: 200, status: t("待确认", "Pending"),
      events: [t("12/02　收到追加采购需求", "Dec 2　Repeat inquiry received"), t("12/03　发送 200 件报价", "Dec 3　Quote for 200 sent"), t("12/04　等待买家确认交期", "Dec 4　Awaiting delivery date approval")],
    },
    {
      account: "Hà Nội Home", id: "SO-1026", product: products[1], qty: 500, status: t("备货中", "Packing"),
      events: [t("12/01　样品确认", "Dec 1　Sample approved"), t("12/02　收到订金", "Dec 2　Deposit received"), t("12/03　河内仓备货中", "Dec 3　Packing in Hanoi")],
    },
    {
      account: "Siam Journey", id: "SO-1021", product: products[2], qty: 150, status: t("已发货", "Shipped"),
      events: [t("11/29　确认采购单", "Nov 29　Purchase confirmed"), t("12/01　完成出库检查", "Dec 1　Inspection complete"), t("12/02　发往曼谷", "Dec 2　In transit to Bangkok")],
    },
  ];
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  return [
    [t("经营概览", "Overview"), <>
      <Facts prominent entries={[
        [t("近 7 日销售额", "Sales · 7 days"), usd(sum(markets.map(m => sum(m.trend))))],
        [t("成交订单", "Orders"), sum(markets.map(m => m.orders))],
        [t("成交客户", "Customers"), sum(markets.map(m => m.clients))],
        [t("跟进订单", "Follow-ups"), orders.length],
      ]} />
      <Explorer t={t} label={t("搜索市场或热销商品", "Find market or bestseller")}
        rows={markets.map(m => ({
          name: m.name, description: m.leader.name, leading: <span className={css.avatar}>{m.region}</span>,
          trailing: <span className={css.value}>{usd(sum(m.trend))}</span>,
        }))}>
        {i => {
          const market = markets[i];
          return <>
            <div className={css.heading}><h2>{market.name}</h2><span>{market.orders} {t("笔订单", "orders")}</span></div>
            <Bars values={market.trend} label={t("每日销售额（美元）", "Daily sales (USD)")} from="11/28" to="12/04" />
            <h3>{t("业务提示", "Sales note")}</h3><p>{market.note}</p>
          </>;
        }}
      </Explorer>
    </>],
    [t("查货报价", "Quotes"),
      <Explorer t={t} label={t("搜索商品或 SKU", "Find product or SKU")}
        rows={products.map(p => ({ name: p.name, description: p.id, trailing: usd(p.price), leading: <Artwork product={p} /> }))}>
        {i => <Quote product={products[i]} t={t} />}
      </Explorer>],
    [t("订单跟进", "Orders"),
      <Explorer t={t} label={t("搜索客户、订单或状态", "Find client, order or status")}
        rows={orders.map(o => ({ name: o.account, description: o.id + " · " + o.status }))}>
        {i => {
          const order = orders[i];
          return <>
            <div className={css.heading}><h2>{order.id}</h2><span className={css.warm}>{order.status}</span></div>
            <p>{order.product.name} × {order.qty}</p>
            <Facts entries={[[t("客户", "Customer"), order.account], [t("货款小计", "Subtotal"), usd(order.qty * order.product.price)]]} />
            <h3>{t("跟进记录", "Activity")}</h3><Timeline events={order.events} />
          </>;
        }}
      </Explorer>],
    [t("销售素材", "Assets"),
      <Explorer t={t} gallery label={t("搜索商品或 SKU", "Find product or SKU")}
        rows={products.map(p => ({ name: p.name, description: p.id, leading: <Artwork product={p} /> }))}>
        {i => {
          const p = products[i];
          return <>
            <small>{t("产品介绍单页", "Product sheet")} · {p.id}</small>
            <h2>{p.name}</h2>
            <div className={css.product}><Artwork product={p} /></div>
            <h3>{p.spec}</h3><p>{p.detail}</p>
          </>;
        }}
      </Explorer>],
  ];
}
