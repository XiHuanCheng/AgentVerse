import { Artwork, catalog } from "../../workbench/previews/catalog";
import { Explorer, Facts, Timeline, type Tabs, type Translate } from "../../workbench/previews/shared";
import css from "../../workbench/previews/preview.module.css";

export function guideTabs(t: Translate): Tabs {
  const products = catalog(t);
  const conversations = [
    {
      name: "佐藤 美咲", market: t("日本", "Japan"), subject: t("电脑隔层", "Laptop sleeve"), channel: "LINE",
      time: "14:26", product: products[0], lang: "ja",
      question: "このバッグに13インチのノートパソコンは入りますか？",
      translation: t("这款包能放下 13 英寸笔记本电脑吗？", "Can this bag hold a 13-inch laptop?"),
      reply: "はい、背面に13インチのノートパソコンが入る専用ポケットがあります。",
      meaning: t("可以，背部有能放下 13 英寸笔记本的独立隔层。", "Yes, the back has a separate sleeve for a 13-inch laptop."),
    },
    {
      name: "Minh Anh", market: t("越南", "Vietnam"), subject: t("杯盖清洗", "Cleaning the lid"), channel: "WhatsApp",
      time: "14:19", product: products[1], lang: "vi",
      question: "Có tháo được vòng đệm trên nắp để vệ sinh không?",
      translation: t("杯盖的密封圈可以拆下来清洗吗？", "Can I remove the gasket to clean it?"),
      reply: "Có ạ. Bạn có thể tháo vòng đệm ra để rửa riêng rồi lắp lại khi đã khô.",
      meaning: t("可以，取下密封圈单独清洗，晾干后再装回即可。", "Yes. Wash the gasket separately and refit it once dry."),
    },
    {
      name: "มะลิ", market: t("泰国", "Thailand"), subject: t("物流查询", "Tracking"), channel: "LINE",
      time: "13:58", product: products[2], lang: "th",
      question: "ตอนนี้พัสดุของฉันอยู่ที่ไหนคะ",
      translation: t("我的包裹现在在哪里？", "Where is my parcel now?"),
      reply: "พัสดุถึงศูนย์คัดแยกที่กรุงเทพฯ แล้วค่ะ กำลังรอจัดส่งในพื้นที่",
      meaning: t("包裹已到曼谷分拨中心，正在等待本地配送。", "Your parcel is at the Bangkok hub awaiting local delivery."),
    },
    {
      name: "山田 健", market: t("日本", "Japan"), subject: t("充电接口", "Charging port"), channel: "LINE",
      time: "13:41", product: products[3], lang: "ja",
      question: "ランタンの充電端子はどこにありますか？",
      translation: t("露营灯的充电口在哪里？", "Where is the charging port on the lantern?"),
      reply: "台座の背面にUSB-C端子があります。",
      meaning: t("USB-C 接口位于底座背面。", "The USB-C port is on the back of the base."),
    },
  ];
  const shipments = [
    {
      id: "TH-2018", product: products[2], destination: t("曼谷", "Bangkok"),
      stages: [t("09:12　清迈仓出库", "09:12　Departed Chiang Mai"), t("13:45　到达曼谷分拨中心", "13:45　Arrived at Bangkok hub"), t("13:51　等待本地配送", "13:51　Awaiting local delivery")],
    },
    {
      id: "VN-1610", product: products[1], destination: t("河内", "Hanoi"),
      stages: [t("08:35　河内仓出库", "08:35　Departed Hanoi warehouse"), t("09:40　配送员已取件", "09:40　With courier"), t("12:05　买家已签收", "12:05　Signed by buyer")],
    },
    {
      id: "JP-4317", product: products[0], destination: t("京都", "Kyoto"),
      stages: [t("11:02　订单确认", "11:02　Order confirmed"), t("11:23　大阪仓拣货", "11:23　Picked at Osaka warehouse"), t("13:34　打包完成，等待揽收", "13:34　Packed, awaiting collection")],
    },
  ];
  return [
    [t("买家会话", "Inbox"),
      <Explorer t={t} label={t("搜索买家、市场或问题", "Find buyer, market or topic")}
        rows={conversations.map(c => ({
          name: c.name, description: c.market + " · " + c.subject,
          leading: <span className={css.avatar}>{c.lang.toUpperCase()}</span>, trailing: <small>{c.time}</small>,
        }))}>
        {i => {
          const c = conversations[i];
          return <>
            <div className={css.heading}><h2>{c.name}</h2><small>{c.market} · {c.channel}</small></div>
            <div className={css.question}>
              <p lang={c.lang}>{c.question}</p><small>{c.translation}</small>
            </div>
            <div className={css.response}>
              <h3>{t("建议回复", "Suggested reply")}</h3>
              <p lang={c.lang}>{c.reply}</p><small>{c.meaning}</small>
            </div>
            <div className={css.source}>
              <Artwork product={c.product} />
              <div><small>{c.lang === "th" ? t("物流记录 · TH-2018", "Shipment · TH-2018") : t("商品档案", "Product file")}</small>
                <strong>{c.product.name} · {c.product.id}</strong></div>
            </div>
          </>;
        }}
      </Explorer>],
    [t("商品档案", "Products"),
      <Explorer t={t} label={t("搜索商品或 SKU", "Find product or SKU")}
        rows={products.map(p => ({ name: p.name, description: p.id, leading: <Artwork product={p} /> }))}>
        {i => {
          const p = products[i];
          return <>
            <div className={css.product}><Artwork product={p} /></div>
            <h2>{p.name}</h2><p>{p.spec}</p>
            <h3>{t("导购知识", "Selling points")}</h3><p>{p.detail}</p>
          </>;
        }}
      </Explorer>],
    [t("物流查询", "Tracking"),
      <Explorer t={t} label={t("搜索运单号或目的地", "Find shipment or destination")}
        rows={shipments.map(s => ({ name: s.id + " · " + s.destination, description: s.product.name }))}>
        {i => {
          const s = shipments[i];
          return <>
            <h2>{s.id}</h2><Facts entries={[[t("目的地", "Destination"), s.destination], [t("包裹内容", "Contents"), s.product.name]]}/>
            <h3>{t("运输轨迹", "Shipment history")}</h3><Timeline events={s.stages} />
          </>;
        }}
      </Explorer>],
  ];
}
