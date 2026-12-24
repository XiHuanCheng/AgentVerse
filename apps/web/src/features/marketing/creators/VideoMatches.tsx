import { useState } from "react";
import { Play, X } from "lucide-react";
import type { Translate } from "../types";
import type { Creator } from "./campaign";
import type { Item } from "./library";
import { count } from "./shared";
import { matches } from "./videos";
import css from "./details.module.css";

type Media = { row: Creator; item: Item; index: number };

export function VideoCover({ row, item, index }: Media) {
  const { cover } = matches(row, item)[index];
  return <span aria-hidden className={css.cover} style={{
    backgroundImage: item === "wagon" ? "url(/marketing/creators/wagon-clips.webp)" : "url(/marketing/creators/throw-clips.webp)",
    backgroundPosition: (cover * 25) + "% " + (index === 0 ? "50%" : "100%"),
  }} />;
}

export function VideoPlayer({ row, item, index, t, autoPlay }: Media & { t: Translate; autoPlay?: boolean }) {
  const clip = matches(row, item)[index];
  return <div className={css.player}>
    <video key={clip.src} controls playsInline muted autoPlay={autoPlay} preload="metadata" aria-label={clip.title} src={clip.src} />
    <div><strong lang="en">{clip.title}</strong><small>{t("模拟短片 · 9 秒", "Sample reel · 9s")}</small>
      <p>{t(clip.why, clip.whyEn)}</p>
    </div>
  </div>;
}

export function VideoMatches({ row, item, t, pack }: Omit<Media, "index"> & { t: Translate; pack?: boolean }) {
  const [playing, play] = useState<number>();
  const videos = matches(row, item);
  return <section className={css.matches}>
    <h3>{pack ? t("随附的短视频参考", "Reference videos") : t("匹配视频", "Matched videos")} · 5</h3>
    <small>{t("从 8 条品牌短片中按场景匹配，播放量来自达人的模拟历史作品。", "Matched from eight brand reels. View counts refer to simulated past posts.")}</small>
    {videos.map((clip, i) => <div key={clip.src}>
      <button type="button" className={css.clip} aria-expanded={playing === i}
        aria-label={(playing === i ? t("收起 ", "Close ") : t("播放 ", "Play ")) + clip.title}
        onClick={() => play(playing === i ? undefined : i)}>
        <span className={css.poster}><VideoCover row={row} item={item} index={i} />
          {playing === i ? <X size={16} /> : <Play size={14} fill="currentColor" />}</span>
        <span><b>{t(clip.zh, clip.en)}</b> · {clip.title}
          <small>{clip.previous} · {count(clip.views)} {t("播放", "views")}</small>
        </span>
        <strong>{clip.score}%</strong>
      </button>
      {playing === i && <VideoPlayer row={row} item={item} index={i} t={t} autoPlay />}
    </div>)}
  </section>;
}
