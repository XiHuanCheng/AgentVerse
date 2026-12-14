import type { OpsAlert, OpsDashboard, OpsPlatform, OpsRow } from "@datafoundry/contracts";
import { fields, metricChange, numberFor, platforms, type Metric } from "../operations/metrics";

export type DemoTable = { columns: string[]; rows: string[][] };
export type DemoSection = { heading: string; body: string; table?: DemoTable };
export type DemoDocument = {
  id: string;
  title: string;
  category: string;
  summary: string;
  sections: DemoSection[];
  productId?: string;
  platform?: OpsPlatform;
};
export type DemoLibrary = {
  id: "feishu" | "volcengine";
  name: string;
  description: string;
  documents: DemoDocument[];
};

const teams: Record<OpsPlatform, string> = {
  amazon: "广告投手", tiktok: "达人运营", temu: "供应链", shopify: "独立站运营",
};

function teamDocuments(data: OpsDashboard): DemoDocument[] {
  return [
    {
      id: "handover", title: "跨境运营交接单", category: "本周交接",
      summary: `瑞和科技 · ${data.endDate} 交班，${data.alerts.length} 项商品异常待核查。值班运营负责汇总，平台负责人逐项接手。`,
      sections: [
        {
          heading: "下一班先看什么",
          body: "先处理可能影响发货的缺货问题，再核对正在消耗预算的投放。这里列的是演练待办，实际处理进度请看对应的运营任务。",
          table: {
            columns: ["接手岗位", "情况", "核查动作"],
            rows: data.alerts.map(a => [teams[a.platform], a.title, a.recommendation]),
          },
        },
        {
          heading: "交班记录怎么写",
          body: "写清站点、商品编号、异常周期、上期与本期数值。把已核实的事实和待确认的原因分开，附上数据对话标题，注明下一步由谁在何时回查。",
        },
        {
          heading: "什么时候升级处理",
          body: "库存预计撑不到下一批货入仓时，同步仓库和活动负责人。出现付款失败或订单金额不一致时，请独立站负责人和客服一起复现，核对前台展示与订单明细。",
        },
      ],
    },
    {
      id: "launch", title: "家居新品上架检查表", category: "选品与上架",
      summary: "选款会确认市场和交付方案，上架前逐项核对规格、场景图和配送承诺。",
      sections: [
        {
          heading: "选款会要带的资料",
          body: "为每款商品准备目标站点、当地标价、预计到仓日及退货处理方案。核对同品类已售商品的毛利和退款记录，标明样本周期。",
          table: {
            columns: ["品类", "上架前要核对", "交付材料"],
            rows: [
              ["地毯与地垫", "尺寸、厚度和门缝净高", "比例图、尺码表和清洁演示"],
              ["家纺", "色差、触感和洗护方式", "自然光实拍与洗标说明"],
              ["小件家具", "包装防护和配件数量", "装箱清单与开箱检查图"],
              ["大件家具", "入户尺寸、派送范围和附加费", "包装尺寸与分区运费表"],
            ],
          },
        },
        {
          heading: "发布前双人核对",
          body: "商品运营对照实物检查 SKU、颜色、尺寸和单位。站点运营切换到买家所在地区，验证币种、优惠叠加和最终运费，再留存结账页截图。",
        },
      ],
    },
    {
      id: "creator-brief", title: "泰国达人拍摄单 · 浴室吸水地垫", category: "内容协作",
      platform: "tiktok", productId: "bath",
      summary: "泰国店为同一款地垫准备两条短视频。保留原版作对照，新版突出吸水实测。",
      sections: [
        {
          heading: "给达人的镜头清单",
          body: "保持同一浴室、灯光与商品规格。实测镜头连续拍摄，保留原始素材，避免夸大防滑或吸水效果。",
          table: {
            columns: ["时间", "画面", "泰语字幕示例"],
            rows: [
              ["0–3 秒", "浴室出口的水印", "พื้นเปียกหลังอาบน้ำไหม?"],
              ["3–10 秒", "用湿脚踩过地垫，展示表面变化", "ลองดูว่าพรมซับน้ำได้แค่ไหน"],
              ["10–15 秒", "量门宽，展示尺寸选项", "วัดพื้นที่ก่อนเลือกขนาด"],
            ],
          },
        },
        { heading: "交付与复盘", body: "达人运营登记视频版本、达人名、商品编号和投放日期。七天后对比完播率、商品点击率和点击成交率，另外记录佣金与退款，避免只按播放量评估。" },
      ],
    },
    {
      id: "approval", title: "运营异常处理与七天复验 SOP", category: "流程规范",
      summary: "从发现异常到结案，每次调整都要留下指标依据、确认版本和执行回执。",
      sections: [
        {
          heading: "从发现到回读",
          body: "在跨境平台运营的「今日关注」打开商品预警。发送问题后核对工具查询的店铺和统计周期，再修改复盘结论、建议行动与具体执行方案。",
          table: {
            columns: ["环节", "责任人", "验收项"],
            rows: [
              ["提报", "值班运营", "核对商品编号、站点、币种和对照周"],
              ["确认", "平台负责人", "检查操作对象和参数，改版后重新确认"],
              ["模拟执行", "任务发起人", "回读改前与改后值，核对已确认版本"],
              ["复验", "业务分析师", "记录指标变化和下一轮验证建议"],
            ],
          },
        },
        {
          heading: "复验后如何交班",
          body: "改善时保留观察条件，变化不明显时检查样本量，仍有风险时另开一轮并记录新的假设。只在模拟计划中操作，演练回执不能作为真实平台已执行的凭据。",
        },
      ],
    },
  ];
}

