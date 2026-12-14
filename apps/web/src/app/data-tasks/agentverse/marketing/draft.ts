import { channelLabel, channels, languageLabel, localizedCopy, productChannels } from "./data";
import type { Draft, Kind, Language, Product, Shot, Translate } from "./types";

export const variants: Record<Kind, string[]> = {
  image: ["white", "scene", "detail", "poster"],
  video: ["showcase", "feature", "lifestyle", "animate"],
  copy: ["title", "points", "description"],
};

const defaults = { image: "scene", video: "showcase", copy: "description" };

export function variantLabel(d: Pick<Draft, "kind" | "variant">, t: Translate): string {
  const labels: Record<string, string> = {
    white: t("白底图", "White background"),
    scene: t("场景图", "Room scene"),
    detail: t("细节图", "Close-up"),
    poster: t("营销海报", "Poster"),
    showcase: t("商品展示", "Showcase"),
    feature: t("卖点讲解", "Features"),
    lifestyle: t("生活场景", "Lifestyle"),
    animate: t("图生视频", "Image to video"),
    title: t("商品标题", "Product title"),
    points: t("核心卖点", "Key benefits"),
    description: t("商品描述", "Description"),
  };
  return labels[variants[d.kind].includes(d.variant) ? d.variant : defaults[d.kind]];
}

// The workbench used a selected visual reference to shape all three shots.
export function styles(t: Translate) {
  return [
    { key: "warm", name: t("奶油暖调", "Soft cream"), direction: t("柔和暖光，低饱和米色调", "Soft warm light and muted cream tones") },
    { key: "natural", name: t("自然原木", "Natural wood"), direction: t("窗边自然光，突出木纹与织物质感", "Natural window light on wood and fabric textures") },
    { key: "minimal", name: t("现代极简", "Minimal"), direction: t("冷白漫射光，简洁构图，留出呼吸感", "Cool white diffused light, uncluttered framing and open space") },
  ];
}

function storyboard(product: Product, language: Language, variant: string, direction: string, t: Translate): Shot[] {
  const { id, name, category, scene, sellingPoint } = product;
  const room = {
    living: t("客厅", "living room"), bedroom: t("卧室", "bedroom"), entry: t("玄关", "entryway"),
    bath: t("浴室", "bathroom"), kitchen: t("厨房", "kitchen"),
  }[scene];
  const opening = category === "rug" && scene === "living"
    ? t("阳光照进客厅，广角展示地毯与沙发的整体搭配。", "Sunlight fills the living room. Frame the rug and sofa together.")
    : t(`从${room}全景切入，展示${name}在空间中的位置和比例。`, `Open wide on the ${room} to establish the scale and placement of ${name}.`);
  const closeUp = id === "rug"
    ? t("缓慢推进，掠过绒面纹理与侧边厚度，脚踩后轻轻回弹。", "Push in on the pile and edge thickness, then show it spring back underfoot.")
    : t(`镜头缓慢推进，拍清材质细节，突出${sellingPoint}。`, `Push in on the material to highlight ${sellingPoint}.`);
  const start = variant === "animate"
    ? t("以参考图为首帧，保持商品外形和颜色，镜头平滑拉开。", "Begin on the reference image. Pull back smoothly, preserving color and shape.")
    : variant === "feature" ? t(`用近景展示${name}的核心卖点，${sellingPoint}。`, `Open on the defining feature of ${name}, ${sellingPoint}.`)
    : variant === "lifestyle" ? t(`跟随日常动线进入${room}，自然带出${name}。`, `Follow a daily routine into the ${room} and reveal ${name}.`)
    : opening;
  const end = t(`拉回${room}全景，展示完整家居氛围，画面停留两秒，配上营销字幕。`, `Return to the full ${room} setting. Hold for two seconds with a closing caption.`);
  const lines = [
    [t("开场亮相", "Opening"), start, localizedCopy(id, language, "title")],
    [t("材质特写", "Material detail"), closeUp, localizedCopy(id, language, "points")],
    [t("空间全景", "Closing scene"), end, localizedCopy(id, language, "closing")],
  ];
  return lines.map(([title, prompt, caption]) => ({
    title, caption, seconds: 5, prompt: `${direction}${t("。", ". ")}${prompt}`,
  }));
}

export function makeDraft(product: Product, input: Partial<Draft>, t: Translate): Draft {
  const kind = input.kind ?? "image";
  const language = input.language ?? "ja";
  const channel = input.channel ?? productChannels[product.id] ?? channels[0];
  const platform = channelLabel(channel, t);
  const variant = input.variant && variants[kind].includes(input.variant) ? input.variant : defaults[kind];
  const options = styles(t);
  const style = options.find(option => option.key === input.style) ?? options[0];
  const label = variantLabel({ kind, variant }, t);
  const target = languageLabel(language, t);
  const name = product.name;
  const point = product.sellingPoint;
  const brief = kind === "copy"
    ? t(`为 ${platform} 撰写${target}${label}，介绍${name}。围绕“${point}”说明使用体验，语气自然，避免夸大。`,
        `Write a ${target} ${label.toLowerCase()} for ${name} on ${platform}. Describe the experience of ${point} in a natural, factual tone.`)
    : t(`为 ${platform} 制作${name}的${label}，突出${point}。保持商品原色和比例。`,
        `Create a ${label.toLowerCase()} for ${name} on ${platform}. Highlight ${point}. Preserve true color and proportions.`)
      + (variant === "white" ? t("纯白背景，商品居中，保留自然投影。", " Center the product against white with a natural shadow.")
        : t(`${style.direction}。`, ` ${style.direction}.`));
  return {
    ...input, productId: product.id, kind, channel, language, variant, style: style.key,
    prompt: input.prompt ?? brief,
    shots: kind !== "video" ? [] : input.shots?.length === 3
      ? input.shots
      : storyboard(product, language, variant, style.direction, t),
  };
}
