import { localizedCopy } from "./data";
import { currentBoard, draftCopy, makeDraft, styles, variantLabel } from "./draft";
import type { Draft, Product, Translate } from "./types";

interface Adjustment { draft: Draft; reply: string }

const callToAction = {
  ja: "お部屋に取り入れてみませんか。", vi: "Khám phá ngay cho ngôi nhà của bạn!",
  th: "เลือกชิ้นที่ใช่สำหรับบ้านคุณ", en: "Find the right fit for your home today.",
};
const intro = {
  ja: "いつものお部屋に、小さな変化を。", vi: "Một thay đổi nhỏ cho góc nhà quen thuộc.",
  th: "เปลี่ยนมุมโปรดให้สบายขึ้นอีกนิด", en: "A small change for your favorite corner.",
};

export function suggestions(d: Draft, t: Translate) {
  if (d.kind === "copy") return [
    t("精简文案", "Shorten copy"), t("突出卖点", "Lead with benefits"), t("加购买引导", "Add a call to action"),
  ];
  if (d.kind === "image") return [
    d.variant === "poster" ? t("改成场景图", "Use a room scene") : t("改成营销海报", "Make a poster"),
    d.style === "natural" ? t("换成奶油暖调", "Use soft cream") : t("换成自然原木风", "Use natural wood"),
    t("突出材质细节", "Highlight texture"),
  ];
  return [
    (d.shotCount ?? 6) === 6 ? t("改为5个镜头", "Use 5 shots") : t("改为6个镜头", "Use 6 shots"),
    currentBoard(d) ? t("第1镜改成特写", "Shot 1: close-up") : t("开场突出卖点", "Open with benefits"),
    t("放慢节奏", "Slow the pacing"),
  ];
}

