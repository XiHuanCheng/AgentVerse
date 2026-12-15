import { localizedCopy } from "./data";
import { styles } from "./styles";
import type { Draft, Language, Product, Shot, Translate } from "./types";

type Beat = "room" | "need" | "reveal" | "daily" | "still" | "detail" | "use" | "scale" | "finish";
type Script = {
  name: string; rhythm: string;
  order: Beat[]; five: number[]; six: number[];
};

// A reference supplies only its pacing and camera sequence. All content comes from the active SKU.
function script(variant: string, t: Translate): Script {
  switch (variant) {
    case "feature":
      return {
        name: t("痛点切入", "Problem first"),
        rhythm: t("提出问题 → 商品解法 → 实测验证", "Problem → solution → proof"),
        order: ["need", "reveal", "use", "detail", "scale", "finish"],
        five: [2, 2, 4, 4, 3], six: [2, 2, 4, 3, 2, 2],
      };
    case "lifestyle":
      return {
        name: t("日常叙事", "A day at home"),
        rhythm: t("跟拍入场 → 日常使用 → 空间全景", "Follow in → everyday use → wide shot"),
        order: ["daily", "use", "detail", "scale", "reveal", "finish"],
        five: [3, 4, 2, 3, 3], six: [3, 3, 2, 2, 2, 3],
      };
    case "animate":
      return {
        name: t("定格转场", "Still to motion"),
        rhythm: t("定格首帧 → 推近细节 → 拉远揭晓", "Hold → push in → pull back"),
        order: ["still", "detail", "reveal", "use", "scale", "finish"],
        five: [2, 3, 3, 4, 3], six: [2, 3, 2, 3, 2, 3],
      };
    default:
      return {
        name: t("商品亮相", "Product reveal"),
        rhythm: t("全景亮相 → 细节特写 → 使用展示", "Wide reveal → detail → demo"),
        order: ["room", "detail", "use", "scale", "daily", "finish"],
        five: [3, 3, 4, 3, 2], six: [3, 2, 3, 2, 3, 2],
      };
  }
}

export function referenceProfile(variant: string, t: Translate): { name: string; rhythm: string } {
  const { name, rhythm } = script(variant, t);
  return { name, rhythm };
}

// A product-only edit starts with the requested presentation style instead of a borrowed hook.
function productEdit(variant: string): Pick<Script, "order" | "five" | "six"> {
  const opener: Beat = variant === "animate" ? "still"
    : variant === "lifestyle" ? "daily" : variant === "feature" ? "reveal" : "room";
  return {
    order: [opener, "detail", "scale", "use", opener === "daily" ? "room" : "daily", "finish"],
    five: [3, 3, 3, 3, 3], six: [3, 3, 2, 3, 2, 2],
  };
}

function demonstration(product: Product, t: Translate) {
  switch (product.id) {
    case "rug": return t("脚尖轻压绒面，移开后跟拍绒毛回弹。", "Follow the pile as a foot presses down and lifts away.");
    case "bath": return t("近拍水滴落在条纹上，切到翻起一角的防滑底面。", "Catch drops on the ribs, then turn a corner to show the backing.");
    case "oak": return t("一只手将杯子放上桌面，沿圆弧滑向桌腿。", "A hand sets down a cup. Track the round edge to the base.");
    case "entry": return t("从鞋底带入少量细沙，拍清椰棕擦过鞋纹的过程。", "Film the coir brushing sand from the grooves of a shoe.");
    case "sofa": return t("侧拍落座动作，顺着弧形靠背缓慢平移。", "Show someone settling in, then pan along the curved back.");
    case "pillow": return t("掌心拂过丝绒，捕捉顺逆毛的光泽变化。", "Brush the velvet in both directions to catch the changing sheen.");
    case "night": return t("拉开抽屉放入一本书，跟拍抽屉合拢。", "Slide the drawer open, put a book inside and close it.");
    case "runner": return t("低机位跟拍从水槽走向灶台的脚步，交代长垫覆盖范围。", "Track footsteps from sink to stove to show the runner’s length.");
    case "chair": return t("拍摄落座时手臂自然搭上扶手的动作，展示座高。", "Show arms resting on the curved sides as the sitter settles in.");
    case "jute": return t("手指沿编织纹路划过，镜头顺势绕圆形边沿移动。", "Follow a finger tracing the braid around the circular edge.");
    case "vase": return t("把一枝绿叶插入瓶口，转动花器展示竖纹。", "Place a leafy stem in the vase and turn it to show the fluting.");
    case "throw": return t("抖开针织毯铺到床尾，停在自然垂落的流苏上。", "Unfold the throw at the foot of the bed and linger on the fringe.");
    default: return t(`近拍${product.name}的使用动作。`, `Show ${product.name} in use at close range.`);
  }
}

// Extra captions are written in the target language, independent of the interface locale.
const lines: Record<Language, Record<"need" | "use" | "scale" | "daily" | "reveal", string>> = {
  ja: { need: "ここをもっと心地よく？", use: "使い心地を見てみよう", scale: "お部屋に置いたときのサイズ感", daily: "いつもの暮らしに", reveal: "近くで見ると…" },
  vi: { need: "Muốn góc này dễ chịu hơn?", use: "Cùng dùng thử nhé", scale: "Xem kích thước trong phòng", daily: "Một ngày ở nhà", reveal: "Nhìn gần hơn" },
  th: { need: "อยากให้มุมนี้สบายขึ้นไหม", use: "มาลองใช้กัน", scale: "ดูขนาดเมื่อวางในห้อง", daily: "ในวันสบาย ๆ ที่บ้าน", reveal: "มองใกล้ขึ้นอีกนิด" },
  en: { need: "Could this corner work better?", use: "See it in use", scale: "See how it fits", daily: "A day at home", reveal: "A closer look" },
};

