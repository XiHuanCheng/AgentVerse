"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowUpLeft, ChartColumn, ChevronRight, FilePenLine, Languages, Mail, Megaphone, Search, Truck, X } from "lucide-react";
import { useLocale } from "../../i18n/locale-context";
import styles from "./PromptTemplates.module.css";

const categories = {
  product: [FilePenLine, "商品", "Products"],
  sales: [Mail, "客户沟通", "Customers"],
  language: [Languages, "翻译", "Translation"],
  marketing: [Megaphone, "营销", "Marketing"],
  orders: [Truck, "履约", "Fulfillment"],
  analysis: [ChartColumn, "经营分析", "Analysis"],
} as const;

type Category = keyof typeof categories;
type Template = [category: Category, title: string, titleEn: string, shortcut: string, shortcutEn: string, prompt: string, promptEn: string];
type PickProps = { onPick(text: string): void };

const templates: Template[] = [
  ["product", "优化商品文案", "Polish product copy", "商品文案", "Product copy",
    "帮我优化这段商品文案，突出使用场景和卖点：",
    "Polish this product copy, highlighting its benefits and use cases: "],
  ["sales", "起草询盘回复", "Reply to an inquiry", "询盘回复", "Inquiries",
    "请根据以下客户询盘起草一封专业、简洁的回复：",
    "Draft a concise and professional reply to this inquiry: "],
  ["language", "翻译日语邮件", "Translate to Japanese", "日语翻译", "Japanese",
    "请把以下邮件翻译成自然、得体的商务日语：",
    "Translate this email into natural business Japanese: "],
  ["marketing", "策划开箱短视频", "Plan an unboxing video", "开箱视频", "Unboxing",
    "根据我提供的产品资料，设计一条 30 秒 TikTok 开箱视频。按时间列出镜头、动作和字幕，让前 3 秒直接展示买家的使用痛点。\n\n产品资料：",
    "Plan a 30-second TikTok unboxing. Show the buyer’s problem in the first three seconds, then list timed shots, actions and captions.\n\nProduct details: "],
  ["orders", "跟进物流延误", "Handle a shipping delay", "物流跟进", "Shipping",
    "根据订单承诺时间和最近的物流记录，写一封英文延误说明。明确当前进度、下一次跟进时间和需要承运商核实的事项，不承诺尚未确认的到货日期。\n\n订单与物流记录：",
    "Write a delay notice in English based on the delivery promise and tracking updates. Include current status, the next check-in and questions for the carrier. Avoid unverified delivery dates.\n\nOrder and tracking: "],
  ["analysis", "排查转化下滑", "Investigate conversion", "转化分析", "Conversion",
    "比较两周的访客、加购、结账和支付人数，逐步算出转化率，找出流失增加最多的环节。列出两项优先验证的假设，标明缺失数据。\n\n两周数据：",
    "Compare visitors, carts, checkouts and paying customers over two weeks. Calculate step conversion, identify the biggest increase in drop-off and suggest two checks. Flag missing data.\n\nTwo weeks of data: "],
  ["product", "提炼五点描述", "Write five bullet points", "五点描述", "Five bullets",
    "将下方商品资料整理为亚马逊英文五点描述。每一点从买家关心的问题切入，用已提供的规格支撑卖点，不虚构认证或性能。\n\n商品资料：",
    "Write five Amazon bullets in English. Start each with a buyer concern and support the benefit with a supplied specification. Do not invent certifications or performance claims.\n\nProduct details: "],
  ["sales", "跟进样品反馈", "Follow up on samples", "样品反馈", "Samples",
    "根据客户背景和样品签收时间，写一封简短的英文跟进邮件。询问试用体验、需要调整的规格和采购节奏，给出方便对方回复的问题。\n\n背景与签收记录：",
    "Draft a short English follow-up after sample delivery. Ask about the trial, specification changes and buying timeline in a way that is easy to answer.\n\nBuyer and delivery notes: "],
  ["language", "本地化越南语标题", "Localize for Vietnam", "越南语标题", "Vietnamese",
    "为越南 Shopee 买家改写以下商品标题，给出两个自然的越南语版本和中文回译。保留型号、规格和数量，解释关键词顺序。\n\n原标题：",
    "Adapt this Shopee listing for Vietnam. Provide two Vietnamese titles with English back-translations. Preserve the model, specifications and quantity, and explain keyword order.\n\nOriginal title: "],
  ["marketing", "撰写直播脚本", "Script a livestream", "直播脚本", "Livestream",
    "把商品介绍改写成 3 分钟直播讲解稿，安排开场、现场演示、常见顾虑和互动提问，标注每段时长。只使用已确认的优惠。\n\n商品和活动信息：",
    "Write a three-minute livestream script with timed segments for the hook, product demonstration, buyer objections and audience questions. Use only confirmed promotions.\n\nProduct and offer: "],
  ["orders", "对比国际运费", "Compare shipping quotes", "国际运费", "Freight",
    "根据包裹尺寸、重量和各承运商报价，逐家核对计费重量、附加费和预计时效。用同一币种比较总成本，缺少汇率或计费规则时先列出待确认项。\n\n包裹及报价：",
    "Compare carrier quotes using dimensions, chargeable weight, surcharges and transit time. Use one currency and flag any missing exchange rates or billing rules.\n\nParcel and quotes: "],
  ["analysis", "分析退款原因", "Analyze refunds", "退款分析", "Refunds",
    "按渠道和 SKU 汇总退款笔数与金额。根据买家原话归类退款原因，未说明的单独列出。指出最值得优先排查的商品及依据。\n\n退款明细：",
    "Group refund counts and amounts by channel and SKU. Classify reasons from buyer comments, keeping unknowns separate. Identify the first product to investigate and explain why.\n\nRefund records: "],
  ["product", "整理尺码指南", "Build a size guide", "尺码指南", "Size guide",
    "将尺码表整理成英寸和厘米双单位对照表，区分成衣尺寸与人体尺寸。根据已知版型写出测量指引，标记缺失信息。\n\n原始尺码和版型：",
    "Turn the size chart into a guide in inches and centimeters. Separate garment and body measurements, add measuring instructions and flag missing fit details.\n\nSize chart and fit notes: "],
  ["sales", "拆解批发询价", "Review a wholesale RFQ", "批发询价", "Wholesale",
    "从询价中提取产品型号、数量、包装、交货地和交期。把已确认信息和待追问项分开，写出一段简短英文追问，避免提前承诺价格。\n\n客户询价：",
    "Extract model, quantity, packaging, delivery destination and deadline from this RFQ. Separate confirmed facts from open questions. Draft a short English clarification without promising prices.\n\nRFQ: "],
  ["language", "翻译泰语售后", "Translate Thai support", "泰语售后", "Thai support",
    "将下方买家消息翻成中文，说明对方的主要诉求和语气。用自然礼貌的泰语拟一段回复，附中文回译，保留订单号和商品型号。\n\n买家消息：",
    "Translate this buyer message into English and summarize intent and tone. Draft a polite Thai reply with an English back-translation. Preserve order and model numbers.\n\nBuyer message: "],
  ["marketing", "设计广告对照实验", "Design an ad test", "广告测试", "Ad testing",
    "围绕同一产品和受众写两版广告开头，只改变一个卖点。列出保持不变的条件、主指标和判断结果所需的数据。\n\n产品与受众：",
    "Write two ad openings for the same product and audience, varying one benefit. List what to hold constant, the primary metric and the data needed to judge results.\n\nProduct and audience: "],
  ["orders", "核对装箱明细", "Check a packing list", "装箱核对", "Packing",
    "将装箱单与采购单按 SKU 对齐，逐项核对数量、箱数和规格。标出漏装、多装及无法匹配的行，再写一段给仓库的核对说明。\n\n采购单与装箱单：",
    "Match a packing list to a purchase order by SKU. Check quantities, cartons and specifications, flag shortages, excesses and unmatched lines, then draft a warehouse note.\n\nPurchase order and packing list: "],
  ["analysis", "规划海外仓补货", "Plan replenishment", "海外仓补货", "Restock",
    "根据各 SKU 的可售库存、在途数量、日均销量、补货周期与安全库存估算可售天数和建议补货量。列出计算依据，并将缺少关键数据的 SKU 单列。\n\n库存与销量：",
    "Estimate days of cover and replenishment by SKU using available stock, inbound units, average daily sales, lead time and safety stock. Show the math and flag incomplete rows.\n\nStock and sales: "],
];

