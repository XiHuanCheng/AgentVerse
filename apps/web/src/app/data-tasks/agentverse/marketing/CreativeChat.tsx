"use client";

import { useState } from "react";
import { ChevronDown, MessageSquareText, Send, ThumbsDown, ThumbsUp, Undo2 } from "lucide-react";
import { adjustCreative, suggestions } from "./adjustCreative";
import type { Draft, Product, Vote, Workspace } from "./types";
import css from "./creativeChat.module.css";

export function CreativeChat({ w }: { w: Workspace }) {
  const product = w.products.find(item => item.id === w.draft.productId);
  return product ? <Conversation key={product.id} w={w} product={product} /> : null;
}

function Conversation({ w, product }: { w: Workspace; product: Product }) {
  const { t, draft } = w;
  const [request, setRequest] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [lastEdit, setLastEdit] = useState<{ before: Draft; after: Draft }>();
  const history = (draft.messages ?? []).slice(-10);
  const latest = history.length - 1;
  // Feedback must not disable undo. A subsequent manual edit must never be overwritten.
  const canUndo = lastEdit && lastEdit.after.messages?.at(-1)?.request === history[latest]?.request &&
    Object.keys({ ...lastEdit.after, ...draft }).every(key => key === "messages" ||
      lastEdit.after[key as keyof Draft] === draft[key as keyof Draft]);

  function send(value: string) {
    const text = value.trim();
    if (!text) return;
    const result = adjustCreative(draft, product, text, t);
    const messages = [...history.slice(-9), { request: text, reply: result.reply }];
    const after = { ...result.draft, messages };
    setLastEdit(result.draft === draft ? undefined : { before: draft, after });
    w.setDraft(after);
    setRequest("");
    setExpanded(false);
  }

  function vote(index: number, value: Vote) {
    const messages = history.map((message, i) => i === index
      ? { ...message, vote: message.vote === value ? undefined : value } : message);
    w.setDraft({ ...draft, messages });
  }

  function undo() {
    if (!canUndo) return;
    const messages = history.map((message, index) => index === latest
      ? { ...message, reply: t("已撤销本次调整。", "Undid this adjustment.") } : message);
    w.setDraft({ ...lastEdit.before, messages });
    setLastEdit(undefined);
  }

  const placeholder = draft.kind === "copy"
    ? t("例如，语气更亲切，或输入「文案改为…」", "Try a friendlier tone or type “Copy: …”")
    : draft.kind === "image" ? t("例如，改成极简风海报", "Try “Make a minimalist poster”")
    : t("例如，第2镜字幕改为…", "Try “Shot 2 caption: …”");

  return <section className={css.chat} aria-label={t("对话调整", "Creative chat")}>
    <div className={css.top}>
      <MessageSquareText size={15} aria-hidden />
      <strong>{t("对话调整", "Creative chat")}</strong>
      <small>{t("本地模拟 · 直接改稿", "Local demo · Edits draft")}</small>
      {history.length > 1 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? t("收起", "Hide") : t(`历史 ${history.length}`, `History ${history.length}`)}
        <ChevronDown size={13} aria-hidden />
      </button>}
    </div>
    <div className={css.entry}>
      <input type="text" value={request} maxLength={500} autoComplete="off"
        aria-label={t("输入修改要求", "Describe your edit")} placeholder={placeholder}
        onChange={event => setRequest(event.target.value)}
        onKeyDown={event => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.nativeEvent.isComposing && event.keyCode !== 229) send(request);
        }} />
      <button type="button" disabled={!request.trim()} className={css.send} onClick={() => send(request)}>
        <Send size={13} aria-hidden />{t("发送", "Send")}
      </button>
    </div>
    <div className={css.chips}>
      {suggestions(draft, t).map(example => <button type="button" key={example} onClick={() => send(example)}>{example}</button>)}
    </div>
    {history.length > 0 && <div className={css.log} aria-live="polite">
      {history.slice(expanded ? 0 : latest).reverse().map((message, offset) => {
        const index = latest - offset;
        return <div key={index} className={css.turn}>
          <p className={css.request}>{message.request}</p>
          <p>{message.reply}</p>
          <div className={css.actions}>
            <button type="button" title={t("点赞", "Helpful")} aria-label={t("点赞", "Helpful")}
              aria-pressed={message.vote === "up"} onClick={() => vote(index, "up")}>
              <ThumbsUp size={13} aria-hidden />
            </button>
            <button type="button" title={t("点踩", "Not helpful")} aria-label={t("点踩", "Not helpful")}
              aria-pressed={message.vote === "down"} onClick={() => vote(index, "down")}>
              <ThumbsDown size={13} aria-hidden />
            </button>
            {index === latest && canUndo && <button type="button" onClick={undo}>
              <Undo2 size={13} aria-hidden />{t("撤销调整", "Undo edit")}
            </button>}
          </div>
        </div>;
      })}
    </div>}
  </section>;
}
