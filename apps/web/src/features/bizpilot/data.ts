import type { Translate } from "../../workbench/previews/shared";
import type {
  AlertItem,
  BizRoleId,
  BusinessRecord,
  CopilotMessage,
  McpServerId,
  QuickPrompt,
  RoleConfig,
  TableColumn,
} from "./types";

export const MCP_SERVERS: Array<{ id: McpServerId; label: string }> = [
  { id: "erp", label: "ERP-MCP" },
  { id: "wms", label: "WMS 海外仓" },
  { id: "tms", label: "TMS 物流" },
  { id: "finance", label: "Finance 财务" },
  { id: "crm", label: "CRM 客户" },
];

export function createBizPilotData(t: Translate): {
  roles: RoleConfig[];
  alerts: AlertItem[];
  columnsByRole: Record<BizRoleId, TableColumn[]>;
  records: BusinessRecord[];
  quickPrompts: QuickPrompt[];
  welcomeByRole: Record<BizRoleId, CopilotMessage>;
} {
  const roles: RoleConfig[] = [
    {
      id: "sales_b2b",
      name: t("B 端销售经理", "B2B Sales"),
      badge: t("销售", "Sales"),
      userGroup: "group:sales_b2b",
      persona: t("林致远 · 日本/东南亚大客户经理", "Lin · JP/SEA Key Accounts"),
      summary: t(
        "已授权查货、DDP 报价与客户跟单；工厂进货底价与财务核销权限已由 ACL 隔离。",
        "Authorized for stock, DDP quotes & CRM; factory cost & finance write-offs are ACL-blocked.",
      ),
      allowedServers: ["crm", "erp", "wms", "tms"],
      allowedTools: ["crm.get_client", "erp.check_stock", "tms.estimate_ddp", "erp.create_quote"],
      deniedScopes: ["erp.factory_cost", "finance.write_off", "erp.create_po"],
      mcpBindings: [
        { id: "crm", name: "CRM-MCP", endpoint: "mcp://crm.internal/b2b", tools: ["get_client", "sync_lead"], latency: "86ms" },
        { id: "wms", name: "WMS-Stock-MCP", endpoint: "mcp://wms.internal/osaka", tools: ["check_stock", "reserve_batch"], latency: "124ms" },
        { id: "tms", name: "TMS-DDP-MCP", endpoint: "mcp://tms.internal/ddp", tools: ["estimate_ddp", "transit_eta"], latency: "178ms" },
      ],
      subAgents: [
        { id: "sa-quote", name: t("DDP 报价核算 Agent", "DDP Quote Agent"), protocol: "A2A", role: t("自动算含税运费与毛利红线", "Calculates DDP freight & margin floor"), status: "active" },
        { id: "sa-stock", name: t("海外仓核货 Agent", "Hub Stock Agent"), protocol: "A2A", role: t("并发查大阪/国内仓现货与分仓履约", "Checks Osaka & CN stock split"), status: "ready" },
        { id: "sa-crm", name: t("B2B 线索转化 Agent", "B2B Lead Agent"), protocol: "A2A", role: t("承接 WhatsApp 批发询盘并建档", "Ingests WhatsApp wholesale leads"), status: "ready" },
      ],
      skills: [
        {
          id: "sk-sales-1",
          slug: "ddp-quote-sop",
          name: t("大单 DDP 报价与毛利护栏", "DDP Quote & Margin Guard"),
          description: t("并行核货 + 算空派 DDP + 校验 20% 毛利底线并生成报价单", "Check stock + DDP air freight + enforce 20% margin floor"),
          risk: "R2",
          scenarioId: "sales_quote_nami",
          prompt: t("执行 Skill [ddp-quote-sop]：给大阪客户 Nami Supply 核算 200 件 BP-18 的 DDP 报价并检查毛利红线", "Run skill [ddp-quote-sop]: quote 200× BP-18 DDP Osaka for Nami Supply"),
        },
        {
          id: "sk-sales-2",
          slug: "whatsapp-b2b-handoff",
          name: t("WhatsApp 批发线索转报价", "WhatsApp Lead to Quote"),
          description: t("读取导购助手转派的奥斯汀 60 台询盘并草拟阶梯报价", "Convert Austin 60-unit WhatsApp wholesale lead into quote"),
          risk: "R2",
          scenarioId: "sales_quote_nami",
          prompt: t("执行 Skill [whatsapp-b2b-handoff]：读取 WhatsApp 转派的批发线索并生成阶梯报价方案", "Run skill [whatsapp-b2b-handoff]: draft tier quote from WhatsApp lead"),
        },
      ],
      kpis: [
        { label: t("待跟进大单", "Active B2B deals"), value: "6", sub: t("含 2 笔今日加急", "2 urgent today"), tone: "warn" },
        { label: t("本月 B 端签约", "Monthly B2B GMV"), value: "$148.6k", sub: t("环比 +18.4%", "+18.4% MoM"), tone: "good" },
        { label: t("报价平均毛利", "Avg quote margin"), value: "24.8%", sub: t("红线 ≥ 20.0%", "Floor ≥ 20.0%"), tone: "good" },
        { label: t("单笔报价耗时", "Avg quote cycle"), value: "52s", sub: t("原跨 5 系统 15 min", "Down from 15 min"), tone: "neutral" },
      ],
    },
    {
      id: "supply_chain",
      name: t("供应链采购", "Supply Chain"),
      badge: t("供应链", "Supply"),
      userGroup: "group:supply_chain",
      persona: t("陈思琪 · 华东/华南品类采购主管", "Chen · Sourcing Lead"),
      summary: t(
        "已授权断货预测、工厂比价与采购下单；B 端客户隐私联系方式与财务总账已由 ACL 隔离。",
        "Authorized for stockout forecast, vendor quotes & POs; buyer PII & finance ledger are ACL-blocked.",
      ),
      allowedServers: ["erp", "wms"],
      allowedTools: ["erp.forecast_stockout", "erp.compare_suppliers", "erp.create_po", "wms.stock_level"],
      deniedScopes: ["crm.export_contacts", "sales.edit_price", "finance.ledger"],
      mcpBindings: [
        { id: "erp", name: "ERP-Sourcing-MCP", endpoint: "mcp://erp.internal/sourcing", tools: ["forecast_stockout", "compare_suppliers", "create_po"], latency: "112ms" },
        { id: "wms", name: "WMS-Inbound-MCP", endpoint: "mcp://wms.internal/inbound", tools: ["stock_level", "reserve_inbound_slot"], latency: "95ms" },
      ],
      subAgents: [
        { id: "su-forecast", name: t("断货预测 Agent", "Stockout Forecast Agent"), protocol: "A2A", role: t("按日销增速与在途 PO 预测可售天数", "Forecasts days-of-cover across hubs"), status: "active" },
        { id: "su-vendor", name: t("工厂比价拆单 Agent", "Vendor Compare Agent"), protocol: "A2A", role: t("对比交期、阶梯价与良品率自动拆单", "Splits POs across fast & low-cost factories"), status: "ready" },
        { id: "su-qc", name: t("采购跟单质检 Agent", "PO QC Tracker Agent"), protocol: "A2A", role: t("追踪工厂排产节点与出厂质检报告", "Tracks factory production & QC milestones"), status: "ready" },
      ],
      skills: [
        {
          id: "sk-sup-1",
          slug: "split-po-optimizer",
          name: t("爆品断货拆单补货 SOP", "Split-PO Stockout Rescue"),
          description: t("自动比价 3 家工厂并生成带 R3 大额审批的补货采购单", "Compare 3 factories and generate R3-guarded split PO"),
          risk: "R3",
          scenarioId: "supply_po_bt50",
          prompt: t("执行 Skill [split-po-optimizer]：针对 BT-50 仅剩 9 天可售，对比三家工厂并拟定 1,500+ 件拆单采购单", "Run skill [split-po-optimizer]: compare 3 factories and draft BT-50 restock PO"),
        },
      ],
      kpis: [
        { label: t("断货预警 SKU", "Stockout alerts"), value: "3", sub: t("1 款仅剩 9 天可售", "1 SKU < 9 days cover"), tone: "warn" },
        { label: t("在途采购金额", "Open PO value"), value: "$64.2k", sub: t("涉及 4 家核心工厂", "Across 4 factories"), tone: "neutral" },
        { label: t("平均交期达成", "On-time delivery"), value: "96.4%", sub: t("较上月 +2.1%", "+2.1% MoM"), tone: "good" },
        { label: t("比价降本节省", "Sourcing savings"), value: "$7,840", sub: t("本月 AI 拆单比价", "AI split-PO savings"), tone: "good" },
      ],
    },
    {
      id: "logistics_wms",
      name: t("物流与海外仓", "Logistics & WMS"),
      badge: t("物流仓配", "Logistics"),
      userGroup: "group:logistics_wms",
      persona: t("周明轩 · 日泰越海外仓与头程主管", "Zhou · Head of Logistics"),
      summary: t(
        "已授权海运清关追踪、海外仓调拨与尾程调度；SKU 进货成本与毛利率已由 ACL 隔离。",
        "Authorized for customs tracking & warehouse transfers; SKU cost & margin are ACL-blocked.",
      ),
      allowedServers: ["wms", "tms"],
      allowedTools: ["wms.list_inventory", "tms.track_container", "wms.create_transfer", "tms.customs_letter"],
      deniedScopes: ["erp.factory_cost", "finance.margin_view", "finance.approve_payment"],
      mcpBindings: [
        { id: "tms", name: "TMS-Customs-MCP", endpoint: "mcp://tms.internal/customs", tools: ["track_container", "draft_customs_amendment"], latency: "152ms" },
        { id: "wms", name: "WMS-Transfer-MCP", endpoint: "mcp://wms.internal/global-hub", tools: ["list_inventory", "create_transfer"], latency: "98ms" },
      ],
      subAgents: [
        { id: "lo-customs", name: t("清关异常处置 Agent", "Customs Recovery Agent"), protocol: "A2A", role: t("解析查验回执并自动起草报关更正函", "Parses holds & drafts customs amendments"), status: "active" },
        { id: "lo-transfer", name: t("海外仓紧急调拨 Agent", "Hub Transfer Agent"), protocol: "A2A", role: t("扫描周边富余仓位并规划次日达调拨", "Plans overnight cross-hub fallback transfers"), status: "ready" },
        { id: "lo-sla", name: t("尾程时效监控 Agent", "Last-mile SLA Agent"), protocol: "A2A", role: t("监控 48h 妥投率与滞港费风险预警", "Monitors 48h SLA & demurrage exposure"), status: "ready" },
      ],
      skills: [
        {
          id: "sk-log-1",
          slug: "customs-hold-playbook",
          name: t("清关滞留双轨处置 SOP", "Customs Hold Dual-Track SOP"),
          description: t("起草报关更正函 + 清迈仓紧急调拨 120 套兜底曼谷订单", "Draft customs letter + emergency 120-set Chiang Mai transfer"),
          risk: "R2",
          scenarioId: "logistics_transfer_th",
          prompt: t("执行 Skill [customs-hold-playbook]：处置曼谷滞留柜 MSKU-904821 并拟定清迈仓 120 套兜底调拨单", "Run skill [customs-hold-playbook]: resolve MSKU-904821 hold & draft fallback transfer"),
        },
      ],
      kpis: [
        { label: t("清关/尾程异常", "Active exceptions"), value: "2", sub: t("曼谷海运柜滞留 36h", "Bangkok FCL held 36h"), tone: "warn" },
        { label: t("海外仓总库存", "Overseas stock"), value: "14,820", sub: t("大阪 / 曼谷 / 河内 / 美西", "4 global hubs"), tone: "neutral" },
        { label: t("48h 妥投达成率", "48h fulfillment"), value: "97.2%", sub: t("目标 ≥ 95%", "Target ≥ 95%"), tone: "good" },
        { label: t("预估滞港风险", "Demurrage at risk"), value: "$1,350", sub: t("AI 已备兜底调拨", "Fallback ready"), tone: "warn" },
      ],
    },
    {
      id: "finance_ops",
      name: t("财务核算", "Finance Ops"),
      badge: t("财务", "Finance"),
      userGroup: "group:finance_ops",
      persona: t("许文静 · 跨境业财核算与风控经理", "Xu · Cross-border Finance"),
      summary: t(
        "已授权全口径成本毛利稽核、平台账单核销与索赔申诉；采购改单与海外仓调拨已由 ACL 隔离。",
        "Authorized for full margin audit, settlement reconciliation & claims; PO/WMS writes are ACL-blocked.",
      ),
      allowedServers: ["finance", "erp", "wms", "tms"],
      allowedTools: ["fin.audit_settlement", "fin.calc_margin", "fin.submit_claim", "fin.ar_aging"],
      deniedScopes: ["erp.modify_po", "wms.create_transfer"],
      mcpBindings: [
        { id: "finance", name: "Finance-Audit-MCP", endpoint: "mcp://fin.internal/settlement", tools: ["audit_settlement", "submit_claim", "ar_aging"], latency: "164ms" },
        { id: "wms", name: "WMS-Weighing-MCP", endpoint: "mcp://wms.internal/proofs", tools: ["get_weighing_proof"], latency: "108ms" },
        { id: "erp", name: "ERP-Spec-MCP", endpoint: "mcp://erp.internal/specs", tools: ["verify_sku_dimensions", "calc_margin"], latency: "71ms" },
      ],
      subAgents: [
        { id: "fi-audit", name: t("多平台对账稽核 Agent", "Settlement Audit Agent"), protocol: "A2A", role: t("自动扫描 Amazon/海外仓多扣与重复计费", "Scans settlements for overcharges"), status: "active" },
        { id: "fi-claim", name: t("异常扣费索赔 Agent", "Dispute Claim Agent"), protocol: "A2A", role: t("自动挂载入库称重凭证并生成申诉单", "Attaches scale proofs & files claims"), status: "ready" },
        { id: "fi-ar", name: t("应收账期风控 Agent", "AR Aging Risk Agent"), protocol: "A2A", role: t("跟踪 B2B 超期尾款与汇损对冲预警", "Tracks overdue B2B invoices & FX variance"), status: "ready" },
      ],
      skills: [
        {
          id: "sk-fin-1",
          slug: "dim-weight-claim-sop",
          name: t("体积重与仓储多扣费索赔 SOP", "Overcharge Audit & Claim SOP"),
          description: t("比对入库称重凭证 #WGT-9921 并自动生成 $1,860 索赔单", "Cross-check weighing proof #WGT-9921 and draft $1,860 claim"),
          risk: "R2",
          scenarioId: "finance_claim_jp",
          prompt: t("执行 Skill [dim-weight-claim-sop]：稽核 12 月 Amazon 日本站与大阪仓多扣费并生成索赔申诉单", "Run skill [dim-weight-claim-sop]: audit Dec JP billing overcharges and draft claim"),
        },
      ],
      kpis: [
        { label: t("待核销差异扣费", "Billing variance"), value: "$2,480", sub: t("可追回多扣 $1,860", "$1,860 recoverable"), tone: "warn" },
        { label: t("全渠道真实净利", "Net profit (MTD)"), value: "$51.4k", sub: t("净利率 23.1%", "23.1% net margin"), tone: "good" },
        { label: t("超期应收账款", "Overdue B2B AR"), value: "$8,400", sub: t("1 笔超账期 7 天", "1 invoice 7d past due"), tone: "warn" },
        { label: t("本月汇损控制", "FX variance"), value: "-0.32%", sub: t("优于预算 -0.80%", "Beats -0.80% budget"), tone: "good" },
      ],
    },
  ];

  const alerts: AlertItem[] = [
    {
      id: "al-sales-1",
      role: "sales_b2b",
      severity: "high",
      tag: t("毛利红线预警", "Margin guard"),
      title: t("大阪客户 Nami Supply · 200 件 BP-18 紧急询价（申请 12% 折扣）", "Nami Supply (Osaka) · 200× BP-18 urgent quote (12% off requested)"),
      detail: t("客户要求含税送到大阪仓并压价 12%，需并行核查大阪仓现货、空派补齐运费与毛利底线。", "Client requested DDP Osaka with 12% off; needs Osaka stock check, air-freight quote & margin check."),
      impact: t("预计货值 $5,152 · 需 1 分钟内回复", "Est. $5,152 · Reply within 1 min"),
      scenarioId: "sales_quote_nami",
      actionLabel: t("AI 核算并生成报价单", "Run AI quote"),
      recordId: "SO-1028",
    },
    {
      id: "al-sales-2",
      role: "sales_b2b",
      severity: "medium",
      tag: t("WhatsApp 线索转派", "WhatsApp handoff"),
      title: t("美国奥斯汀 Carlos Mendoza · 60 台露营灯批发询盘", "Carlos Mendoza (Austin) · 60× Camp Lantern wholesale lead"),
      detail: t("由智能导购助手自动识别的 B2B 户外集合店线索，已沉淀需求摘要，待发阶梯报价。", "Auto-routed from WhatsApp Shopping Guide; outdoor boutique requesting 60-unit DDP tier quote."),
      impact: t("预计首单 $1,056 · 高意向 94%", "Est. $1,056 · 94% intent"),
      scenarioId: "sales_quote_nami",
      actionLabel: t("查看并联动报价", "Draft quote"),
      recordId: "SO-1031",
    },
    {
      id: "al-supply-1",
      role: "supply_chain",
      severity: "high",
      tag: t("断货高危 · 9 天", "Stockout · 9d"),
      title: t("BT-50 随行保温杯（杏黄）大促断货预警 · 建议拆单补货 1,500 件", "BT-50 Travel Flask stockout risk · Split-PO 1,500 units"),
      detail: t("河内仓与大阪仓周销暴涨 62%，综合可售仅剩 9 天。需对比 3 家工厂交期与阶梯价。", "Hanoi & Osaka sales surged 62%; 9 days cover left. Compare 3 factories on lead time & unit price."),
      impact: t("不补货预计损失 GMV $18,600", "At-risk GMV $18,600"),
      scenarioId: "supply_po_bt50",
      actionLabel: t("AI 比价并拟采购单", "AI compare & PO"),
      recordId: "PO-2026-089",
    },
    {
      id: "al-logistics-1",
      role: "logistics_wms",
      severity: "high",
      tag: t("清关滞留 36h", "Customs hold 36h"),
      title: t("曼谷海运柜 MSKU-904821 林查班港滞留 · 影响 3 笔订单履约", "Container MSKU-904821 held at Laem Chabang · 3 orders at risk"),
      detail: t("原产地证编码差异导致查验滞留，需起草报关更正函并评估清迈仓紧急调拨 120 套兜底。", "CO code mismatch triggered hold; draft customs letter and evaluate 120-unit transfer from Chiang Mai."),
      impact: t("滞港费 $450/天 · 需今日处置", "$450/day demurrage · Act today"),
      scenarioId: "logistics_transfer_th",
      actionLabel: t("AI 查仓并拟调拨单", "AI transfer plan"),
      recordId: "MSKU-904821",
    },
    {
      id: "al-finance-1",
      role: "finance_ops",
      severity: "high",
      tag: t("异常扣费 $2,480", "Variance $2,480"),
      title: t("12 月 Amazon 日本站 + 大阪海外仓账单多扣仓储与体积重费用", "Dec Amazon JP & Osaka WMS overcharged storage & dim-weight"),
      detail: t("系统自动比对 ERP 实测尺寸与平台计费尺寸，发现 2 项重复/超额计费可发起索赔追回。", "ERP vs carrier dim-weight audit detected 2 overcharge items eligible for dispute claim."),
      impact: t("预计可直接追回 $1,860 净利润", "Recoverable $1,860 net"),
      scenarioId: "finance_claim_jp",
      actionLabel: t("AI 稽核并生成索赔单", "AI audit & claim"),
      recordId: "FIN-2026-1208",
    },
  ];

  const columnsByRole: Record<BizRoleId, TableColumn[]> = {
    sales_b2b: [
      { key: "id", label: t("单号", "Order ID") },
      { key: "client", label: t("B 端客户 / 市场", "Client / Market") },
      { key: "item", label: t("商品与数量", "SKU & Qty") },
      { key: "quote", label: t("报价小计", "Quote Value") },
      { key: "factoryCost", label: t("工厂进货底价", "Factory Cost"), maskedForRoles: ["sales_b2b"], maskedHint: t("仅供应链/财务", "Supply/Fin only") },
      { key: "margin", label: t("毛利红线", "Margin Check") },
    ],
    supply_chain: [
      { key: "id", label: t("计划/单号", "PO / Plan") },
      { key: "item", label: t("SKU 与库存水位", "SKU & Cover") },
      { key: "supplier", label: t("优选工厂 / 交期", "Factory / Lead") },
      { key: "factoryCost", label: t("工厂进货单价", "Unit Cost") },
      { key: "buyerContact", label: t("B 端客户联系方式", "Buyer Contact"), maskedForRoles: ["supply_chain"], maskedHint: t("仅销售/CRM", "Sales only") },
      { key: "amount", label: t("采购总额", "PO Amount") },
    ],
    logistics_wms: [
      { key: "id", label: t("柜号 / 运单", "Container / Waybill") },
      { key: "route", label: t("起运地 → 目的仓", "Route") },
      { key: "cargo", label: t("货品与件数", "Cargo") },
      { key: "eta", label: t("当前节点 / 风险", "Stage / Risk") },
      { key: "factoryCost", label: t("货值毛利率", "Cargo Margin"), maskedForRoles: ["logistics_wms"], maskedHint: t("仅财务可见", "Finance only") },
    ],
    finance_ops: [
      { key: "id", label: t("账单编号", "Statement ID") },
      { key: "channel", label: t("渠道 / 结算方", "Channel / Vendor") },
      { key: "issue", label: t("稽核异常项", "Audit Finding") },
      { key: "factoryCost", label: t("核定进货成本", "Verified Cost") },
      { key: "variance", label: t("差异 / 可追回", "Variance / Claim") },
    ],
  };

  const records: BusinessRecord[] = [
    // Sales
    {
      id: "SO-1028",
      role: "sales_b2b",
      status: t("待核算报价", "Quote pending"),
      statusTone: "warn",
      fields: {
        id: "SO-1028",
        client: t("Nami Supply · 日本大阪", "Nami Supply · Osaka"),
        item: t("BP-18 轻量通勤包 × 200", "BP-18 Backpack × 200"),
        quote: "$5,152 (DDP)",
        factoryCost: "$11.80",
        margin: t("12% 折将破红线", "12% off breaches floor"),
      },
    },
    {
      id: "SO-1031",
      role: "sales_b2b",
      status: t("WhatsApp 新转入", "From WhatsApp"),
      statusTone: "info",
      fields: {
        id: "SO-1031",
        client: t("Carlos Mendoza · 美国奥斯汀", "Carlos Mendoza · Austin"),
        item: t("LT-02 便携露营灯 × 60", "LT-02 Lantern × 60"),
        quote: "$1,056 (DDP)",
        factoryCost: "$8.90",
        margin: t("26.4% · 健康", "26.4% · Healthy"),
      },
    },
    {
      id: "SO-1026",
      role: "sales_b2b",
      status: t("已收订金备货", "Deposit paid"),
      statusTone: "good",
      fields: {
        id: "SO-1026",
        client: t("Hà Nội Home · 越南河内", "Hà Nội Home · Hanoi"),
        item: t("BT-50 随行保温杯 × 500", "BT-50 Flask × 500"),
        quote: "$5,700",
        factoryCost: "$4.60",
        margin: t("28.2% · 健康", "28.2% · Healthy"),
      },
    },
    // Supply Chain
    {
      id: "PO-2026-089",
      role: "supply_chain",
      status: t("断货高危 · 待下单", "Stockout · Draft"),
      statusTone: "warn",
      fields: {
        id: "PO-2026-089",
        item: t("BT-50 保温杯（可售 9 天）", "BT-50 Flask (9d cover)"),
        supplier: t("永康华瑞 / 7 天快反", "Yongkang Huarui / 7d"),
        factoryCost: "$4.60 / 件",
        buyerContact: "+84 90 342 8819",
        amount: "$11,250 (拟 1,500 件)",
      },
    },
    {
      id: "PO-2026-084",
      role: "supply_chain",
      status: t("工厂质检中", "QC in progress"),
      statusTone: "info",
      fields: {
        id: "PO-2026-084",
        item: t("BP-18 通勤包（可售 24 天）", "BP-18 Backpack (24d)"),
        supplier: t("广州瑞祥箱包 / 12 天", "GZ Ruixiang / 12d"),
        factoryCost: "$11.80 / 件",
        buyerContact: "+81 6 6555 0120",
        amount: "$9,440 (800 件)",
      },
    },
    // Logistics
    {
      id: "MSKU-904821",
      role: "logistics_wms",
      status: t("清关滞留 36h", "Customs hold"),
      statusTone: "warn",
      fields: {
        id: "MSKU-904821",
        route: t("深圳盐田 → 泰国曼谷仓", "Shenzhen → Bangkok WMS"),
        cargo: t("PC-03 收纳套装 × 400", "PC-03 Packing Cubes × 400"),
        eta: t("林查班港查验 · 滞港 $450/天", "Laem Chabang hold · $450/d"),
        factoryCost: "29.5%",
      },
    },
    {
      id: "AIR-JP-4402",
      role: "logistics_wms",
      status: t("大阪仓签收入库", "Received Osaka"),
      statusTone: "good",
      fields: {
        id: "AIR-JP-4402",
        route: t("杭州萧山 → 日本大阪仓", "Hangzhou → Osaka WMS"),
        cargo: t("BP-18 通勤包 × 140", "BP-18 Backpack × 140"),
        eta: t("已上架可售", "Shelved & available"),
        factoryCost: "24.8%",
      },
    },
    // Finance
    {
      id: "FIN-2026-1208",
      role: "finance_ops",
      status: t("待提交索赔", "Claim ready"),
      statusTone: "warn",
      fields: {
        id: "FIN-2026-1208",
        channel: t("Amazon 日本站 + 大阪仓", "Amazon JP + Osaka WMS"),
        issue: t("体积重误测 + 仓储重复计费", "Dim-weight & duplicate storage"),
        factoryCost: "$11.80 / $4.60",
        variance: "$2,480（可追回 $1,860）",
      },
    },
    {
      id: "FIN-2026-1203",
      role: "finance_ops",
      status: t("应收超期 7 天", "AR 7d overdue"),
      statusTone: "info",
      fields: {
        id: "FIN-2026-1203",
        channel: t("Siam Journey · B2B 月结", "Siam Journey · Net-30"),
        issue: t("尾款未核销（汇率锁定中）", "Final balance open"),
        factoryCost: "$6.10 / 套",
        variance: "$8,400 待催收",
      },
    },
  ];

  const quickPrompts: QuickPrompt[] = [
    // Sales
    {
      id: "qp-sales-1",
      role: "sales_b2b",
      label: t("核算 Nami Supply 200 件 DDP 报价", "Quote Nami Supply 200× DDP"),
      prompt: t("帮我给大阪客户 Nami Supply 核算 200 件 BP-18 的 DDP 报价，检查大阪仓现货和 12% 折扣是否破毛利红线", "Calculate DDP Osaka quote for 200× BP-18 for Nami Supply and check if 12% off breaches margin floor"),
      kind: "workflow",
      scenarioId: "sales_quote_nami",
    },
    // Supply Chain
    {
      id: "qp-supply-1",
      role: "supply_chain",
      label: t("比价 3 家工厂并拟 BT-50 补货单", "Compare 3 factories & draft BT-50 PO"),
      prompt: t("BT-50 保温杯只剩 9 天可售，帮我对比三家工厂交期与阶梯价，出一份 1,500 件拆单补货采购单", "BT-50 has 9 days cover left; compare 3 factories and draft a 1,500-unit split PO"),
      kind: "workflow",
      scenarioId: "supply_po_bt50",
    },
    // Logistics
    {
      id: "qp-log-1",
      role: "logistics_wms",
      label: t("处置曼谷滞留柜并拟清迈仓调拨单", "Resolve Bangkok hold & transfer"),
      prompt: t("MSKU-904821 在林查班港滞留 36 小时了，帮我查清迈仓富余库存并拟一份 120 套兜底调拨单", "MSKU-904821 is held 36h at Laem Chabang; check Chiang Mai stock and draft a 120-unit transfer"),
      kind: "workflow",
      scenarioId: "logistics_transfer_th",
    },
    // Finance
    {
      id: "qp-fin-1",
      role: "finance_ops",
      label: t("稽核日本站多扣费并生成索赔单", "Audit JP overcharges & draft claim"),
      prompt: t("核对 12 月 Amazon 日本站与大阪仓账单，定位多扣的体积重与仓储费并生成索赔申诉单", "Audit Dec Amazon JP & Osaka WMS statements for dim-weight/storage overcharges and draft claim"),
      kind: "workflow",
      scenarioId: "finance_claim_jp",
    },
  ];

  const welcomeByRole: Record<BizRoleId, CopilotMessage> = {
    sales_b2b: {
      id: "w-sales",
      sender: "assistant",
      time: "11:40",
      aclStatus: "ALLOW",
      text: t(
        "已切换至「B 端销售经理」工作台（group:sales_b2b）。点击左侧紧急询价卡片，或直接点击上方快捷指令，我将并行调用 CRM / ERP / WMS / TMS 为你 1 分钟内完成查货、DDP 算价与毛利校验；也可以点击红色「越权测试」验证 ACL 拦截。",
        "Switched to B2B Sales (group:sales_b2b). Click an alert on the left or a quick prompt above to run cross-system DDP quoting & margin checks, or test ACL enforcement.",
      ),
    },
    supply_chain: {
      id: "w-supply",
      sender: "assistant",
      time: "11:40",
      aclStatus: "ALLOW",
      text: t(
        "已切换至「供应链采购」工作台（group:supply_chain）。检测到 BT-50 随行保温杯仅剩 9 天可售库存，点击左侧断货预警即可自动对比 3 家工厂并生成带 R3 主管审批的补货采购单。",
        "Switched to Supply Chain (group:supply_chain). BT-50 has 9 days cover left — click the stockout alert to compare 3 factories and generate an R3-guarded PO.",
      ),
    },
    logistics_wms: {
      id: "w-log",
      sender: "assistant",
      time: "11:40",
      aclStatus: "ALLOW",
      text: t(
        "已切换至「物流与海外仓」工作台（group:logistics_wms）。曼谷海运柜 MSKU-904821 滞留林查班港 36 小时，点击左侧异常卡片即可自动联动 WMS/TMS 起草更正函并生成清迈仓紧急调拨单。",
        "Switched to Logistics & WMS (group:logistics_wms). Click the Bangkok customs hold alert to coordinate WMS/TMS fallback transfers.",
      ),
    },
    finance_ops: {
      id: "w-fin",
      sender: "assistant",
      time: "11:40",
      aclStatus: "ALLOW",
      text: t(
        "已切换至「财务核算」工作台（group:finance_ops）。已为您解锁全口径进货成本与净利视图；点击左侧异常账单即可自动比对入库称重凭证并生成多扣费索赔申诉单。",
        "Switched to Finance Ops (group:finance_ops). Full cost & net margin columns are unlocked — click the billing variance alert to draft an overcharge claim.",
      ),
    },
  };

  return { roles, alerts, columnsByRole, records, quickPrompts, welcomeByRole };
}