const groupSize = 6;

export function PromptTemplates({ onPick }: PickProps) {
  const en = useLocale().locale === "en";
  const [offset, setOffset] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const more = en ? "More ideas" : "换一组";
  return (
    <div className={styles.shortcuts}>
      <div className={styles.suggestions} aria-live="polite" aria-atomic="true" ref={strip}>
        {templates.slice(offset, offset + groupSize).map(([, zh, title, short, shortEn, prompt, english]) =>
          <button key={title} type="button" title={en ? title : zh} onClick={() => onPick(en ? english : prompt)}>
            {en ? shortEn : short}
          </button>
        )}
      </div>
      <button className={styles.more} type="button" aria-label={more} title={more} onClick={() => {
        if (strip.current) strip.current.scrollLeft = 0;
        setOffset(i => (i + groupSize) % templates.length);
      }}>
        <ChevronRight size={16} aria-hidden/>
      </button>
    </div>
  );
}

export function TemplatePicker({ onPick, onClose }: PickProps & { onClose(): void }) {
  const en = useLocale().locale === "en";
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Category | "all">("all");
  const keywords = query.trim().toLowerCase().split(/\s+/);
  const matches = templates.filter(([key, ...texts]) => {
    if (selected !== "all" && selected !== key) return false;
    const content = [...texts, ...categories[key].slice(1)].join(" ").toLowerCase();
    return keywords.every(word => content.includes(word));
  });

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    search.current?.focus();
    return () => node.close();
  }, []);
  useEffect(() => { if (results.current) results.current.scrollTop = 0; }, [query, selected]);

  const dismiss = () => {
    dialog.current?.close();
    onClose();
  };
  const pick = (item: Template) => {
    dismiss();
    onPick(item[en ? 6 : 5]);
  };
  const keyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = Array.from(results.current?.querySelectorAll<HTMLButtonElement>("button[data-template]") ?? []);
    if (!buttons.length) return;
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = current + (event.key === "ArrowDown" ? 1 : -1);
    if (current === 0 && next < 0) search.current?.focus();
    else buttons[next < 0 ? buttons.length - 1 : next % buttons.length].focus();
  };
  const searchLabel = en ? "Search templates" : "搜索模板";
  return createPortal(
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={id} aria-modal="true"
      onKeyDown={keyDown} onCancel={e => { e.preventDefault(); dismiss(); }}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className={styles.sheet}>
        <header>
          <h2 id={id}>{en ? "Prompt templates" : "全部模板"}</h2>
          <button type="button" onClick={dismiss} aria-label={en ? "Close" : "关闭"}><X aria-hidden /></button>
        </header>
        <label className={styles.search}>
          <Search aria-hidden />
          <input ref={search} type="search" aria-label={searchLabel} placeholder={searchLabel}
            value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229 && matches.length) {
                event.preventDefault();
                pick(matches[0]);
              }
            }} />
        </label>
        <div className={styles.filters} role="group" aria-label={en ? "Categories" : "分类"}>
          <button type="button" aria-pressed={selected === "all"} onClick={() => setSelected("all")}>{en ? "All" : "全部"}</button>
          {(Object.keys(categories) as Category[]).map(key =>
            <button type="button" key={key} aria-pressed={selected === key}
              onClick={() => setSelected(key)}>{categories[key][en ? 2 : 1]}</button>)}
        </div>
        <div ref={results} className={styles.results}>
          {matches.map(item => {
            const [key, zh, title, , , prompt, english] = item;
            const Icon = categories[key][0];
            return (
              <button type="button" data-template key={title} onClick={() => pick(item)}>
                <Icon aria-hidden />
                <span><strong>{en ? title : zh}</strong><small>{en ? english : prompt}</small></span>
                <ArrowUpLeft aria-hidden />
              </button>
            );
          })}
          {!matches.length && <div className={styles.empty}>
            {en ? "No matching templates" : "没有匹配的模板"}
            <button type="button" onClick={() => {
              setSelected("all"); setQuery(""); search.current?.focus();
            }}>{en ? "Clear filters" : "清空筛选"}</button>
          </div>}
        </div>
        <footer>
          <span role="status">{en ? matches.length + " templates" : matches.length + " 个模板"}</span>
          <span>{en ? "Select to insert and edit" : "选择后填入输入框，可继续编辑"}</span>
        </footer>
      </div>
    </dialog>,
    document.body,
  );
}