function unquote(text: string) {
  return text.trim().replace(/^[“「『"'](.*)[”」』"'](?:[。！!])?$/, "$1").trim();
}

function editShot(d: Draft, p: Product, n: number, text: string, t: Translate): Adjustment {
  const unchanged = (reply: string) => ({ draft: d, reply });
  if (!currentBoard(d)) return unchanged(d.shots.length
    ? t("请先重新生成分镜，再调整单个镜头。", "Regenerate the storyboard before editing a shot.")
    : t("请先生成分镜，再指定要调整的镜头。", "Generate a storyboard before editing a shot."));
  const shot = d.shots[n - 1];
  if (!shot) return unchanged(t(`当前只有 ${d.shots.length} 个镜头，请检查编号。`, `Choose a shot from 1 to ${d.shots.length}.`));
  const instruction = text.replace(/^(?:请|帮我|把|将|的|为|修改|调整|更改|[\s，,：:]|set\b|change\b|update\b|the\b)+/i, "");
  const field = /^(字幕|caption|subtitle)/i.test(instruction) ? "caption"
    : /^(镜头名称|标题|名称|title|name)/i.test(instruction) ? "title" : "prompt";
  const label = { title: t("名称", "title"), caption: t("字幕", "caption"), prompt: t("画面提示词", "prompt") }[field];
  const value = unquote(instruction
    .replace(/^(?:画面提示词|画面|提示词|镜头名称|名称|标题|字幕|title\b|name\b|caption\b|subtitle\b|prompt\b)\s*/i, "")
    .replace(/^(?:修改为|调整为|更改为|改为|改成|设为|换成|替换为|修改|调整|改|为|to\b)?\s*[:：]?\s*/i, ""));
  if (!value || (field === "prompt" && /\d+\s*(?:秒|s\b|seconds?)/i.test(value))) {
    return unchanged(t("可修改镜头名称、字幕或画面提示词。时长由分镜模板决定。", "Edit a title, caption or prompt. Shot timing follows the storyboard template."));
  }
  const next = field === "prompt" && /^(特写|近景|close[- ]?up)$/i.test(value)
    ? t(`镜头缓慢推近${p.name}，特写展示${d.sellingPoint || p.sellingPoint}。`,
      `Push in slowly on ${p.name}. Use a close-up to show ${d.sellingPoint || p.sellingPoint}.`)
    : value;
  if (field === "title" && next.length > 50) return unchanged(t("镜头名称最多 50 个字符。", "Keep shot titles within 50 characters."));
  if (next === shot[field]) return unchanged(t("该镜头已使用这段内容。", "That shot already contains this text."));
  const shots = d.shots.map((item, index) => index === n - 1 ? { ...item, [field]: next, reviewed: false } : item);
  return { draft: { ...d, shots }, reply: t(`已更新第 ${n} 镜的${label}，请重新审核该镜头。`, `Updated shot ${n}’s ${label}. Review that shot again.`) };
}

// All adjustments are local. Only explicit shot edits may reuse the current storyboard.
export function adjustCreative(d: Draft, p: Product, request: string, t: Translate): Adjustment {
  const unchanged = (reply: string) => ({ draft: d, reply });
  const apply = (patch: Partial<Draft>, reply: string) => {
    const notice = d.kind !== "video" ? "" : d.shots.length
      ? t("请重新生成分镜并逐镜审核。", " Regenerate and review the shots.")
      : t("请生成分镜并逐镜审核。", " Generate and review the shots.");
    return { draft: { ...d, ...patch }, reply: reply + notice };
  };
  const shot = request.match(/第\s*([0-9]+|[一二三四五六七八九十])\s*个?\s*(?:分镜|镜头|镜)|(?:分镜|镜头|\bshot)\s*#?\s*(\d+)/i);
  const instruction = shot ? request.replace(shot[0], "").trim() : request;
  // Strip the shot number before checking intent so “通过第2镜” and “第2镜通过” agree.
  const command = instruction.replace(/[\s，,：:。！!]/g, "");
  const review = /^(?:请|帮我|把|将|给|的|标记为|设为|改为|调整为|修改为|全部|自动|撤销|取消|跳过|免|已|未)*(?:通过|审核通过|通过审核|审核)(?:一下|吧|了)?$/;
  if (d.kind === "video" && (review.test(command) || /approve|skip review|undo approval|revoke approval/i.test(instruction))) {
    return unchanged(t("请在分镜面板逐镜审核，对话不能代为通过或撤销。", "Use the storyboard to approve shots or undo an approval."));
  }
  if (d.kind === "video" && shot) {
    const number = shot[1] || shot[2];
    const index = Number(number) || "一二三四五六七八九十".indexOf(number) + 1;
    return editShot(d, p, index, instruction, t);
  }

  const exact = request.match(/^(?:请|把|将|修改|调整|替换|重写|\s|set |change |the )*(?:营销|本地化|商品)?(?:文案|copy|text)\s*(?:改成|改为|换成|设为|替换为|修改为|调整为|为|to\b|[:：])\s*(.*)$/i);
  const current = draftCopy(d);
  const points = d.amazonEdits?.format === "points" ? current : d.amazonEdits?.copies.points;
  const benefit = points?.split("\n")[0] || localizedCopy(p.id, d.language, "points");
  let copy: string | undefined;
  if (exact) copy = unquote(exact[1]);
  else if (d.kind === "copy" || /文案|\bcopy\b/i.test(request)) {
    const replace = request.match(/(?:把|将|替换|replace\s+)[“"「']?(.+?)[”"」']?\s*(?:替换为|改成|换成|改为|\bwith\b)\s*(.+)/i);
    if (replace) {
      if (!current.includes(replace[1])) return unchanged(t("文案中找不到要替换的词。", "The original words are missing from the copy."));
      copy = current.replaceAll(replace[1], () => unquote(replace[2]));
    } else if (/精简|缩短|简短|简洁|更短|短一?[点些]|shorten|shorter|concise/i.test(request)) {
      copy = current.split(/(?<=[。！？.!?])\s*|[\n，,]| — /)[0].trim();
    } else if (/购买|下单|行动号召|引导|call to action|\bcta\b/i.test(request)) {
      const cta = callToAction[d.language];
      copy = current.includes(cta) ? current : current + "\n" + cta;
    } else if (/突出卖点|强调卖点|卖点前置|lead with benefits/i.test(request)) {
      const remainder = current === localizedCopy(p.id, d.language) || current === benefit
        ? d.amazonEdits?.copies.title || localizedCopy(p.id, d.language, "title")
        : current.replace(benefit, "").trim();
      copy = benefit + "\n" + remainder;
    } else if (/温暖|生活化|亲切|口语|warm|friendl|casual/i.test(request)) {
      const lead = intro[d.language];
      copy = current.startsWith(lead) ? current : lead + "\n" + current;
    }
  }
  if (copy !== undefined) {
    if (!d.amazonEdits && (!copy.trim() || copy.length > 500)) return unchanged(t("文案需为 1 到 500 个字符，请调整内容。", "Use 1 to 500 characters for the copy."));
    if (!copy.trim()) return unchanged(t("请填写文案。", "Enter some copy."));
    if (copy === current) return unchanged(t("当前文案无需该调整，可输入“文案改为…”指定新内容。", "No change needed. Try “Copy: …” to replace the text."));
    return apply({ copyText: copy }, t("已更新文案，可在文案框继续修改。", "Updated the copy. You can continue editing it below."));
  }

  const count = d.kind === "video" && request.match(/(\d+|[一二三四五六七八九十]+)\s*个?\s*(?:分镜|镜头|镜|shots?)/i);
  if (count) {
    if (!/^[5五6六]$/.test(count[1])) return unchanged(t("请选择 5 或 6 个镜头。", "Choose five or six shots."));
    const shotCount = /[5五]/.test(count[1]) ? 5 : 6;
    if ((d.shotCount ?? 6) === shotCount) return unchanged(t("镜头数量已符合要求。", "The shot count already matches."));
    return apply({ shotCount }, t(`已设为 ${shotCount} 个镜头。`, `Set the storyboard to ${shotCount} shots.`));
  }
  const patch: Partial<Draft> = {};
  const edits: string[] = [];
  if (d.kind !== "copy" && !/不要|避免|without|avoid/i.test(request)) {
    const key = /原木|natural wood/i.test(request) ? "natural" : /极简|minimal/i.test(request) ? "minimal" : /奶油|暖调|暖光|温暖|warm|soft cream/i.test(request) ? "warm" : "";
    const style = styles(t).find(item => item.key === key);
    if (style) { patch.style = style.key; edits.push(style.name); }
    if (d.kind === "image") {
      const format = /白底|white background/i.test(request) ? "white" : /海报|poster/i.test(request) ? "poster"
        : /细节图|特写图|材质细节|highlight texture|detail image|close[- ]?up/i.test(request) ? "detail" : /场景图|room scene/i.test(request) ? "scene" : "";
      if (format) { patch.variant = format; edits.push(variantLabel({ kind: d.kind, variant: format }, t)); }
    }
  }
  if (d.kind === "video" && /开场突出卖点|open with benefits/i.test(request)) {
    patch.variant = "feature";
    edits.push(variantLabel({ kind: d.kind, variant: "feature" }, t));
  }
  const suggested = makeDraft(p, { ...d, prompt: undefined }, t).prompt;
  const update = edits.length && suggested === d.prompt
    ? makeDraft(p, { ...d, ...patch, prompt: undefined }, t).prompt
    : [d.prompt.trim(), request].filter(Boolean).join("\n");
  if (!d.amazonEdits && update.length > 1500) return unchanged(t("提示词将超过 1500 字，请先精简。", "Shorten your prompt to stay within 1500 characters."));
  if (update === d.prompt) return unchanged(t("已使用该设置。", "This setting is already applied."));
  patch.prompt = update;
  if (edits.length) return apply(patch, t(`已应用${edits.join("、")}并更新提示词。预览使用示例素材。`,
    `Applied ${edits.join(", ")} and updated the prompt. The preview uses samples.`));
  return apply(patch, d.kind === "copy"
    ? t("已将要求补充到提示词。直接替换文案可输入“文案改为…”。", "Added your direction to the prompt. Use “Copy: …” for an exact rewrite.")
    : t("已将要求补充到创作提示词。预览使用示例素材。", "Added your direction to the creative prompt. The preview uses sample media."));
}
