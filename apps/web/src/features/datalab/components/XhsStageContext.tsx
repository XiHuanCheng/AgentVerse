import type { ReactNode } from "react";
import type { XhsProductDto, XhsSampleDto, XhsStage } from "../../../lib/config-api";

type StageDetails = {
  inputs: readonly (readonly [input: string, source: string])[];
  capabilities: readonly string[];
  mode: "manual" | "model" | "rules";
  interfaces: readonly (readonly [name: string, status: string])[];
  confirmation: string;
  artifact: string;
};

const details: Record<XhsStage, StageDetails> = {
  samples: {
    inputs: [["品类词、目标人群", "产品档案"], ["关键词、笔记链接及可见数据", "平台查找与手工录入"], ["历史复盘规则", "诊断与决策"]],
    capabilities: ["查看低粉高赞、互动、时效及意向信号"],
    mode: "manual",
    interfaces: [["关键词搜索", "打开小红书网页"], ["笔记资料与数据", "手工录入"]],
    confirmation: "逐篇确认入选或剔除，填写剔除原因。",
    artifact: "样本库与筛选记录",
  },
  decode: {
    inputs: [["样本标题、封面字、正文和评论意向", "找爆款"], ["卖点、目标人群与使用场景", "产品档案"], ["已保存的拆解规则", "本节点规则"]],
    capabilities: ["选题、标题、封面", "正文结构、评论区需求、迁移规则"],
    mode: "model",
    interfaces: [["样本资料", "使用已录入内容"]],
    confirmation: "核对六项拆解，确认哪些规则可用于改写。",
    artifact: "拆解记录与迁移规则",
  },
  rewrite: {
    inputs: [["六项拆解与迁移规则", "拆解"], ["产品卖点、人群、场景与证据", "产品档案"], ["写作规范与改稿记录", "本节点规则"]],
    capabilities: ["按产品、人群或场景中的一个变量改写", "生成标题、封面字和正文"],
    mode: "model",
    interfaces: [["草稿与对照变体", "工作台内编辑与保存"]],
    confirmation: "编辑草稿，记录改稿原因并核对单变量对照。",
    artifact: "原创草稿与变体记录",
  },
  publish: {
    inputs: [["标题、封面字与完整草稿", "改写生成"], ["发布检查清单", "本节点规则"], ["产品卖点与证据", "产品档案"]],
    capabilities: ["检查体验、功效承诺与原创性风险"],
    mode: "model",
    interfaces: [["笔记发布", "在小红书人工发布"], ["发布结果", "手工登记链接和日期"]],
    confirmation: "核对检查清单，确认定稿，发布后登记笔记链接。",
    artifact: "定稿、检查记录与发布链接",
  },
  backfill: {
    inputs: [["笔记链接与发布日期", "定稿与发布"], ["曝光、浏览、互动和询单", "手工录入"], ["点击率与浏览量的评级阈值", "本节点规则"]],
    capabilities: ["计算点击率与互动率，按阈值评级"],
    mode: "rules",
    interfaces: [["小红书笔记数据", "查看平台后手工回填"]],
    confirmation: "核对统计口径与实际读数，再保存评级。",
    artifact: "运营数据及评级",
  },
  diagnose: {
    inputs: [["曝光、点击、互动及询单", "回填与评级"], ["样本规则、改写变量与变体", "拆解与改写"], ["历史复盘决策", "本节点规则"]],
    capabilities: ["按漏斗定位表现瓶颈", "汇总规则的复用与表现记录"],
    mode: "rules",
    interfaces: [["复盘与处置", "工作台内决策，平台操作由人工执行"]],
    confirmation: "选择下一轮动作，保存决策和具体原因。",
    artifact: "复盘结论、决策与规则表现",
  },
};

const card = "min-w-0 rounded-xl border border-slate-200 bg-white p-3";
const heading = "text-sm font-semibold text-slate-900";

function ContextRows({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className="mt-2 divide-y divide-slate-100 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] gap-2 py-2 last:pb-0">
          <dt className="break-words text-slate-700">{label}</dt>
          <dd className="break-words text-right text-slate-500">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function XhsStageContext({ stage, product, sample, children, modelEnabled = true }: {
  stage: XhsStage;
  product?: XhsProductDto;
  sample?: XhsSampleDto;
  children?: ReactNode;
  modelEnabled?: boolean;
}) {
  const config = details[stage];
  const mode = config.mode === "model"
    ? modelEnabled ? "工作区模型 · 按需运行" : "示例工作区 · 手工练习"
    : config.mode === "rules" ? "本地规则计算" : "人工筛选";
  const interfaces = config.mode === "model" && modelEnabled
    ? [["AI 辅助", "使用工作区配置的模型"], ...config.interfaces] as const
    : config.interfaces;
  return (
    <aside aria-label="节点配置" className="min-w-0 space-y-3">
      <section className={card}>
        <h2 className={heading}>使用上下文</h2>
        {(product || sample) && (
          <div className="mt-2 space-y-1 rounded-lg bg-slate-50 px-2.5 py-2 text-sm text-slate-700">
            {product && <p className="break-words"><strong>当前产品 </strong>{product.name || product.category}</p>}
            {sample && <p className="break-words"><strong>当前样本 </strong>{sample.title}</p>}
          </div>
        )}
        <ContextRows rows={config.inputs} />
      </section>
      <section className={card}>
        <h2 className={heading}>调用 Skill</h2>
        <p className="mt-2 text-sm font-medium text-slate-700">{mode}</p>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-slate-600">
          {config.capabilities.map((action) => <li key={action}>{action}</li>)}
        </ul>
      </section>
      {children}
      <section className={card}>
        <h2 className={heading}>接口</h2>
        <ContextRows rows={interfaces} />
      </section>
      <section className={card}>
        <h2 className={heading}>人工确认与留存</h2>
        <p className="mt-2 text-sm text-slate-700">{config.confirmation}</p>
        <ContextRows rows={[["保存内容", config.artifact]]} />
      </section>
    </aside>
  );
}
