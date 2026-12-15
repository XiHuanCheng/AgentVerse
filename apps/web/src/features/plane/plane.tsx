import { Bars, Explorer, Facts, Timeline, type Tabs, type Translate } from "../../workbench/previews/shared";
import css from "../../workbench/previews/preview.module.css";

export function planeTabs(t: Translate): Tabs {
  const models = [
    {
      name: "DeepSeek V4.1 Flash", role: t("智能导购 · 多语言应答", "Shopping · Multilingual replies"),
      latency: 410, failed: 12, trend: [83, 67, 50, 48, 62, 115, 208, 395, 472, 525, 388, 476, 601, 515, 493, 710, 631, 687, 721, 832, 917, 791, 552, 299],
      rule: t("日语、越南语和泰语咨询优先走此线路。连续两次超时后转入人工队列。", "Primary route for Japanese, Vietnamese and Thai inquiries. Hand off to an operator after two timeouts."),
    },
    {
      name: "Qwen3 Max", role: t("BizPilot · 询盘分析", "BizPilot · Inquiries"),
      latency: 680, failed: 7, trend: [9, 11, 15, 18, 36, 29, 62, 158, 189, 190, 165, 192, 181, 165, 220, 233, 197, 148, 121, 83, 46, 33, 18, 14],
      rule: t("从询盘中提取规格、数量和交付日期。缺少数量时先追问，报价交由业务员确认。", "Extract specifications, volume and delivery dates. Ask for missing quantities and leave price approval to sales."),
    },
    {
      name: "Qwen3 VL", role: t("内容营销 · 商品识别", "Marketing · Product vision"),
      latency: 935, failed: 23, trend: [12, 5, 3, 7, 3, 10, 25, 44, 61, 110, 182, 175, 158, 83, 95, 164, 110, 89, 93, 82, 56, 50, 36, 21],
      rule: t("仅接收商品图。图片解析失败时保留原素材，等待运营人员复核。", "Only product photos are accepted. Retain unrecognized files for review by the content team."),
    },
    {
      name: "BGE-M3", role: t("知识库 · 向量检索", "Knowledge · Retrieval"),
      latency: 68, failed: 0, trend: [98, 85, 60, 52, 65, 141, 230, 422, 490, 551, 402, 510, 669, 582, 516, 739, 682, 711, 774, 892, 936, 821, 589, 366],
      rule: t("检索与买家问题相关的商品和物流文档。无匹配结果时提示补充信息。", "Retrieve product and delivery documents for the question. Request more information when no matches are found."),
    },
  ];
  const datasets = [
    {
      name: t("多语言商品推荐", "Multilingual recommendations"), total: 240, passed: 228,
      model: models[0], prompt: t("通勤背包能放下 13 英寸电脑吗？", "Can this backpack hold a 13-inch laptop?"),
      check: t("回答应引用商品规格，说明电脑隔层尺寸，并区分机身厚度和屏幕对角线。", "Use product specifications and distinguish the sleeve dimensions from the screen diagonal."),
    },
    {
      name: t("售后与退换货", "Returns and exchanges"), total: 120, passed: 119,
      model: models[0], prompt: t("我已经拆开包装，能立刻退款吗？", "Can I get a refund now that the seal is open?"),
      check: t("先核对订单与适用条款。不得在审核前承诺退款。", "Check the order and applicable policy before promising a refund."),
    },
    {
      name: t("询盘字段提取", "Inquiry extraction"), total: 80, passed: 76,
      model: models[1], prompt: t("想要 500 只保温杯，11 月底到大阪。", "We need 500 insulated bottles in Osaka by the end of November."),
      check: t("提取数量、品类、交付地点与时间，标记容量和颜色待确认。", "Extract quantity, product, destination and deadline. Flag capacity and color for confirmation."),
    },
  ];
  const incidents = [
    {
      name: t("图片解析耗时过长", "Image processing delay"), model: models[2],
      events: [t("14:02　批量上传 68 张大图", "14:02　68 large images uploaded"), t("14:05　P95 耗时超过 3 秒", "14:05　P95 exceeded three seconds"), t("14:08　分批处理，等待复测", "14:08　Split into batches, awaiting retest")],
    },
    {
      name: t("库存接口超时", "Inventory timeout"), model: models[1],
      events: [t("10:25　库存查询超时", "10:25　Stock request timed out"), t("10:26　切换至备用线路", "10:26　Switched to backup"), t("10:31　连续 5 次检查通过", "10:31　Five checks passed")],
    },
    {
      name: t("导购请求突增", "Inquiry spike"), model: models[0],
      events: [t("09:15　请求队列积压 32 条", "09:15　32 requests queued"), t("09:17　启用备用容量", "09:17　Added capacity"), t("09:21　请求队列已清空", "09:21　Queue drained")],
    },
  ];
  const calls = (m: typeof models[number]) => m.trend.reduce((a, b) => a + b, 0);
  const total = models.reduce((a, m) => a + calls(m), 0);
  const errors = models.reduce((a, m) => a + m.failed, 0);
  const success = (n: number, d: number) => (n / d * 100).toFixed(2) + "%";
  const passed = t("通过率", "Pass rate");
  const latency = t("首包延迟中位数", "Median TTFB");
  const rate = t("成功率", "Success rate");
  const status = (i: number) => i === 0 ? t("处理中", "In progress") : t("已恢复", "Resolved");
  return [
    [t("模型网关", "Model gateway"), <>
      <Facts prominent entries={[
        [t("模型线路", "Routes"), models.length],
        [t("24 小时请求", "Requests · 24h"), total.toLocaleString("en-US")],
        [rate, success(total - errors, total)],
        [t("异常请求", "Failed requests"), errors],
      ]} />
      <Explorer t={t} label={t("搜索模型或用途", "Find model or use case")}
        rows={models.map(m => ({
          name: m.name, description: m.role, trailing: <span className={css.value}>{calls(m).toLocaleString("en-US")}</span>,
        }))}>
        {i => {
          const m = models[i];
          return <>
            <div className={css.heading}><h2>{m.name}</h2><span className={css.good}>{t("在线", "Online")}</span></div>
            <Facts entries={[[latency, m.latency + " ms"], [rate, success(calls(m) - m.failed, calls(m))]]} />
            <Bars values={m.trend} label={t("每小时请求量", "Requests per hour")} from="00:00" to="23:00" />
            <h3>{t("路由策略", "Routing policy")}</h3><p>{m.rule}</p>
          </>;
        }}
      </Explorer>
    </>],
    [t("评测集", "Evaluations"),
      <Explorer t={t} label={t("搜索评测集或模型", "Find evaluation or model")}
        rows={datasets.map(d => ({ name: d.name, description: d.model.name, trailing: success(d.passed, d.total) }))}>
        {i => {
          const d = datasets[i];
          return <>
            <h2>{d.name}</h2>
            <Facts entries={[[passed, success(d.passed, d.total)], [t("通过用例", "Passed"), d.passed + " / " + d.total]]} />
            <h3>{t("样例问题", "Sample prompt")}</h3><blockquote>{d.prompt}</blockquote>
            <h3>{t("评分依据", "Scoring criteria")}</h3><p>{d.check}</p>
          </>;
        }}
      </Explorer>],
    [t("服务监控", "Monitoring"),
      <Explorer t={t} label={t("搜索事件或状态", "Find event or status")}
        rows={incidents.map((item, i) => ({ name: item.name, description: item.model.name + " · " + status(i) }))}>
        {i => <>
          <div className={css.heading}><h2>{incidents[i].name}</h2>
            <span className={i === 0 ? css.warm : css.good}>{status(i)}</span></div>
          <Timeline events={incidents[i].events} />
        </>}
      </Explorer>],
  ];
}
