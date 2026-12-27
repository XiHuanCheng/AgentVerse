"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2, X } from "lucide-react";
import { configApi } from "../../lib/config-api/client";
import type { KnowledgeBaseDto, LongTermMemoryDto, LongTermMemoryKind } from "../../lib/config-api/types";
import styles from "./BusinessMemoryDialog.module.css";

export type ManualMemoryCategory = "shop_profile" | "business_rule" | "product_fact" | "user_preference";
type FilterGroup = "all" | "profile" | "rule" | "fact";

const MANUAL_KINDS: Array<{ key: ManualMemoryCategory; zh: string; en: string; placeholderZh: string; placeholderEn: string }> = [
  {
    key: "shop_profile",
    zh: "店铺画像",
    en: "Shop profile",
    placeholderZh: "例：主营亚马逊日本站与美国站家居地毯，FBA 发货，日元/美元结算",
    placeholderEn: "e.g. Selling home rugs on Amazon JP & US via FBA",
  },
  {
    key: "business_rule",
    zh: "合规与沟通红线",
    en: "Business rule",
    placeholderZh: "例：五点描述严禁虚构环保认证；物流延误回复绝不承诺未确认的到货日期",
    placeholderEn: "e.g. Never invent certifications or promise unconfirmed delivery dates",
  },
  {
    key: "product_fact",
    zh: "商品与供应链",
    en: "Product fact",
    placeholderZh: "例：主力硅藻泥地垫补货周期 25 天，安全库存保持 15 天",
    placeholderEn: "e.g. Flagship bath mat lead time is 25 days with 15-day safety stock",
  },
  {
    key: "user_preference",
    zh: "输出偏好",
    en: "Preference",
    placeholderZh: "例：日语客服邮件统一用商务敬语，并附中文回译对照",
    placeholderEn: "e.g. Always draft Japanese support replies in polite keigo with back-translation",
  },
];

export function memoryKindLabel(kind: LongTermMemoryKind, en: boolean): string {
  switch (kind) {
    case "shop_profile": return en ? "Shop profile" : "店铺画像";
    case "business_rule":
    case "user_constraint": return en ? "Business rule" : "合规红线";
    case "product_fact":
    case "dataset_fact": return en ? "Product & data" : "商品与数据";
    case "decision":
    case "analysis_finding": return en ? "Decision" : "经营决策";
    case "session_state": return en ? "Session note" : "会话记录";
    default: return en ? "Preference" : "业务偏好";
  }
}

function matchesFilter(kind: LongTermMemoryKind, filter: FilterGroup): boolean {
  if (filter === "all") return true;
  if (filter === "profile") return kind === "shop_profile";
  if (filter === "rule") return kind === "business_rule" || kind === "user_constraint";
  return kind !== "shop_profile" && kind !== "business_rule" && kind !== "user_constraint";
}

