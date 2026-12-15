import { channelLabel, channels, languageLabel, localizedCopy, productChannels } from "./data";
import { buildShots } from "./storyboard";
import { styles } from "./styles";
import type { Draft, Kind, Product, Shot, Translate } from "./types";

export { styles } from "./styles";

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

// Use the actual inputs, independent of the UI locale, to detect a stale storyboard.
function inputs(d: Draft) {
  return JSON.stringify([d.productId, d.variant, d.language, d.channel, d.style, d.prompt, d.sellingPoint,
    d.copyText, d.referenceId, d.videoReferenceId, d.referenceFormat, d.shotCount ?? 6]);
}

export function generateBoard(product: Product, d: Draft, t: Translate): Draft {
  if (d.kind !== "video" || product.id !== d.productId) return d;
  return { ...d, boardKey: inputs(d), shots: buildShots(product, d, t).map(shot => ({ ...shot, reviewed: false })) };
}

export function currentBoard(d: Draft) {
  return d.kind === "video" && d.boardKey === inputs(d) && d.shots.length === (d.shotCount ?? 6)
    && [5, 6].includes(d.shots.length);
}

export function validShot(shot: Shot) {
  return !!(shot.title.trim() && shot.prompt.trim() && shot.caption.trim())
    && Number.isInteger(shot.seconds) && shot.seconds > 0;
}

export function readyForVideo(d: Draft) {
  return currentBoard(d) && Boolean(d.prompt.trim())
    && d.shots.every(shot => shot.reviewed === true && validShot(shot))
    && d.shots.reduce((sum, shot) => sum + shot.seconds, 0) === 15;
}

export function draftCopy(d: Draft) {
  return d.copyText ?? [localizedCopy(d.productId, d.language, d.variant), d.spec].filter(Boolean).join(" · ");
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
  const point = input.sellingPoint?.trim() || product.sellingPoint;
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
    shots: kind === "video" ? input.shots ?? [] : [],
    boardKey: kind === "video" ? input.boardKey : undefined,
  };
}