function analysisDocuments(data: OpsDashboard): DemoDocument[] {
  const { currency, totals, previous, groups, alerts } = data;
  const period = `${data.startDate} 至 ${data.endDate}`;
  const amount = (key: Metric, value: number) => numberFor(key, value, currency);
  const table = (name: string, rows: OpsRow[], keys: Metric[], label = (r: OpsRow) => r.name): DemoTable => ({
    columns: [name, ...keys.map(k => fields[k])],
    rows: rows.map(row => [label(row), ...keys.map(k => amount(k, row.metrics[k]))]),
  });
  const weekly: Metric[] = ["revenue", "orders", "visitors", "conversion", "profit", "margin", "refundRate"];

  // Only search-term rows carry both shop and product. Keep campaign and shipping
  // comparisons labelled at store level, separate from the SKU-level alert.
  function detail(alert: OpsAlert): DemoSection {
    const inShop = (r: OpsRow) => r.id.startsWith(alert.shopId + "/");
    switch (alert.platform) {
      case "amazon":
        return {
          heading: "该店同款商品的搜索词",
          body: "按点击成交率和 ACOS 对照搜索意图。核对高消耗词带来的订单和毛利后，再决定是否调整竞价或添加否定词。",
          table: table("搜索词", groups.keyword.filter(r => inShop(r) && r.productId === alert.productId),
            ["adSpend", "orders", "clickConversion", "acos"]),
        };
      case "tiktok":
        return {
          heading: "泰国与越南 · 同款短视频对照",
          body: "下表仅含短视频。商品预警还包括直播等渠道，不能用单条视频的转化率代替全店该商品的转化率。",
          table: table("视频来源", groups.video.filter(r => r.productId === alert.productId),
            ["views", "completion", "clicks", "clickConversion"], r => {
              const source = r.detail ?? r.name;
              const country = groups.creator.find(c => c.id === source)?.detail?.split(" · ")[0];
              return country ? country + " · " + source : source;
            }),
        };
      case "temu":
        return {
          heading: "德国店 · 全店活动对照",
          body: "活动销量用于评估店铺整体发货压力。具体调拨量应按玄关地垫的可用库存、在途到仓日和活动结束后的日销单独计算。",
          table: table("活动", groups.campaign.filter(inShop), ["orders", "dailyUnits", "onTime", "refundRate"]),
        };
      case "shopify":
        return {
          heading: "英国店 · 全店配送方式对照",
          body: "分别对照标准包裹与大件专送。大件还包含其他家具，需在沙发结账页复现运费出现的环节和交期提示，才能判断流失原因。",
          table: table("配送方式", groups.logistics.filter(inShop), ["carts", "checkouts", "orders", "checkoutRate"],
            r => [r.name, r.detail].filter(Boolean).join(" · ")),
        };
    }
  }

  function incident(alert: OpsAlert): DemoDocument {
    const product = data.products.find(p => p.id === alert.productId);
    const shop = data.shops.find(s => s.id === alert.shopId);
    return {
      id: "alert-" + alert.shopId + "-" + alert.productId,
      title: platforms[alert.platform] + " · " + alert.title,
      category: "商品预警",
      summary: alert.evidence,
      platform: alert.platform, productId: alert.productId,
      sections: [
        {
          heading: shop?.name ?? alert.shopId,
          body: [product?.name, product?.spec, "SKU " + alert.productId, period].filter(Boolean).join(" · "),
          table: {
            columns: ["指标", "上期", "本期"],
            rows: [[fields[alert.metric], amount(alert.metric, alert.previous), amount(alert.metric, alert.current)]],
          },
        },
        detail(alert),
        {
          heading: "建议行动与复验",
          body: `${alert.recommendation}。模拟执行后，按同一店铺和商品回查七天的${fields[alert.metric]}，与本期对照。演练结果仅供核对方案。`,
        },
      ],
    };
  }

  return [
    {
      id: "weekly", title: "瑞和科技 · 跨境经营周报", category: "经营报表",
      summary: `${period}，${groups.shop.length} 家店铺实现销售额 ${amount("revenue", totals.revenue)}，支付 ${amount("orders", totals.orders)} 单，毛利 ${amount("profit", totals.profit)}。`,
      sections: [
        {
          heading: "本期与上期",
          body: `演练数据按固定汇率换算为 ${currency}。本期与前一等长周期对比，转化率、毛利率与退款率的变化用百分点表示。`,
          table: {
            columns: ["指标", "本期", "上期", "变化"],
            rows: weekly.map(key => [fields[key], amount(key, totals[key]), previous ? amount(key, previous[key]) : "—",
              metricChange(key, totals[key], previous?.[key])?.text ?? "—"]),
          },
        },
        {
          heading: "店铺销售排名",
          body: "按销售额从高到低排列。跨店比较要同时看毛利和退款率，避免只按成交规模分配预算。",
          table: table("店铺", groups.shop, ["revenue", "orders", "profit", "refundRate"]),
        },
        {
          heading: "每日成交明细",
          body: "日销售额为当日支付额。毛利已考虑退货对收入的影响，广告费和达人佣金另列。",
          table: table("日期", data.trend.map(d => ({ id:d.date, name:d.date, metrics:d.metrics })),
            ["revenue", "orders", "conversion", "profit"]),
        },
      ],
    },
    ...alerts.map(incident),
    {
      id: "market", title: "市场与渠道贡献分析", category: "经营报表",
      summary: `${period} · ${groups.country.length} 个国家、${groups.channel.length} 个渠道。对照各市场收入、广告支出和订单转化。`,
      sections: [
        {
          heading: "国家与市场",
          body: "同一国家内的多个平台合并统计。例如美国同时包含 Amazon 和 Shopify 业务。需定位单店时，请回到经营总览筛选店铺。",
          table: table("国家", groups.country, ["revenue", "profit", "margin", "orders"]),
        },
        {
          heading: "渠道明细",
          body: "同名渠道跨店汇总。自然流量的广告花费为零，评估达人渠道时还应单独核对佣金。",
          table: table("渠道", groups.channel, ["revenue", "adSpend", "orders", "conversion"]),
        },
      ],
    },
    {
      id: "audience", title: "客户分层与复购周期", category: "客户洞察",
      summary: `${period} · 复购订单占比 ${amount("repeatRate", totals.repeatRate)}。按历史消费金额分组，比较客单价和品类偏好。`,
      sections: [
        {
          heading: "分群成交",
          body: "每笔订单只归于一个客群。复购订单占比按回购客和高价值老客的支付订单计算，未按去重买家数计算。",
          table: table("客群", groups.audience, ["orders", "revenue", "aov", "refundRate"]),
        },
        {
          heading: "复购与购买偏好",
          body: "偏好按该客群支付订单最多的品类标记。可据此为首次购买者准备使用指南，为回购者测试同品类搭配方案。",
          table: { columns: ["客群", "演练画像"], rows: groups.audience.map(r => [r.name, r.detail ?? "—"]) },
        },
      ],
    },
    {
      id: "assortment", title: "在售商品与售后原因", category: "商品分析",
      summary: `${period} · 覆盖 ${groups.product.length} 款商品，本期合计 ${amount("refunds", totals.refunds)} 笔退款订单。`,
      sections: [
        {
          heading: "全店商品明细",
          body: "同一商品在不同国家合并统计。库存调拨前应查看对应站点与仓库，其他国家的现货不能直接用于本地发货。",
          table: table("商品与编号", groups.product, ["orders", "revenue", "margin", "stock"], r => r.name + " · " + r.id),
        },
        {
          heading: "售后排查",
          body: "每款商品的主要原因是模拟标签。先按退款单量排查，再核对具体订单，不能把这一原因套到全部退款上。",
          table: table("商品与原因", [...groups.refund].sort((a,b) => b.metrics.refunds - a.metrics.refunds),
            ["refunds", "refundRate"], r => [r.name, r.detail].filter(Boolean).join(" · ")),
        },
      ],
    },
    {
      id: "metrics", title: "经营指标口径与汇率表", category: "数据字典",
      summary: "从广告归因到结账流失，核对不同指标的分母和币种。金额及汇率仅用于瑞和科技演练。",
      sections: [
        {
          heading: "看板计算规则",
          body: "每个样例订单对应一件商品。汇总比率从分子、分母的合计值计算，直接平均店铺比率可能引入偏差。",
          table: {
            columns: ["指标", "算法"],
            rows: [
              ["转化率", "支付订单 ÷ 访客数"],
              ["点击成交率", "支付订单 ÷ 商品点击次数"],
              ["结账完成率", "支付订单 ÷ 发起结账次数"],
              ["ACOS", "广告花费 ÷ 付费渠道归因销售额"],
              ["ROAS", "付费渠道归因销售额 ÷ 广告花费"],
              ["毛利率", "扣除商品成本、配送成本与退款后的毛利 ÷ 销售额"],
              ["退款率", "退款订单 ÷ 支付订单"],
              ["可售天数", "期末可用库存 ÷ 日均销量，在途不计入现货"],
            ],
          },
        },
        {
          heading: "店铺币种与汇率",
          body: "单店看板保留当地货币。跨店汇总先转换为美元，最后舍入到分。下表汇率展示至多八位小数。",
          table: { columns: ["店铺", "币种", "每单位折合美元"], rows: data.shops.map(s =>
            [s.name, s.currency, s.usdRate.toLocaleString("en-US", {maximumFractionDigits:8})]) },
        },
      ],
    },
  ];
}

/** Build both read-only libraries from the same unfiltered weekly operations snapshot. */
export function buildLibraries(data: OpsDashboard): DemoLibrary[] {
  return [
    {
      id: "feishu", name: "飞书知识库", description: "瑞和科技 · 运营交接、上架检查、达人拍摄和复验流程。演练文档。",
      documents: teamDocuments(data),
    },
    {
      id: "volcengine", name: "火山引擎知识库", description: "瑞和科技 · 跨店周报、商品预警、渠道和客户分析。演练数据。",
      documents: analysisDocuments(data),
    },
  ];
}
