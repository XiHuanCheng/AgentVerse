"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocale, useT } from "../../../../i18n/locale-context";
import { configApi } from "../../../../lib/config-api";
import { identityInitials, useDataTaskIdentity } from "../../data-task-identity";

type MessageVote = "like" | "dislike";

const FeedbackContext = createContext<{
  votes: ReadonlyMap<string, MessageVote>;
  ready: boolean;
  save: (id: string, vote: MessageVote | null) => Promise<void>;
} | null>(null);

export function ChatMessageFeedbackProvider({ threadId, enabled, children }: {
  threadId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const [votes, setVotes] = useState(new Map<string, MessageVote>());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void configApi.getSessionMessageFeedback(threadId, controller.signal).then(({ feedback }) => {
      if (!controller.signal.aborted) {
        setVotes(new Map(feedback.map(({ messageId, vote }) => [messageId, vote])));
      }
    }).catch(() => {
      // New sessions may not have stored replies yet. A later write can still succeed.
    }).finally(() => {
      if (!controller.signal.aborted) setReady(true);
    });
    return () => controller.abort();
  }, [enabled, threadId]);

  const save = useCallback(async (id: string, vote: MessageVote | null) => {
    const saved = await configApi.setSessionMessageFeedback(threadId, id, vote);
    setVotes((previous) => {
      const next = new Map(previous);
      if (saved.vote) next.set(saved.messageId, saved.vote);
      else next.delete(saved.messageId);
      return next;
    });
  }, [threadId]);
  const value = useMemo(() => ({ votes, ready, save }), [ready, save, votes]);

  return <FeedbackContext.Provider value={value}>{children}</FeedbackContext.Provider>;
}

export function ChatMessageAvatar({ role, className = "" }: {
  role: "assistant" | "user";
  className?: string;
}) {
  const { currentUser } = useDataTaskIdentity();
  const name = role === "assistant" ? "DataLab" : currentUser.displayName || currentUser.userId;
  if (role === "assistant") {
    return (
      <img
        src="/agentverse.svg" width={27} height={27}
        role="img" alt={name} aria-label={name} title={name}
        className={`shrink-0 ${className}`}
        data-testid="chat-assistant-avatar"
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className={`inline-grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-surface-subtle text-xs font-semibold text-foreground ${className}`}
      data-testid={`chat-${role}-avatar`}
    >
      {identityInitials(currentUser)}
    </span>
  );
}

export function DataMessageHeader({ role, model, children }: {
  role: "assistant" | "user";
  model?: string;
  children?: ReactNode;
}) {
  const { currentUser } = useDataTaskIdentity();
  return (
    <div className={`av-meta flex-wrap break-words ${role === "user" ? "justify-end" : ""}`}>
      {role === "user" ? <strong>{currentUser.displayName || currentUser.userId}</strong> : null}
      <ChatMessageAvatar role={role} />
      {role === "assistant" ? <strong>DataLab</strong> : null}
      {model ? <span>{model}</span> : null}
      {children}
    </div>
  );
}

export function ChatMessageTime({ dateTime, timeOnly = false }: { dateTime?: string; timeOnly?: boolean }) {
  const { locale } = useLocale();
  const date = dateTime ? new Date(dateTime) : null;
  if (!date || !Number.isFinite(date.getTime())) return null;
  const label = new Intl.DateTimeFormat(locale, {
    ...(timeOnly ? {} : { month: "numeric", day: "numeric" }),
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date);
  const full = new Intl.DateTimeFormat(locale, {
    dateStyle: "long", timeStyle: "medium", hourCycle: "h23",
  }).format(date);
  return <time dateTime={dateTime} title={full} className="whitespace-nowrap text-xs tabular-nums text-muted">{label}</time>;
}

export function CopyContentButton({ className = "", content }: { className?: string; content: string }) {
  const t = useT();
  const [copyResult, setCopyResult] = useState<"copied" | "failed" | null>(null);
  const copied = copyResult === "copied";
  const label = copied ? t("chat.copiedMessage") : t("chat.copyMessage");
  useEffect(() => {
    if (!copyResult) return;
    const timer = window.setTimeout(() => setCopyResult(null), 1500);
    return () => window.clearTimeout(timer);
  }, [copyResult]);

  return (
    <>
      <button
        type="button"
        onClick={async (event) => {
          event.stopPropagation();
          try {
            await navigator.clipboard.writeText(content);
            setCopyResult("copied");
          } catch {
            setCopyResult("failed");
          }
        }}
        className={[
          "cursor-pointer rounded-md p-0.5 text-muted-light transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20",
          className,
        ].filter(Boolean).join(" ")}
        title={label}
        aria-label={label}
      >
        {copied ? (
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path d="M5 10.5 8.5 14 15 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path d="M4 4h8v8H4V4Z" />
            <path d="M8 8h8v8H8V8Z" />
          </svg>
        )}
      </button>
      {copyResult ? (
        <div
          role={copied ? "status" : "alert"}
          className="pointer-events-none fixed inset-x-0 bottom-24 z-[80] flex justify-center px-4"
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-foreground/90 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
            {copied ? (
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path d="M5 10.5 8.5 14 15 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
            {t(copied ? "chat.addedToClipboard" : "chat.copyFailed")}
          </div>
        </div>
      ) : null}
    </>
  );
}

export function ChatReplyFeedback({ messageId }: { messageId: string }) {
  const t = useT();
  const feedback = useContext(FeedbackContext);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const selected = feedback?.votes.get(messageId);
  if (!feedback) return null;

  const submit = async (vote: MessageVote) => {
    if (saving || !feedback.ready) return;
    setSaving(true);
    setFailed(false);
    try {
      await feedback.save(messageId, selected === vote ? null : vote);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {(["like", "dislike"] as const).map((vote) => {
        const label = t(vote === "like" ? "chat.likeReply" : "chat.dislikeReply");
        return (
          <button
            key={vote}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={selected === vote}
            disabled={!feedback.ready || saving}
            onClick={() => void submit(vote)}
            className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-60 aria-pressed:bg-primary/10 aria-pressed:text-primary"
          >
            <svg viewBox="0 0 24 24" className={`size-4 ${vote === "dislike" ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 10v11M15 5.9 14 10h5.8a1.8 1.8 0 0 1 1.8 2.2l-1.7 7.1a2 2 0 0 1-1.9 1.6H5a2 2 0 0 1-2-2v-6.8a2 2 0 0 1 2-2h2.5L12 3a2 2 0 0 1 3 2.9Z" />
            </svg>
          </button>
        );
      })}
      {failed ? <span role="alert" className="text-xs text-step-error">{t("chat.feedbackFailed")}</span> : null}
    </>
  );
}
