"use client";

import { useMemo, useState } from "react";
import {
  Bot,
  CheckCheck,
  Clock,
  CreditCard,
  Image as ImageIcon,
  Languages,
  MessageCircle,
  Mic,
  Package,
  Search,
  Send,
  Sparkles,
  Truck,
  UserCheck,
} from "lucide-react";
import { Artwork } from "../../workbench/previews/catalog";
import {
  createGuideData,
  type ChatMessage,
  type MessageAttachment,
  type ThreadStatus,
  type WhatsAppThread,
} from "./data";
import css from "./guide.module.css";

type GuideTab = "inbox" | "products" | "tracking";
type StatusFilter = "all" | ThreadStatus;

const VOICE_BARS = [6, 12, 9, 16, 11, 7, 15, 13, 8, 17, 10, 14, 7, 12, 9, 15, 8, 11, 6];

function nowTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function GuideWorkspace({ locale }: { locale: "zh-CN" | "en" }) {
  const t = (zh: string, en: string) => (locale === "en" ? en : zh);
  const seed = useMemo(() => createGuideData(t), [locale]);

  const [tab, setTab] = useState<GuideTab>("inbox");
  const [threads, setThreads] = useState<WhatsAppThread[]>(seed.threads);
  const [selectedId, setSelectedId] = useState<string>(seed.threads[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [showTranslation, setShowTranslation] = useState(true);
  const [draft, setDraft] = useState("");
  const [suggestionIdx, setSuggestionIdx] = useState(0);
  const [secondaryQuery, setSecondaryQuery] = useState("");

  // Keep seed localized when locale toggles while preserving runtime message count
  const activeThreads = useMemo(() => {
    const byId = new Map(threads.map(item => [item.id, item]));
    return seed.threads.map(base => {
      const current = byId.get(base.id);
      if (!current) return base;
      return {
        ...base,
        status: current.status,
        unread: current.unread,
        internalNote: current.internalNote,
        messages: current.messages.length > base.messages.length
          ? [...base.messages, ...current.messages.slice(base.messages.length)]
          : base.messages,
      };
    });
  }, [seed.threads, threads]);

  const filteredThreads = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeThreads.filter(item => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        item.buyerName,
        item.phone,
        item.country,
        item.city,
        item.product.name,
        item.product.id,
        item.orderId ?? "",
        item.intent,
        ...item.tags,
        ...item.messages.map(m => `${m.text} ${m.translation ?? ""}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [activeThreads, query, statusFilter]);

  const selectedThread =
    filteredThreads.find(item => item.id === selectedId) ??
    filteredThreads[0] ??
    activeThreads[0];

  const counts = useMemo(
    () => ({
      all: activeThreads.length,
      needs_human: activeThreads.filter(item => item.status === "needs_human").length,
      ai_active: activeThreads.filter(item => item.status === "ai_active").length,
      converted: activeThreads.filter(item => item.status === "converted").length,
    }),
    [activeThreads],
  );

  const selectThread = (id: string) => {
    setSelectedId(id);
    setSuggestionIdx(0);
    setThreads(prev =>
      prev.map(item => (item.id === id && item.unread > 0 ? { ...item, unread: 0 } : item)),
    );
  };

  const toggleTakeover = (thread: WhatsAppThread) => {
    const nextStatus: ThreadStatus = thread.status === "needs_human" ? "ai_active" : "needs_human";
    const notice: ChatMessage = {
      id: `sys-${Date.now()}`,
      sender: "system",
      time: nowTime(),
      text:
        nextStatus === "needs_human"
          ? t("已切换为人工客服接管模式，AI 暂停自动发送", "Switched to human agent mode; AI auto-reply paused")
          : t("已交回 AI 导购自动托管，实时跟进客户问题", "Returned thread to AI Guide autopilot"),
    };
    setThreads(prev =>
      prev.map(item =>
        item.id === thread.id
          ? { ...item, status: nextStatus, messages: [...item.messages, notice] }
          : item,
      ),
    );
  };

  const appendOutbound = (
    threadId: string,
    text: string,
    options?: {
      sender?: "agent" | "ai";
      translation?: string;
      attachment?: MessageAttachment;
    },
  ) => {
    const trimmed = text.trim();
    if (!trimmed && !options?.attachment) return;
    const sender = options?.sender ?? "agent";
    const message: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender,
      senderLabel:
        sender === "agent"
          ? t("人工客服 · Lin", "Agent · Lin")
          : t("AI 导购 · 刚刚", "AI Guide · now"),
      time: nowTime(),
      text: trimmed,
      translation: options?.translation,
      readState: "delivered",
      attachment: options?.attachment,
    };
    setThreads(prev =>
      prev.map(item =>
        item.id === threadId
          ? {
              ...item,
              unread: 0,
              lastActive: message.time,
              status: sender === "agent" && item.status === "ai_active" ? "needs_human" : item.status,
              messages: [...item.messages, message],
            }
          : item,
      ),
    );
  };

  const handleSend = () => {
    if (!selectedThread || !draft.trim()) return;
    appendOutbound(selectedThread.id, draft, { sender: "agent" });
    setDraft("");
  };

  const handleQuickCard = (kind: "product" | "payment" | "tracking") => {
    if (!selectedThread) return;
    if (kind === "product") {
      appendOutbound(
        selectedThread.id,
        t(
          `已为您发送 ${selectedThread.product.name}（${selectedThread.product.id}）商品详情卡片，点击即可查看规格与现货情况。`,
          `Here is the product card for ${selectedThread.product.name} (${selectedThread.product.id}) with live stock details.`,
        ),
        {
          sender: "agent",
          attachment: {
            kind: "product_card",
            sku: selectedThread.product.id,
            title: `${selectedThread.product.name} · ${selectedThread.product.spec}`,
            price: `$${selectedThread.product.price}.00`,
            stockNote: t(`仓库现货 · ${selectedThread.product.stock} 件`, `In stock · ${selectedThread.product.stock} units`),
            cta: t("查看商品详情", "View product"),
          },
        },
      );
      return;
    }
    if (kind === "payment") {
      appendOutbound(
        selectedThread.id,
        t(
          "已为您生成专属 WhatsApp 快捷结账链接，支持 Apple Pay / 信用卡付款，2 小时内有效。",
          "Here is your WhatsApp Express Checkout link (Apple Pay / card supported, valid for 2 hours).",
        ),
        {
          sender: "agent",
          attachment: {
            kind: "payment_link",
            orderRef: `WA-${Math.floor(1000 + Math.random() * 9000)}`,
            amount: selectedThread.orderAmount ?? `$${selectedThread.product.price}.00`,
            status: "pending",
            label: t(`WhatsApp 快捷结账 · ${selectedThread.product.name}`, `WhatsApp Checkout · ${selectedThread.product.name}`),
          },
        },
      );
      return;
    }
    appendOutbound(
      selectedThread.id,
      t(
        `已同步最新物流轨迹（运单 ${selectedThread.trackingId ?? "TH-2018"}），有派送更新我也会第一时间在这里通知您。`,
        `Synced latest tracking update for ${selectedThread.trackingId ?? "TH-2018"}; I will message you here as soon as it is out for delivery.`,
      ),
      {
        sender: "agent",
        attachment: {
          kind: "tracking_card",
          trackingNo: selectedThread.trackingId ?? "TH-2018",
          carrier: "DHL / Local Express",
          status: t("分拨中心已扫描 · 准备本地派送", "Hub scanned · Preparing local delivery"),
          eta: t("预计 1–2 个工作日送达", "ETA 1–2 business days"),
        },
      },
    );
  };

  const updateNote = (threadId: string, note: string) => {
    setThreads(prev =>
      prev.map(item => (item.id === threadId ? { ...item, internalNote: note } : item)),
    );
  };

  const statusLabel = (status: ThreadStatus) => {
    if (status === "needs_human") return t("待人工接管", "Needs human");
    if (status === "converted") return t("已成单", "Converted");
    return t("AI 托管中", "AI active");
  };

  const currentSuggestion =
    selectedThread?.suggestedReplies[suggestionIdx % Math.max(1, selectedThread.suggestedReplies.length)];

  const filteredProducts = seed.productGuides.filter(item => {
    const q = secondaryQuery.trim().toLowerCase();
    if (!q) return true;
    return `${item.product.name} ${item.product.id} ${item.product.spec} ${item.product.detail}`
      .toLowerCase()
      .includes(q);
  });

  const filteredShipments = seed.shipments.filter(item => {
    const q = secondaryQuery.trim().toLowerCase();
    if (!q) return true;
    return `${item.id} ${item.buyerName} ${item.destination} ${item.product.name} ${item.carrier}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <section className={css.workspace} aria-label={t("WhatsApp 智能导购后台", "WhatsApp Shopping Guide Console")}>
      <header className={css.topBar}>
        <div className={css.wabaIdentity}>
          <span className={css.wabaBadge} aria-hidden>
            <MessageCircle size={18} strokeWidth={2} />
          </span>
          <div className={css.wabaMeta}>
            <div className={css.wabaTitleRow}>
              <strong>{seed.wabaAccount.name}</strong>
              <span className={css.livePill}>
                <span className={css.liveDot} aria-hidden />
                {seed.wabaAccount.tier}
              </span>
            </div>
            <span className={css.wabaSub}>
              WhatsApp Business · {seed.wabaAccount.phone} · {seed.wabaAccount.quality}
            </span>
          </div>
        </div>

        <div className={css.topRight}>
          <div className={css.kpiStrip} aria-label={t("今日导购指标", "Today's guide metrics")}>
            {seed.metrics.map(item => (
              <div key={item.label} className={css.kpiItem}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
                <em>{item.delta}</em>
              </div>
            ))}
          </div>

          <div role="tablist" aria-label={t("导购后台视图", "Guide console views")} className={css.tabs}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "inbox"}
              onClick={() => setTab("inbox")}
            >
              {t("WhatsApp 会话", "WhatsApp Inbox")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "products"}
              onClick={() => setTab("products")}
            >
              {t("商品知识库", "Products")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "tracking"}
              onClick={() => setTab("tracking")}
            >
              {t("运单追踪", "Tracking")}
            </button>
          </div>
        </div>
      </header>

      <div className={css.body} role="tabpanel">
        {tab === "inbox" && (
          <div className={css.inboxGrid}>
            {/* Left column: WhatsApp Session Queue */}
            <aside className={css.queuePane} aria-label={t("WhatsApp 会话列表", "WhatsApp conversations")}>
              <div className={css.queueHeader}>
                <label className={css.searchBox}>
                  <Search size={14} aria-hidden />
                  <input
                    type="search"
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    placeholder={t("搜索买家、手机号、国家或商品", "Search buyer, phone, country or SKU")}
                    aria-label={t("搜索买家、手机号、国家或商品", "Search buyer, phone, country or SKU")}
                  />
                </label>

                <div className={css.filterPills} role="group" aria-label={t("会话状态筛选", "Filter conversations")}>
                  {(
                    [
                      ["all", `${t("全部", "All")} (${counts.all})`],
                      ["needs_human", `${t("待人工", "Handoff")} (${counts.needs_human})`],
                      ["ai_active", `${t("AI 托管", "AI")} (${counts.ai_active})`],
                      ["converted", `${t("已成单", "Paid")} (${counts.converted})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={statusFilter === id}
                      onClick={() => setStatusFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={css.threadList}>
                {filteredThreads.length === 0 ? (
                  <div className={css.emptyState}>
                    <span>{t("没有匹配的 WhatsApp 会话", "No matching WhatsApp threads")}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setStatusFilter("all");
                      }}
                    >
                      {t("清空筛选", "Clear filters")}
                    </button>
                  </div>
                ) : (
                  filteredThreads.map(item => {
                    const lastMsg = [...item.messages].reverse().find(m => m.sender !== "system");
                    const previewText =
                      lastMsg?.attachment?.kind === "voice"
                        ? `[${t("语音", "Voice")} ${lastMsg.attachment.duration}] ${lastMsg.attachment.transcript}`
                        : lastMsg?.text || lastMsg?.translation || "";
                    const isSelected = selectedThread?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={css.threadRow}
                        aria-pressed={isSelected}
                        onClick={() => selectThread(item.id)}
                      >
                        <div className={css.avatarWrap}>
                          <span className={`${css.avatar} ${css[`tone_${item.avatarTone}`]}`}>
                            {item.initials}
                          </span>
                          {item.online && <span className={css.onlineDot} aria-hidden />}
                        </div>
                        <div className={css.threadBody}>
                          <div className={css.threadTop}>
                            <strong>{item.buyerName}</strong>
                            <time>{item.lastActive}</time>
                          </div>
                          <div className={css.threadPreview}>{previewText}</div>
                          <div className={css.threadFoot}>
                            <span className={`${css.statusTag} ${css[`status_${item.status}`]}`}>
                              {statusLabel(item.status)}
                            </span>
                            {item.unread > 0 ? (
                              <span className={css.unreadBadge}>{item.unread}</span>
                            ) : (
                              <span className={css.windowChip}>24h · {item.windowLeft}</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Center column: Authentic WhatsApp Conversation Stream */}
            {selectedThread ? (
              <main className={css.chatPane}>
                <div className={css.chatHeader}>
                  <div className={css.chatHeaderLeft}>
                    <div className={css.avatarWrap}>
                      <span className={`${css.avatar} ${css[`tone_${selectedThread.avatarTone}`]}`}>
                        {selectedThread.initials}
                      </span>
                      {selectedThread.online && <span className={css.onlineDot} aria-hidden />}
                    </div>
                    <div>
                      <h2>{selectedThread.buyerName}</h2>
                      <div className={css.chatHeaderSub}>
                        <span>{selectedThread.phone}</span>
                        <span>·</span>
                        <span>
                          {selectedThread.country} · {selectedThread.city}
                        </span>
                        <span>·</span>
                        <span>
                          {selectedThread.online
                            ? t("WhatsApp 在线", "Online on WhatsApp")
                            : `${t("最后活跃", "Last seen")} ${selectedThread.lastActive}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className={css.chatHeaderActions}>
                    <button
                      type="button"
                      className={css.toggleBtn}
                      aria-pressed={showTranslation}
                      onClick={() => setShowTranslation(v => !v)}
                    >
                      <Languages size={14} aria-hidden />
                      {showTranslation ? t("译文已开", "Translation on") : t("显示译文", "Translate")}
                    </button>
                    <button
                      type="button"
                      className={`${css.handoffBtn} ${
                        selectedThread.status === "needs_human" ? css.handoffHuman : css.handoffAi
                      }`}
                      onClick={() => toggleTakeover(selectedThread)}
                    >
                      {selectedThread.status === "needs_human" ? (
                        <>
                          <UserCheck size={14} aria-hidden />
                          {t("人工接管中 · 交回 AI", "Human mode · Return to AI")}
                        </>
                      ) : (
                        <>
                          <Bot size={14} aria-hidden />
                          {t("AI 托管中 · 人工接管", "AI autopilot · Take over")}
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className={css.messageStream}>
                  {selectedThread.messages.map(msg => {
                    if (msg.sender === "system") {
                      return (
                        <div key={msg.id} style={{ display: "contents" }}>
                          {msg.day && <span className={css.dayDivider}>{msg.day}</span>}
                          <div className={css.systemNotice}>{msg.text}</div>
                        </div>
                      );
                    }
                    const outbound = msg.sender === "ai" || msg.sender === "agent";
                    return (
                      <div key={msg.id} style={{ display: "contents" }}>
                        {msg.day && <span className={css.dayDivider}>{msg.day}</span>}
                        <div
                          className={`${css.bubbleRow} ${outbound ? css.bubbleOutbound : css.bubbleBuyer}`}
                        >
                          <div className={css.bubble}>
                            {outbound && msg.senderLabel && (
                              <div className={css.bubbleSender}>
                                {msg.sender === "ai" ? <Bot size={12} /> : <UserCheck size={12} />}
                                <span>{msg.senderLabel}</span>
                              </div>
                            )}

                            {msg.attachment?.kind === "voice" && (
                              <div className={css.voiceBox}>
                                <div className={css.voiceBar}>
                                  <Mic size={14} />
                                  <div className={css.voiceWave} aria-hidden>
                                    {VOICE_BARS.map((h, idx) => (
                                      <span key={idx} style={{ height: `${h}px` }} />
                                    ))}
                                  </div>
                                  <span>{msg.attachment.duration}</span>
                                </div>
                                <div className={css.voiceTranscript}>{msg.attachment.transcript}</div>
                              </div>
                            )}

                            {msg.attachment?.kind === "image" && (
                              <div className={css.imageCard}>
                                <div
                                  className={css.imagePreview}
                                  style={{
                                    background: `linear-gradient(135deg, ${msg.attachment.palette[0]}, ${msg.attachment.palette[1]})`,
                                  }}
                                >
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                    <ImageIcon size={13} />
                                    {msg.attachment.caption}
                                  </span>
                                  <span>{msg.attachment.meta}</span>
                                </div>
                              </div>
                            )}

                            {msg.text && (
                              <div className={css.bubbleText} lang={msg.lang}>
                                {msg.text}
                              </div>
                            )}

                            {msg.attachment?.kind === "product_card" && (
                              <div className={css.waRichCard}>
                                <strong>
                                  {msg.attachment.title} · {msg.attachment.sku}
                                </strong>
                                <small>{msg.attachment.stockNote}</small>
                                <div className={css.waRichFooter}>
                                  <span>{msg.attachment.price}</span>
                                  <span>{msg.attachment.cta} →</span>
                                </div>
                              </div>
                            )}

                            {msg.attachment?.kind === "payment_link" && (
                              <div className={css.waRichCard}>
                                <strong>{msg.attachment.label}</strong>
                                <small>
                                  {t("单号", "Ref")}: {msg.attachment.orderRef}
                                </small>
                                <div className={css.waRichFooter}>
                                  <span>{msg.attachment.amount}</span>
                                  <span
                                    className={
                                      msg.attachment.status === "paid" ? css.paidBadge : css.pendingBadge
                                    }
                                  >
                                    {msg.attachment.status === "paid"
                                      ? t("已支付", "Paid")
                                      : t("待买家付款", "Awaiting payment")}
                                  </span>
                                </div>
                              </div>
                            )}

                            {msg.attachment?.kind === "tracking_card" && (
                              <div className={css.waRichCard}>
                                <strong>
                                  {msg.attachment.carrier} · {msg.attachment.trackingNo}
                                </strong>
                                <small>{msg.attachment.status}</small>
                                <div className={css.waRichFooter}>
                                  <span>{msg.attachment.eta}</span>
                                  <span>{t("WhatsApp 物流模板", "WA Tracking Template")}</span>
                                </div>
                              </div>
                            )}

                            {showTranslation && msg.translation && (
                              <div className={css.translationBox}>
                                {t("译文：", "EN: ")}
                                {msg.translation}
                              </div>
                            )}

                            <div className={css.bubbleMeta}>
                              <span>{msg.time}</span>
                              {outbound && (
                                <CheckCheck
                                  size={14}
                                  className={msg.readState === "read" ? css.tickRead : undefined}
                                  aria-label={msg.readState === "read" ? t("已读", "Read") : t("已送达", "Delivered")}
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className={css.composerArea}>
                  {currentSuggestion && (
                    <div className={css.suggestionStrip}>
                      <Sparkles size={15} color="#008069" aria-hidden />
                      <div className={css.suggestionText}>
                        <strong>
                          {t("AI 建议回复", "AI Suggested Reply")} · {currentSuggestion.label}
                        </strong>
                        <span>{currentSuggestion.translation}</span>
                      </div>
                      <div className={css.suggestionBtns}>
                        {selectedThread.suggestedReplies.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setSuggestionIdx(i => i + 1)}
                          >
                            {t("换一条", "Next")}
                          </button>
                        )}
                        <button type="button" onClick={() => setDraft(currentSuggestion.text)}>
                          {t("填入草稿", "Use draft")}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            appendOutbound(selectedThread.id, currentSuggestion.text, {
                              sender: "agent",
                              translation: currentSuggestion.translation,
                            })
                          }
                        >
                          {t("直接发送", "Send now")}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className={css.composerRow}>
                    <textarea
                      className={css.composerInput}
                      rows={1}
                      value={draft}
                      onChange={event => setDraft(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          handleSend();
                        }
                      }}
                      placeholder={t(
                        `回复 ${selectedThread.buyerName}（支持英文/本地语或中文草稿，Enter 发送）…`,
                        `Reply to ${selectedThread.buyerName} on WhatsApp (Enter to send)…`,
                      )}
                      aria-label={t("WhatsApp 回复输入框", "WhatsApp reply input")}
                    />
                    <button
                      type="button"
                      className={css.sendBtn}
                      disabled={!draft.trim()}
                      onClick={handleSend}
                    >
                      <Send size={14} aria-hidden />
                      {t("发送", "Send")}
                    </button>
                  </div>

                  <div className={css.quickActions}>
                    <div className={css.quickActionBtns}>
                      <button type="button" onClick={() => handleQuickCard("product")}>
                        <Package size={12} aria-hidden />
                        {t("发商品卡片", "Send product card")}
                      </button>
                      <button type="button" onClick={() => handleQuickCard("payment")}>
                        <CreditCard size={12} aria-hidden />
                        {t("发支付链接", "Send checkout link")}
                      </button>
                      <button type="button" onClick={() => handleQuickCard("tracking")}>
                        <Truck size={12} aria-hidden />
                        {t("推物流轨迹", "Send tracking card")}
                      </button>
                    </div>
                    <span className={css.composerHint}>
                      <Clock size={11} style={{ display: "inline", verticalAlign: "-1px", marginRight: 4 }} />
                      {t(`24h 客服窗口剩余 ${selectedThread.windowLeft}`, `24h WABA window: ${selectedThread.windowLeft} left`)}
                    </span>
                  </div>
                </div>
              </main>
            ) : null}

            {/* Right column: Customer CRM & Order Context */}
            {selectedThread && (
              <aside className={css.crmPane} aria-label={t("客户资料与业务上下文", "Customer CRM context")}>
                <section className={css.crmCard}>
                  <h3>
                    {t("WhatsApp 客户档案", "WhatsApp Profile")}
                    <span className={`${css.statusTag} ${css[`status_${selectedThread.status}`]}`}>
                      {statusLabel(selectedThread.status)}
                    </span>
                  </h3>
                  <div className={css.crmFacts}>
                    <div className={css.crmFactRow}>
                      <span>{t("WhatsApp 号码", "Phone")}</span>
                      <strong>{selectedThread.phone}</strong>
                    </div>
                    <div className={css.crmFactRow}>
                      <span>{t("地区 / 时区", "Region")}</span>
                      <strong>
                        {selectedThread.country} · {selectedThread.city} ({selectedThread.timezone})
                      </strong>
                    </div>
                    <div className={css.crmFactRow}>
                      <span>{t("沟通语言", "Language")}</span>
                      <strong>{selectedThread.langLabel}</strong>
                    </div>
                    <div className={css.crmFactRow}>
                      <span>{t("客户分层", "Tier")}</span>
                      <strong>{selectedThread.customerTier}</strong>
                    </div>
                    <div className={css.crmFactRow}>
                      <span>{t("进线来源", "Source")}</span>
                      <strong>{selectedThread.source}</strong>
                    </div>
                  </div>
                  <div className={css.tagWrap}>
                    {selectedThread.tags.map(tag => (
                      <span key={tag} className={css.tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                </section>

                <section className={css.crmCard}>
                  <h3>{t("AI 意向诊断", "AI Intent Analysis")}</h3>
                  <div className={css.intentMeter}>
                    <div className={css.crmFactRow}>
                      <span>{selectedThread.intent}</span>
                      <strong>{selectedThread.intentScore}%</strong>
                    </div>
                    <div className={css.intentBar}>
                      <div className={css.intentFill} style={{ width: `${selectedThread.intentScore}%` }} />
                    </div>
                  </div>
                </section>

                <section className={css.crmCard}>
                  <h3>{t("关联商品与订单", "Linked Product & Order")}</h3>
                  <div className={css.productRow}>
                    <div className={css.productThumb}>
                      <Artwork product={selectedThread.product} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: "block", fontSize: 13 }}>
                        {selectedThread.product.name}
                      </strong>
                      <small style={{ color: "#66737a" }}>
                        {selectedThread.product.id} · ${selectedThread.product.price} ·{" "}
                        {t(`库存 ${selectedThread.product.stock}`, `Stock ${selectedThread.product.stock}`)}
                      </small>
                    </div>
                  </div>
                  {selectedThread.orderSummary && (
                    <div className={css.crmFacts}>
                      <div className={css.crmFactRow}>
                        <span>{t("意向/订单", "Order")}</span>
                        <strong>{selectedThread.orderSummary}</strong>
                      </div>
                      {selectedThread.orderAmount && (
                        <div className={css.crmFactRow}>
                          <span>{t("金额", "Value")}</span>
                          <strong>{selectedThread.orderAmount}</strong>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section className={css.crmCard}>
                  <h3>{t("内部备注（仅后台可见）", "Internal Note")}</h3>
                  <textarea
                    className={css.noteInput}
                    value={selectedThread.internalNote}
                    onChange={event => updateNote(selectedThread.id, event.target.value)}
                    aria-label={t("内部备注", "Internal note")}
                  />
                </section>
              </aside>
            )}
          </div>
        )}

        {tab === "products" && (
          <div className={css.secondaryWrap}>
            <div className={css.secondaryGrid}>
              <div className={css.secondaryToolbar}>
                <div>
                  <h2 style={{ fontSize: 16, fontWeight: 650 }}>
                    {t("AI 导购商品知识库", "AI Shopping Guide Product Catalog")}
                  </h2>
                  <p style={{ color: "#66737a", fontSize: 12.5 }}>
                    {t(
                      "WhatsApp AI 导购实时挂载以下 SKU 规格、库存与高频问答，用于自动生成准确回复。",
                      "WhatsApp AI Guide uses these SKU specs, live stock, and FAQs to draft accurate replies.",
                    )}
                  </p>
                </div>
                <label className={css.searchBox} style={{ width: 280 }}>
                  <Search size={14} aria-hidden />
                  <input
                    type="search"
                    value={secondaryQuery}
                    onChange={event => setSecondaryQuery(event.target.value)}
                    placeholder={t("搜索商品名称或 SKU", "Search product or SKU")}
                  />
                </label>
              </div>

              <div className={css.cardGrid}>
                {filteredProducts.map(item => (
                  <article key={item.product.id} className={css.infoCard}>
                    <div className={css.productRow}>
                      <div className={css.productThumb} style={{ width: 78 }}>
                        <Artwork product={item.product} />
                      </div>
                      <div>
                        <strong style={{ fontSize: 14, display: "block" }}>
                          {item.product.name} · {item.product.id}
                        </strong>
                        <small style={{ color: "#66737a" }}>{item.product.spec}</small>
                        <div style={{ marginTop: 4, fontSize: 12, color: "#008069", fontWeight: 600 }}>
                          ${item.product.price} · {t(`本周 WA 咨询 ${item.whatsappMentions} 次`, `${item.whatsappMentions} WA chats/wk`)} ·{" "}
                          {t(`转化 ${item.conversionRate}`, `CVR ${item.conversionRate}`)}
                        </div>
                      </div>
                    </div>
                    <p style={{ fontSize: 12.5, color: "#425057" }}>{item.product.detail}</p>
                    <div className={css.faqList}>
                      {item.faqs.map(faq => (
                        <div key={faq.q} className={css.faqItem}>
                          <strong>Q: {faq.q}</strong>
                          <span>A: {faq.a}</span>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "tracking" && (
          <div className={css.secondaryWrap}>
            <div className={css.secondaryGrid}>
              <div className={css.secondaryToolbar}>
                <div>
                  <h2 style={{ fontSize: 16, fontWeight: 650 }}>
                    {t("WhatsApp 关联运单追踪", "WhatsApp Linked Shipment Tracking")}
                  </h2>
                  <p style={{ color: "#66737a", fontSize: 12.5 }}>
                    {t(
                      "买家在 WhatsApp 询问物流时，AI 自动匹配手机号对应的运单并推送实时轨迹模板。",
                      "When buyers ask about delivery on WhatsApp, AI matches their phone to active shipments.",
                    )}
                  </p>
                </div>
                <label className={css.searchBox} style={{ width: 280 }}>
                  <Search size={14} aria-hidden />
                  <input
                    type="search"
                    value={secondaryQuery}
                    onChange={event => setSecondaryQuery(event.target.value)}
                    placeholder={t("搜索运单号、买家或目的地", "Search tracking ID, buyer or city")}
                  />
                </label>
              </div>

              <div className={css.cardGrid}>
                {filteredShipments.map(item => (
                  <article key={item.id} className={css.infoCard}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 15 }}>{item.id}</strong>
                      <span className={css.livePill}>{item.statusLabel}</span>
                    </div>
                    <div className={css.crmFacts}>
                      <div className={css.crmFactRow}>
                        <span>{t("收件人", "Buyer")}</span>
                        <strong>
                          {item.buyerName} ({item.phone})
                        </strong>
                      </div>
                      <div className={css.crmFactRow}>
                        <span>{t("承运商 / 目的地", "Carrier / Dest")}</span>
                        <strong>
                          {item.carrier} · {item.destination}
                        </strong>
                      </div>
                      <div className={css.crmFactRow}>
                        <span>{t("包裹内容", "Item")}</span>
                        <strong>{item.product.name}</strong>
                      </div>
                      <div className={css.crmFactRow}>
                        <span>{t("预计送达", "ETA")}</span>
                        <strong>{item.eta}</strong>
                      </div>
                    </div>
                    <ul className={css.timeline}>
                      {item.stages.map(stage => (
                        <li key={stage}>{stage}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className={css.toggleBtn}
                      onClick={() => {
                        selectThread(item.threadId);
                        setTab("inbox");
                      }}
                    >
                      <MessageCircle size={14} aria-hidden />
                      {t("打开对应 WhatsApp 会话", "Open WhatsApp thread")}
                    </button>
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
