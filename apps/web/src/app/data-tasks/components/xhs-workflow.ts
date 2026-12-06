import type { XhsRunDto, XhsStage, XhsThresholdsDto } from "../../../lib/config-api";

export const xhsStages = [
  { id: "samples", label: "找爆款", output: "入选样本", handoff: "筛选候选，补充原文与评论需求", rulesTitle: "筛选标准", presets: ["粉丝少于 5,000 且点赞至少 1,000 为低粉高赞", "优先看近 30 天和有明确购买意向的评论"] },
  { id: "decode", label: "拆解", output: "拆解记录", handoff: "确认六项拆解与复用规则", rulesTitle: "拆解规则", presets: ["同一规则在两篇独立样本中出现后列为复用候选"] },
  { id: "rewrite", label: "改写生成", output: "原创草稿", handoff: "只替换一个变量，记录人工改稿原因", rulesTitle: "写作规范", presets: ["产品、人群、场景每篇只更换一项", "沿用内容结构，用自己的文案与证据"] },
  { id: "publish", label: "定稿与发布", output: "发布记录", handoff: "确认检查清单，人工发布并登记链接", rulesTitle: "发布检查清单", presets: ["标题和封面的承诺要在正文兑现", "核对使用体验、功效和可验证证据"] },
  { id: "backfill", label: "回填与评级", output: "已评级数据", handoff: "录入曝光、浏览、互动和询单", rulesTitle: "评级规则", presets: ["点击率按浏览量除以曝光量计算"] },
  { id: "diagnose", label: "诊断与决策", output: "复盘结论", handoff: "从数据判断问题，保存下一轮执行决定", rulesTitle: "复盘规则", presets: ["点击率偏低先检查标题与封面", "同一规则积累足够样本后再判断沿用或停用"] },
] as const satisfies readonly { id: XhsStage; label: string; output: string; handoff: string; rulesTitle: string; presets: readonly string[] }[];

export function blankXhsRun(sampleId: string, id = sampleId): XhsRunDto {
  return {
    id,
    sampleId,
    breakdown: { topic: "", title: "", cover: "", body: "", comments: "", transfer: "" },
    draft: { axis: "audience", direction: "", title: "", coverText: "", body: "", editReason: "" },
    publication: { checks: { experience: false, claims: false, originality: false }, state: "draft", url: "", publishedOn: "", reviewNotes: "" },
    metrics: null,
    decision: "pending",
    decisionNotes: "",
  };
}

export function hasXhsBreakdown(run: XhsRunDto | undefined): boolean {
  return Boolean(run && Object.values(run.breakdown).every((value) => value.trim()));
}

export function hasXhsDraft(run: XhsRunDto): boolean {
  return Boolean(run.draft.title.trim() && run.draft.body.trim() && run.draft.coverText.trim());
}

function breakdownRules(run: XhsRunDto): string[] {
  const lines = run.breakdown.transfer.split(/\r?\n/u)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.、])?\s*/u, "").trim())
    .filter(Boolean);
  return [...new Set(lines)].slice(0, 8);
}

export function repeatedXhsRules(runs: XhsRunDto[]) {
  const rules = new Map<string, Set<string>>();
  for (const run of runs.filter(hasXhsBreakdown)) {
    for (const rule of breakdownRules(run)) {
      const sources = rules.get(rule) ?? new Set<string>();
      sources.add(run.sampleId);
      rules.set(rule, sources);
    }
  }
  return Array.from(rules, ([rule, sources]) => ({ rule, count: sources.size }))
    .sort((first, second) => second.count - first.count);
}

export function xhsRuleResults(runs: XhsRunDto[], thresholds: XhsThresholdsDto) {
  const totals = new Map<string, { uses: number; wins: number }>();
  for (const run of runs) {
    if (!run.metrics) continue;
    for (const rule of breakdownRules(run)) {
      const values = totals.get(rule) ?? { uses: 0, wins: 0 };
      values.uses += 1;
      if (run.metrics.views >= thresholds.viewsGood) values.wins += 1;
      totals.set(rule, values);
    }
  }
  return Array.from(totals, ([rule, values]) => ({ rule, ...values }))
    .sort((first, second) => second.uses - first.uses);
}
