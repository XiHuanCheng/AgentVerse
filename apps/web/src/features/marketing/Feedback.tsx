import { ThumbsDown, ThumbsUp } from "lucide-react";
import type { Workspace } from "./types";
import css from "./media.module.css";

export function Feedback({ w, id, label, compact }: { w: Workspace; id: string; label: string; compact?: boolean }) {
  const { t } = w;
  const selected = w.feedback?.[id];
  return <div className={css.feedback} role="group" aria-label={label}>
    {!compact && <span>{label}</span>}
    <button type="button" aria-pressed={selected === "up"} onClick={() => w.rate?.(id, "up")}>
      <ThumbsUp size={14} aria-hidden />{t("满意", "Like")}
    </button>
    <button type="button" aria-pressed={selected === "down"} onClick={() => w.rate?.(id, "down")}>
      <ThumbsDown size={14} aria-hidden />{t("不满意", "Dislike")}
    </button>
  </div>;
}