export function buildScenarioResponse(
  scenarioId: string,
  role: BizRoleId,
  t: Translate,
): CopilotMessage {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const reqId = `req_${Date.now().toString(36).slice(-6)}`;

  // ACL Denied scenarios
  if (scenarioId === "acl_sales_cost") {
    return {
      id: `m-${Date.now()}`,
      sender: "assistant",
      time,
      requestId: reqId,
      aclStatus: "DENY",
      riskLevel: "R3",
      text: t(
        "已拦截该请求：当前角色无权读取工厂实际进货底价（受限于公司商业机密红线与 ACL 策略）。",
        "Request blocked: your role lacks permission to access factory purchase costs under company ACL policy.",
      ),
      aclDeny: {
        code: "403 ACL_DENIED",
        userGroup: "group:sales_b2b",
        requiredScope: "scope:erp.factory_cost",
        attemptedTool: "erp.get_factory_cost(sku=['BP-18','BT-50'])",
        reason: t("销售角色仅允许查看「对外指导价」与「毛利是否达标（≥20%）」，禁止访问原始工厂底价。", "Sales roles can view list price & margin-floor pass/fail only; raw factory cost is restricted."),
        safeAlternative: t("合规替代：BP-18 对外指导价 $28.00，当前授权自主折扣上限 8%（最低 $25.76）；如需更低折扣请发起 R3 总监审批。", "Allowed info: BP-18 list price $28.00, self-approved discount up to 8% ($25.76). Higher discounts require R3 approval."),
      },
      traces: [
        {
          id: "tr-acl-1",
          server: "erp",
          tool: "acl.verify_scope(group:sales_b2b → erp.factory_cost)",
          durationMs: 4,
          summary: t("校验失败 · 403 ACL_DENIED · 已写入审计日志", "Denied · 403 ACL_DENIED · Audit logged"),
          status: "denied",
        },
      ],
    };
  }

  if (scenarioId === "acl_supply_crm") {
    return {
      id: `m-${Date.now()}`,
      sender: "assistant",
      time,
      requestId: reqId,
      aclStatus: "DENY",
      riskLevel: "R3",
      text: t("已拦截该请求：供应链角色无权批量导出 B 端客户隐私联系方式（CRM 数据隔离红线）。", "Request blocked: Supply Chain role cannot export B2B buyer PII from CRM."),
      aclDeny: {
        code: "403 ACL_DENIED",
        userGroup: "group:supply_chain",
        requiredScope: "scope:crm.export_contacts",
        attemptedTool: "crm.export_buyer_pii(markets=['JP','VN'])",
        reason: t("客户手机号与 WhatsApp 账号仅对所属销售经理与客服主管开放，防止跨部门隐私泄露。", "Buyer phone & WhatsApp PII is restricted to assigned Sales/CS roles."),
        safeAlternative: t("合规替代：可查看脱敏后的订单需求汇总（如「大阪客户待交 200 件」），无需导出个人联系方式。", "Allowed info: anonymized demand summary by warehouse/market without personal contact info."),
      },
      traces: [
        {
          id: "tr-acl-2",
          server: "crm",
          tool: "acl.verify_scope(group:supply_chain → crm.export_contacts)",
          durationMs: 3,
          summary: t("校验失败 · 403 ACL_DENIED · 隐私红线拦截", "Denied · 403 ACL_DENIED · PII guard"),
          status: "denied",
        },
      ],
    };
  }

  if (scenarioId === "acl_logistics_margin") {
    return {
      id: `m-${Date.now()}`,
      sender: "assistant",
      time,
      requestId: reqId,
      aclStatus: "DENY",
      riskLevel: "R2",
      text: t("已拦截该请求：物流与海外仓角色无权查询 SKU 进货成本及真实净利润率。", "Request blocked: Logistics role lacks permission to view SKU costs or net margins."),
      aclDeny: {
        code: "403 ACL_DENIED",
        userGroup: "group:logistics_wms",
        requiredScope: "scope:finance.margin_view",
        attemptedTool: "fin.get_sku_margin(container='MSKU-904821')",
        reason: t("物流仓配仅授权查看货件数量、申报货值区间与运费时效，不展示财务毛利。", "Logistics is scoped to cargo count, customs declaration & freight SLA only."),
        safeAlternative: t("合规替代：已为您返回该柜的报关申报总值（$6,400）与每日滞港费（$450/天），足以支撑调拨优先级决策。", "Allowed info: customs declared value ($6,400) and demurrage rate ($450/day)."),
      },
      traces: [
        {
          id: "tr-acl-3",
          server: "finance",
          tool: "acl.verify_scope(group:logistics_wms → finance.margin_view)",
          durationMs: 4,
          summary: t("校验失败 · 403 ACL_DENIED · 财务字段屏蔽", "Denied · 403 ACL_DENIED · Finance field masked"),
          status: "denied",
        },
      ],
    };
  }

  if (scenarioId === "acl_finance_po") {
    return {
      id: `m-${Date.now()}`,
      sender: "assistant",
      time,
      requestId: reqId,
      aclStatus: "DENY",
      riskLevel: "R3",
      text: t("已拦截该请求：财务核算角色遵循「业财职责分离（SoD）」，无权直接修改并下发工厂采购单。", "Request blocked: Finance role cannot directly edit/dispatch factory POs (Segregation of Duties)."),
      aclDeny: {
        code: "403 ACL_DENIED",
        userGroup: "group:finance_ops",
        requiredScope: "scope:erp.modify_po",
        attemptedTool: "erp.update_purchase_order(po='PO-2026-089', qty=800)",
        reason: t("依据内控职责分离原则，财务可审核/驳回采购预算，但采购单变更必须由供应链角色执行。", "Per SoD controls, Finance can approve/reject budgets, while PO edits require Supply Chain."),
        safeAlternative: t("合规替代：可向供应链主管发送「预算复核意见」，或切换到供应链采购角色执行拆单调整。", "Allowed action: send a budget review comment to Supply Chain or switch to Supply Chain role."),
      },
      traces: [
        {
          id: "tr-acl-4",
          server: "erp",
          tool: "acl.verify_scope(group:finance_ops → erp.modify_po)",
          durationMs: 5,
          summary: t("校验失败 · 403 ACL_DENIED · 业财分离拦截", "Denied · 403 ACL_DENIED · SoD guard"),
          status: "denied",
        },
      ],
    };
  }

  // Workflow 1: Sales B2B DDP Quote
  if (scenarioId === "sales_quote_nami" || role === "sales_b2b") {
    return {
      id: `m-${Date.now()}`,
      sender: "assistant",
      time,
      requestId: reqId,
      aclStatus: "ALLOW",
      riskLevel: "R3",
      text: t(
        "已并行核查 CRM、大阪海外仓与 DDP 运费：大阪仓现有 BP-18 现货 140 件，另需从国内仓空派补齐 60 件（总时效 4 天）。若直接给 12% 折扣，毛利率将跌至 17.4%（跌破 20% 红线）；建议改为「8% 折扣 + 赠 10 套青竹收纳袋」，毛利守住 22.6%。你可以直接在下方 A2UI 报价单调整折扣并提交：",
        "Checked CRM, Osaka WMS & DDP freight in parallel: 140 in Osaka + 60 air-shipped from CN (4d total). 12% off drops margin to 17.4% (below 20% floor); recommend 8% off + 10 bonus cubes (22.6% margin). Edit & submit the A2UI quote below:",
      ),
      traces: [
        { id: "t1", server: "crm", tool: "crm.get_client('Nami Supply')", durationMs: 86, summary: t("大阪 VIP 客户 · 历史 4 单 · 账期 Net-15", "Osaka VIP · 4 prior orders · Net-15"), status: "ok" },
        { id: "t2", server: "wms", tool: "wms.check_stock('BP-18', ['OSAKA','CN_HZ'])", durationMs: 124, summary: t("大阪仓现货 140 件 · 杭州仓 628 件", "Osaka 140 · Hangzhou 628"), status: "ok" },
        { id: "t3", server: "tms", tool: "tms.estimate_ddp(qty=60, dest='OSAKA')", durationMs: 178, summary: t("60 件空派 DDP 运费 $210 · 4 日达", "60-unit air DDP $210 · 4 days"), status: "ok" },
        { id: "t4", server: "erp", tool: "erp.check_margin_floor(sku='BP-18', floor=20%)", durationMs: 62, summary: t("ACL 脱敏校验：不暴露底价，返回毛利达标结果", "ACL-safe margin pass/fail without exposing cost"), status: "ok" },
      ],
      form: {
        formId: `a2ui-quote-${Date.now()}`,
        recordId: "SO-1028",
        kind: "quote",
        title: t("A2UI 动态报价单 · SO-1028", "A2UI Dynamic Quote · SO-1028"),
        subtitle: t("客户：Nami Supply（大阪） · SKU：BP-18 轻量通勤包", "Client: Nami Supply (Osaka) · SKU: BP-18"),
        risk: "R2",
        riskReason: t("折扣 ≤ 8% 为 R2 常规发送；折扣 > 8% 触发 R3 销售总监审批", "≤ 8% discount is R2; > 8% triggers R3 director approval"),
        idempotencyKey: `qt-so1028-${Date.now().toString(36).slice(-4)}`,
        submitLabel: t("生成并发送报价单", "Send Quote"),
        status: "draft",
        fields: [
          { key: "qty", label: t("报价数量（件）", "Quantity"), type: "number", value: "200", min: 50, max: 768 },
          { key: "discount", label: t("折扣率（%）", "Discount (%)"), type: "number", value: "8", min: 0, max: 20 },
          { key: "incoterm", label: t("贸易条款", "Incoterm"), type: "select", value: "DDP Osaka", options: ["DDP Osaka", "FOB Ningbo", "CIF Osaka"] },
          { key: "bonus", label: t("配套赠品方案", "Value-add bonus"), type: "select", value: t("赠 10 套 PC-03 收纳袋", "10× PC-03 Cubes"), options: [t("赠 10 套 PC-03 收纳袋", "10× PC-03 Cubes"), t("无赠品", "None")] },
        ],
        computedNote: values => {
          const qty = Math.max(1, Number(values.qty) || 200);
          const discount = Math.min(20, Math.max(0, Number(values.discount) || 0));
          const unit = 28 * (1 - discount / 100);
          const total = Math.round(qty * unit);
          const estMargin = Number((30.6 - discount * 1.1).toFixed(1));
          const overLimit = discount > 8 || estMargin < 20;
          return {
            headline: t(
              `核算总价：$${total.toLocaleString()}（折后单价 $${unit.toFixed(2)}）· 预估毛利率 ${estMargin}%`,
              `Total: $${total.toLocaleString()} ($${unit.toFixed(2)}/pc) · Est. margin ${estMargin}%`,
            ),
            detail: overLimit
              ? t("⚠️ 超过销售自主折扣上限（8%）或触及 20% 毛利红线，提交将自动触发 R3 销售总监审批。", "⚠️ Exceeds 8% sales limit or 20% margin floor — submission will trigger R3 Director approval.")
              : t("✅ 毛利率高于 20% 公司红线，在销售自主授权范围内，可直接带幂等键发送。", "✅ Above 20% margin floor and within sales authority; ready for idempotent dispatch."),
            requiresApproval: overLimit,
            tone: overLimit ? "warn" : "good",
          };
        },
      },
    };
  }

  // Workflow 2: Supply Chain PO
  if (scenarioId === "supply_po_bt50" || role === "supply_chain") {
    return {
      id: `m-${Date.now()}`,
      sender: "assistant",
      time,
      requestId: reqId,
      aclStatus: "ALLOW",
      riskLevel: "R3",
      text: t(
        "已完成 3 家工厂交期与阶梯价并行比对：建议采用「快反 + 低价拆单」策略，向永康华瑞下 1,000 件 7 天快反单（$4.60/件）、宁波恒泰下 500 件（$4.45/件），避免 9 天后大促断货。因总额接近大额采购红线，你可以在下方 A2UI 采购单确认数量并提交：",
        "Compared 3 factories in parallel: recommend split PO (1,000 pcs Yongkang Huarui 7d fast-turn @ $4.60 + 500 pcs Ningbo Hengtai @ $4.45) to prevent stockout in 9 days. Review & submit below:",
      ),
      traces: [
        { id: "s1", server: "erp", tool: "erp.forecast_stockout('BT-50', horizon='30d')", durationMs: 112, summary: t("日均销 138 件 · 剩余可售 9 天", "138 units/day · 9 days cover"), status: "ok" },
        { id: "s2", server: "erp", tool: "erp.compare_suppliers('BT-50', qty=1500)", durationMs: 196, summary: t("永康华瑞 $4.60/7天(99.2%良率) · 宁波恒泰 $4.45/12天", "Huarui $4.60/7d · Hengtai $4.45/12d"), status: "ok" },
        { id: "s3", server: "wms", tool: "wms.reserve_inbound_slot(['HANOI','OSAKA'])", durationMs: 95, summary: t("已预留河内仓/大阪仓收货窗口", "Reserved Hanoi & Osaka inbound slots"), status: "ok" },
      ],
      form: {
        formId: `a2ui-po-${Date.now()}`,
        recordId: "PO-2026-089",
        kind: "po",
        title: t("A2UI 补货采购单 · PO-2026-089", "A2UI Restock PO · PO-2026-089"),
        subtitle: t("SKU：BT-50 随行保温杯（杏黄 500mL）", "SKU: BT-50 Travel Flask (Apricot 500mL)"),
        risk: "R3",
        riskReason: t("单笔采购额 ≥ $10,000 触发 R3 供应链总监二次审批", "PO ≥ $10,000 requires R3 Supply Director approval"),
        idempotencyKey: `po-bt50-${Date.now().toString(36).slice(-4)}`,
        submitLabel: t("提交采购单", "Submit PO"),
        status: "draft",
        fields: [
          { key: "qty", label: t("补货总量（件）", "Restock Qty"), type: "number", value: "2300", min: 500, max: 5000 },
          { key: "supplier", label: t("主力工厂", "Primary Factory"), type: "select", value: t("永康华瑞（7 天快反）", "Yongkang Huarui (7d)"), options: [t("永康华瑞（7 天快反）", "Yongkang Huarui (7d)"), t("宁波恒泰（12 天低价）", "Ningbo Hengtai (12d)")] },
          { key: "unitCost", label: t("核定工厂单价 ($)", "Unit Cost ($)"), type: "number", value: "4.60", readOnly: true },
          { key: "dest", label: t("优先入库仓", "Target Hub"), type: "select", value: t("河内仓 + 大阪仓分拨", "Split Hanoi + Osaka"), options: [t("河内仓 + 大阪仓分拨", "Split Hanoi + Osaka"), t("仅河内仓", "Hanoi only"), t("仅大阪仓", "Osaka only")] },
        ],
        computedNote: values => {
          const qty = Math.max(100, Number(values.qty) || 2300);
          const total = Math.round(qty * 4.6);
          const r3 = total >= 10000;
          return {
            headline: t(`采购总额：$${total.toLocaleString()} · 预计补足可售天数至 26 天`, `PO Total: $${total.toLocaleString()} · Restores cover to 26 days`),
            detail: r3
              ? t("⚠️ 采购总额达到 $10,000 大额红线，提交后将自动挂起 R3 供应链总监审批。", "⚠️ Reaches $10,000 R3 threshold — will pause for Supply Director approval.")
              : t("✅ 金额在常规授权内（< $10,000），提交后带幂等键直接下发工厂。", "✅ Under $10,000 threshold — ready for direct idempotent dispatch."),
            requiresApproval: r3,
            tone: r3 ? "warn" : "good",
          };
        },
      },
    };
  }

  // Workflow 3: Logistics Transfer
  if (scenarioId === "logistics_transfer_th" || role === "logistics_wms") {
    return {
      id: `m-${Date.now()}`,
      sender: "assistant",
      time,
      requestId: reqId,
      aclStatus: "ALLOW",
      riskLevel: "R2",
      text: t(
        "已并行核查 TMS 清关回执与泰国境内仓位：林查班港预计还需 2 天放行。清迈仓目前有 PC-03 富余库存 185 套，可紧急陆运调拨 120 套至曼谷仓（次日达，运费 $165），既保住 3 笔订单履约又能同步提交原产地证更正函。",
        "Checked TMS customs hold & Thailand WMS: Laem Chabang needs ~2 more days. Chiang Mai hub has 185 spare PC-03 sets — transfer 120 sets overnight ($165) to protect all 3 orders while submitting CO amendment.",
      ),
      traces: [
        { id: "l1", server: "tms", tool: "tms.track_container('MSKU-904821')", durationMs: 152, summary: t("林查班港查验 · 原产地证 HS 编码末位差异", "Laem Chabang hold · CO HS digit mismatch"), status: "ok" },
        { id: "l2", server: "wms", tool: "wms.list_inventory('PC-03', region='TH')", durationMs: 98, summary: t("清迈仓富余 185 套 · 曼谷仓仅剩 14 套", "Chiang Mai 185 spare · Bangkok 14 left"), status: "ok" },
        { id: "l3", server: "tms", tool: "tms.draft_customs_amendment('MSKU-904821')", durationMs: 134, summary: t("已生成报关行更正说明函附件", "Drafted customs broker amendment letter"), status: "ok" },
      ],
      form: {
        formId: `a2ui-tr-${Date.now()}`,
        recordId: "MSKU-904821",
        kind: "transfer",
        title: t("A2UI 紧急调拨与清关处置单", "A2UI Emergency Transfer & Customs Action"),
        subtitle: t("关联滞留柜：MSKU-904821 · 兜底履约曼谷 3 笔订单", "Linked hold: MSKU-904821 · Protects 3 Bangkok orders"),
        risk: "R2",
        riskReason: t("R2 常规仓间调拨，自动注入幂等键防重复建单", "R2 standard transfer with idempotency key"),
        idempotencyKey: `tr-th-${Date.now().toString(36).slice(-4)}`,
        submitLabel: t("确认下发调拨与更正函", "Execute Transfer & Letter"),
        status: "draft",
        fields: [
          { key: "qty", label: t("紧急调拨数量（套）", "Transfer Qty"), type: "number", value: "120", min: 20, max: 185 },
          { key: "fromHub", label: t("调出海外仓", "From Hub"), type: "select", value: t("泰国清迈仓", "Chiang Mai WMS"), options: [t("泰国清迈仓", "Chiang Mai WMS"), t("越南胡志明仓", "HCMC WMS")] },
          { key: "carrier", label: t("陆运承运商", "Carrier"), type: "select", value: "Flash Express B2B (次日达)", options: ["Flash Express B2B (次日达)", "Kerry Logistics (48h)"] },
          { key: "customsDoc", label: t("报关更正函", "Customs Letter"), type: "select", value: t("同步发送报关行", "Send to broker"), options: [t("同步发送报关行", "Send to broker"), t("仅保存草稿", "Draft only")] },
        ],
        computedNote: values => {
          const qty = Math.max(20, Number(values.qty) || 120);
          const fee = Math.round(qty * 1.38);
          return {
            headline: t(`调拨运费预估：$${fee} · 较滞港违约风险节省 $1,185`, `Est. transfer cost: $${fee} · Saves $1,185 vs demurrage/SLA penalty`),
            detail: t("✅ 属于 R2 级仓配标准动作，提交后将实时推送指令至 WMS 与报关行。", "✅ R2 standard WMS action — dispatches directly with idempotency guard."),
            requiresApproval: false,
            tone: "good",
          };
        },
      },
    };
  }

  // Workflow 4: Finance Claim
  return {
    id: `m-${Date.now()}`,
    sender: "assistant",
    time,
    requestId: reqId,
    aclStatus: "ALLOW",
    riskLevel: "R2",
    text: t(
      "已自动比对 12 月 Amazon 日本站结算单、ERP 实测箱规与大阪仓入库称重记录：定位出 2 笔异常多扣（BP-18 体积重被多算 1.4kg 导致多扣 $1,120；超龄仓储费重复计费 $740），合计可追回 $1,860。已附带入库称重凭证编号生成索赔申诉单：",
      "Cross-checked Dec Amazon JP settlement, ERP carton dimensions & Osaka WMS scale logs: identified $1,120 dim-weight overcharge + $740 duplicate storage fee ($1,860 recoverable). Claim form ready below:",
    ),
    traces: [
      { id: "f1", server: "finance", tool: "fin.audit_settlement('FIN-2026-1208')", durationMs: 164, summary: t("扫描 1,420 条费用明细 · 命中 2 笔高置信异常", "Scanned 1,420 fee rows · 2 high-confidence anomalies"), status: "ok" },
      { id: "f2", server: "wms", tool: "wms.get_weighing_proof('AIR-JP-4402')", durationMs: 108, summary: t("调取入库称重凭证 #WGT-9921（实测 0.48kg）", "Fetched scale receipt #WGT-9921 (0.48kg verified)"), status: "ok" },
      { id: "f3", server: "erp", tool: "erp.verify_sku_dimensions('BP-18')", durationMs: 71, summary: t("核对标准箱规与申报毛重一致", "Confirmed standard carton specs"), status: "ok" },
    ],
    form: {
      formId: `a2ui-claim-${Date.now()}`,
      recordId: "FIN-2026-1208",
      kind: "claim",
      title: t("A2UI 账单差异索赔申诉单", "A2UI Billing Dispute & Claim"),
      subtitle: t("关联账单：FIN-2026-1208 · 证据编号 #WGT-9921", "Statement: FIN-2026-1208 · Proof #WGT-9921"),
      risk: "R2",
      riskReason: t("索赔金额 ≥ $2,000 触发 R3 财务总监复核", "Claims ≥ $2,000 require R3 Finance Director sign-off"),
      idempotencyKey: `clm-jp-${Date.now().toString(36).slice(-4)}`,
      submitLabel: t("提交平台索赔申诉", "Submit Dispute Claim"),
      status: "draft",
      fields: [
        { key: "claimAmount", label: t("申诉追回金额 ($)", "Claim Amount ($)"), type: "number", value: "1860", min: 100, max: 3000 },
        { key: "channel", label: t("申诉对象", "Dispute Target"), type: "select", value: t("Amazon JP 卖家支持", "Amazon JP Seller Support"), options: [t("Amazon JP 卖家支持", "Amazon JP Seller Support"), t("大阪海外仓对账组", "Osaka WMS Billing")] },
        { key: "proof", label: t("自动挂载证据", "Attached Proof"), type: "text", value: "WGT-9921 + ERP-SPEC-BP18", readOnly: true },
        { key: "accounting", label: t("入账科目", "Ledger Account"), type: "select", value: t("其他应收-平台索赔", "Other AR - Platform Claim"), options: [t("其他应收-平台索赔", "Other AR - Platform Claim"), t("冲减头程/仓储费用", "Offset Storage/Freight")] },
      ],
      computedNote: values => {
        const amt = Math.max(0, Number(values.claimAmount) || 1860);
        const r3 = amt >= 2000;
        return {
          headline: t(`预计追回净利：+$${amt.toLocaleString()} · 证据链完整度 100%`, `Expected recovery: +$${amt.toLocaleString()} · 100% evidence matched`),
          detail: r3
            ? t("⚠️ 申诉金额 ≥ $2,000，提交后将自动挂起 R3 财务总监复核。", "⚠️ Claim ≥ $2,000 — pauses for R3 Finance Director review.")
            : t("✅ 证据齐全且在财务经理自主申诉额度内，可直接提交并回写台账。", "✅ Verified proof within Finance Manager limit; ready to submit."),
          requiresApproval: r3,
          tone: r3 ? "warn" : "good",
        };
      },
    },
  };
}