export function useHomeBusinessResources(scopeKey: string, visible: boolean) {
  const kbStorageKey = `agentverse:home-kb:${scopeKey}`;
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseDto[]>([]);
  const [memories, setMemories] = useState<LongTermMemoryDto[]>([]);
  const [kbEnabled, setKbEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(kbStorageKey) !== "0";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      setKbEnabled(localStorage.getItem(kbStorageKey) !== "0");
    } catch {
      setKbEnabled(true);
    }
  }, [kbStorageKey]);

  const refreshMemories = useCallback(async () => {
    try {
      const res = await configApi.listMemories({ limit: 60 });
      setMemories(res.memories ?? []);
    } catch {
      /* Graceful fallback when unauthenticated or in isolated test */
    }
  }, []);

  const refreshKnowledge = useCallback(async () => {
    try {
      const ws = await configApi.getWorkspaceConfig();
      const active = (ws.knowledgeBases ?? []).filter(kb => kb.defaultEnabled !== false);
      setKnowledgeBases(active);
    } catch {
      /* Graceful fallback */
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    void refreshKnowledge();
    void refreshMemories();
  }, [visible, scopeKey, refreshKnowledge, refreshMemories]);

  const toggleKb = useCallback(() => {
    setKbEnabled(prev => {
      const next = !prev;
      try { localStorage.setItem(kbStorageKey, next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }, [kbStorageKey]);

  const addMemory = useCallback(async (kind: ManualMemoryCategory, contentText: string) => {
    const res = await configApi.createMemory({ kind, contentText });
    setMemories(prev => [res.memory, ...prev.filter(item => item.id !== res.memory.id)]);
    return res.memory;
  }, []);

  const removeMemory = useCallback(async (id: string) => {
    await configApi.deleteMemory(id);
    setMemories(prev => prev.filter(item => item.id !== id));
  }, []);

  return {
    knowledgeBases,
    kbEnabled,
    toggleKb,
    activeKnowledgeIds: kbEnabled ? knowledgeBases.map(kb => kb.id) : [],
    memories,
    refreshMemories,
    addMemory,
    removeMemory,
  };
}

export function BusinessMemoryDialog({
  en,
  memories,
  onAdd,
  onDelete,
  onClose,
}: {
  en: boolean;
  memories: LongTermMemoryDto[];
  onAdd(kind: ManualMemoryCategory, text: string): Promise<unknown>;
  onDelete(id: string): Promise<unknown>;
  onClose(): void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<ManualMemoryCategory>("shop_profile");
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<FilterGroup>("all");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const t = (zh: string, english: string) => en ? english : zh;

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (typeof node.showModal === "function" && !node.open) node.showModal();
    inputRef.current?.focus();
    return () => { if (node.open) node.close(); };
  }, []);

  const dismiss = () => {
    if (dialogRef.current?.open) dialogRef.current.close();
    onClose();
  };

  const currentKindMeta = MANUAL_KINDS.find(item => item.key === kind) ?? MANUAL_KINDS[0];
  const visibleMemories = memories.filter(item => matchesFilter(item.kind, filter));

  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError("");
    try {
      await onAdd(kind, trimmed);
      setText("");
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("保存失败，请检查内容后重试。", "Unable to save memory."));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setError("");
    try {
      await onDelete(id);
    } catch {
      setError(t("删除失败，请稍后重试。", "Unable to delete memory."));
    } finally {
      setDeletingId(null);
    }
  };

  return createPortal(
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={e => { e.preventDefault(); dismiss(); }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          dismiss();
        }
      }}
      onClick={e => { if (e.target === e.currentTarget) dismiss(); }}
    >
      <div className={styles.sheet}>
        <header>
          <div className={styles.titleGroup}>
            <h2 id={titleId}>{t("业务记忆", "Business memory")}</h2>
            <p className={styles.subtitle}>
              {t("跨对话自动记住店铺站点、合规红线与业务习惯；手动添加的铁律将优先遵循", "Remembered across chats. Manual rules are prioritized automatically.")}
            </p>
          </div>
          <button type="button" className={styles.closeBtn} onClick={dismiss} aria-label={t("关闭", "Close")}>
            <X size={16} aria-hidden />
          </button>
        </header>

        <div className={styles.creator}>
          <div className={styles.kindRow} role="group" aria-label={t("记忆类型", "Memory category")}>
            <span className={styles.kindLabel}>{t("新增类型：", "Type:")}</span>
            {MANUAL_KINDS.map(item => (
              <button
                key={item.key}
                type="button"
                className={styles.kindChip}
                aria-pressed={kind === item.key}
                onClick={() => setKind(item.key)}
              >
                {en ? item.en : item.zh}
              </button>
            ))}
          </div>
          <div className={styles.inputRow}>
            <input
              ref={inputRef}
              type="text"
              maxLength={900}
              value={text}
              aria-label={t("业务记忆内容", "Business memory content")}
              placeholder={en ? currentKindMeta.placeholderEn : currentKindMeta.placeholderZh}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            <button type="button" className={styles.addBtn} disabled={!text.trim() || saving} onClick={() => void submit()}>
              {saving ? t("保存中…", "Saving…") : t("添加铁律", "Add rule")}
            </button>
          </div>
          {error && <p role="alert" className={styles.errorText}>{error}</p>}
        </div>

        <div className={styles.filters} role="group" aria-label={t("筛选记忆", "Filter memories")}>
          {([
            ["all", "全部", "All"],
            ["profile", "店铺画像", "Shop profile"],
            ["rule", "合规红线", "Rules"],
            ["fact", "商品与偏好", "Products & prefs"],
          ] as const).map(([key, zh, english]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {en ? english : zh}
            </button>
          ))}
        </div>

        <div className={styles.list}>
          {visibleMemories.map(item => (
            <div key={item.id} className={styles.card} data-memory-card>
              <div className={styles.cardBody}>
                <div className={styles.badges}>
                  <span className={styles.badgeKind}>{memoryKindLabel(item.kind, en)}</span>
                  <span className={styles.badgeSource}>
                    {item.source === "manual" ? t("手动铁律", "Manual rule") : t("对话自动提炼", "Auto-extracted")}
                  </span>
                </div>
                <p className={styles.content}>{item.contentText}</p>
              </div>
              <button
                type="button"
                className={styles.deleteBtn}
                disabled={deletingId === item.id}
                aria-label={t("删除这条记忆", "Delete memory")}
                title={t("删除", "Delete")}
                onClick={() => void handleDelete(item.id)}
              >
                <Trash2 size={15} aria-hidden />
              </button>
            </div>
          ))}
          {!visibleMemories.length && (
            <div className={styles.empty}>
              <strong>{t("还没有业务记忆", "No business memories yet")}</strong>
              <span>
                {t("在上方输入你的主力站点、商品特点或文案红线，或者直接在对话中告诉 AgentVerse“记住我们主做日本站”。",
                  "Add your store profile or red lines above, or tell AgentVerse in chat what to remember.")}
              </span>
            </div>
          )}
        </div>

        <footer>
          <span role="status">
            {en ? `${visibleMemories.length} remembered items` : `共 ${visibleMemories.length} 条生效记忆`}
          </span>
          <span>{t("不含密钥与敏感凭证 · 随时可删除", "Credentials excluded · Delete anytime")}</span>
        </footer>
      </div>
    </dialog>,
    document.body,
  );
}