function applyCopy(shots: Shot[], copy: string) {
  // Keep each authored phrase intact. Spread short scripts across the cut and retain any extra lines.
  const parts = copy.split(/\r?\n+|\s+—\s+|(?<=[。！？])|(?<=[.!?])\s+/u).map(s => s.trim()).filter(Boolean);
  const groups = new Map<number, string[]>();
  parts.forEach((part, index) => {
    const at = Math.round(index * (shots.length - 1) / Math.max(1, parts.length - 1));
    const group = groups.get(at) ?? [];
    group.push(part);
    groups.set(at, group);
  });
  groups.forEach((group, index) => { shots[index].caption = group.join(" "); });
}

export function buildShots(product: Product, d: Draft, t: Translate): Shot[] {
  const { name, id, scene } = product;
  const room = {
    living: t("客厅", "living room"), bedroom: t("卧室", "bedroom"), entry: t("玄关", "entryway"),
    bath: t("浴室", "bathroom"), kitchen: t("厨房", "kitchen"),
  }[scene];
  const point = d.sellingPoint?.trim() || product.sellingPoint;
  const options = styles(t);
  const direction = (options.find(s => s.key === d.style) ?? options[0]).direction;
  const profile = d.referenceFormat ? script(d.referenceFormat, t) : productEdit(d.variant);
  const caption = lines[d.language];
  const title = localizedCopy(id, d.language, "title") || name;
  const benefit = localizedCopy(id, d.language, "points") || point;
  const closing = localizedCopy(id, d.language, "closing") || title;
  const beats: Record<Beat, [string, string, string]> = {
    room: [t("全景亮相", "Room reveal"), id === "rug"
      ? t("阳光照进客厅，广角拍摄地毯与沙发的搭配。", "Open on the rug and sofa in a sunlit living room.")
      : t(`从${room}全景推向${name}，展示陈设关系。`, `Push in from the ${room} to show how ${name} fits.`), profile.order[0] === "room" ? title : caption.daily],
    need: [t("痛点切入", "The problem"),
      t(`镜头对准${room}中需要改善的一角，用提问字幕引出需求。`, `Frame a corner of the ${room} that needs a change. Open with a question.`), caption.need],
    reveal: [t("主体揭晓", "Product reveal"),
      t(`沿轮廓后拉，完整展示${name}，突出“${point}”。`, `Pull back from the outline of ${name}. Emphasize ${point}.`),
      profile.order[0] === "still" || profile.order[0] === "daily" ? caption.reveal : title],
    daily: [t("日常跟拍", "Daily routine"),
      t(`跟随人物视线进入${room}，自然带出${name}。`, `Follow a glance into the ${room} and land on ${name}.`), profile.order[0] === "daily" ? title : caption.daily],
    still: [t("定格首帧", "Opening still"),
      t(`定格${name}的正面构图，沿边缘缓慢平移。`, `Hold a front view of ${name}, then pan gently along the edge.`), title],
    detail: [t("材质特写", "Material detail"), id === "rug"
      ? t(`贴近绒面扫过纹理与侧边厚度，突出“${point}”。`, `Skim the pile and edge thickness to highlight ${point}.`)
      : t(`微距拍摄${name}的表面和边缘，突出“${point}”。`, `Use a macro view of the surface and edge of ${name} to show ${point}.`), benefit],
    use: [t("使用实拍", "In use"), demonstration(product, t), caption.use],
    scale: [t("尺寸参照", "Scale"),
      t(`切至侧面平视，用周围物件对照${name}的实际大小。`, `Cut to a side view with nearby objects for scale beside ${name}.`), caption.scale],
    finish: [t("空间收尾", "Closing scene"),
      t(`拉回${room}全景，${name}占画面中心，留白放置收尾字幕。`, `Return to the ${room}, centering ${name} with space for the closing line.`), closing],
  };
  const seconds = d.shotCount === 5 ? profile.five : profile.six;
  // The penultimate insert is optional. Keep the final room shot in both edits.
  const order = d.shotCount === 5 ? profile.order.filter((_, i) => i !== 4) : profile.order;
  const shots = order.map((beat, i) => {
    const [title, action, caption] = beats[beat];
    const instructions: string[] = [];
    if (i === 0) {
      if (d.variant === "animate") instructions.push(t("以商品参考图为首帧，保持外形和原色。", "Start from the product image, preserving color and shape."));
      const brief = d.prompt.trim();
      if (brief) instructions.push(/[。！？.!?]$/.test(brief) ? brief : brief + t("。", "."));
    }
    if (i || !d.prompt.includes(direction)) instructions.push(direction + t("。", "."));
    instructions.push(action);
    return { title, prompt: instructions.join(t("", " ")), caption, seconds: seconds[i] };
  });
  if (d.copyText?.trim() && d.copyText.trim() !== localizedCopy(id, d.language)) applyCopy(shots, d.copyText);
  return shots;
}
