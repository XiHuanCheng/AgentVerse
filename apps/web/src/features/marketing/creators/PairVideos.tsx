import { useState } from "react";
import { Play, X } from "lucide-react";
import type { Translate } from "../types";
import { skuKeys, skuName, type Pair, type Sku } from "./bundles";
import type { Creator } from "./campaign";
import { matches } from "./videos";
import css from "./details.module.css";

type Props = { pair: Pair; row: Creator; t: Translate };
type Clip = { title: string; description: string; src: string; cover: string };

function image(sku: Sku) {
  return sku === "wagon" ? "/marketing/creators/soccer.webp" : "/marketing/" + sku + ".webp";
}

function duo({ row, pair, t }: Props): Clip {
  const sorted = [...pair].sort((a, b) => skuKeys.indexOf(a) - skuKeys.indexOf(b));
  return {
    title: pair.map(sku => skuName(sku, t)).join(" + "),
    description: row.name + " · " + t(row.angle, row.angleEn),
    src: "/marketing/creators/duo-" + sorted.join("-") + ".mp4",
    cover: image(pair[0]),
  };
}

function references(sku: Sku, row: Creator, t: Translate): Clip[] {
  if (sku === "wagon" || sku === "throw") {
    return matches(row, sku).slice(0, 2).map(clip => ({
      title: clip.title, description: t(clip.why, clip.whyEn), src: clip.src, cover: image(sku),
    }));
  }
  const product = skuName(sku, t);
  return [
    { title: product + t(" · 场景展示", " · In context"), description: row.video + t(" · 参考构图与出场方式", " · Framing and reveal"),
      src: "/marketing/" + sku + ".mp4", cover: image(sku) },
    { title: product + t(" · 细节特写", " · Close-up"), description: t("展示商品质感和细节", "Focus on the texture and finish"),
      src: "/marketing/creators/" + sku + "-detail.mp4", cover: "/marketing/" + sku + "-detail.webp" },
  ];
}

export function PairCover({ pair }: Omit<Props, "t">) {
  return <span className={css.cover} aria-hidden style={{ backgroundImage: "url(" + image(pair[0]) + ")", backgroundSize: "cover", backgroundPosition: "center" }} />;
}

function Player({ clip, autoPlay }: { clip: Clip; autoPlay?: boolean }) {
  return <div className={css.player}>
    <video controls muted playsInline autoPlay={autoPlay} src={clip.src} preload="metadata" aria-label={clip.title} />
    <div><strong>{clip.title}</strong><p>{clip.description}</p></div>
  </div>;
}

export function PairPlayer(props: Props) {
  return <Player clip={duo(props)} />;
}

export function PairVideos(props: Props) {
  const [playing, play] = useState<number>();
  const { row, pair, t } = props;
  const clips = [duo(props), ...pair.flatMap(sku => references(sku, row, t))];
  return <section className={css.matches}>
    <h3>{t("匹配视频", "Matched videos")} · 5</h3>
    <small>{t("1 条双品模拟样片，另附每款商品各 2 条参考。", "One two-product sample and two references per product.")}</small>
    {clips.map((clip, i) => <div key={clip.src}>
      <button type="button" className={css.clip} aria-expanded={playing === i}
        aria-label={(playing === i ? t("收起 ", "Close ") : t("播放 ", "Play ")) + clip.title}
        onClick={() => play(playing === i ? undefined : i)}>
        <span className={css.poster}><span className={css.cover} style={{
          backgroundImage: "url(" + clip.cover + ")", backgroundPosition: "center", backgroundSize: "cover",
        }} />
          {playing === i ? <X size={16} /> : <Play size={14} fill="currentColor" />}</span>
        <span><b>{clip.title}</b><small>{i === 0 ? t("双品样片 · 15 秒", "Combined sample · 15s") : clip.description}</small></span>
      </button>
      {playing === i && <Player clip={clip} autoPlay />}
    </div>)}
  </section>;
}
