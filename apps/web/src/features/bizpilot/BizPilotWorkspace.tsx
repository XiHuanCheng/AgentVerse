"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  AlertTriangle,
  Bot,
  BriefcaseBusiness,
  CheckCircle2,
  Cpu,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  Plug,
  Puzzle,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { buildScenarioResponse, createBizPilotData, MCP_SERVERS } from "./data";
import type { A2UIFormSpec, BizRoleId, BusinessRecord, CopilotMessage } from "./types";
import css from "./bizpilot.module.css";

const COPILOT_WIDTH_KEY = "agentverse:bizpilot:copilot-width";
const DEFAULT_COPILOT_WIDTH = 380;
const MIN_COPILOT_WIDTH = 320;
const MAX_COPILOT_WIDTH = 620;
const MIN_COCKPIT_WIDTH = 440;

function clampCopilotWidth(desired: number, containerWidth?: number): number {
  const maxByContainer =
    containerWidth && containerWidth > 0
      ? Math.max(MIN_COPILOT_WIDTH, containerWidth - MIN_COCKPIT_WIDTH)
      : MAX_COPILOT_WIDTH;
  const upper = Math.min(MAX_COPILOT_WIDTH, maxByContainer);
  return Math.round(Math.max(MIN_COPILOT_WIDTH, Math.min(desired, upper)));
}

function nowTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function detectFreeTextScenario(input: string, role: BizRoleId): string {
  const lower = input.toLowerCase();
  if (role === "sales_b2b" && /底价|进货|成本|cost|红冲|采购单/.test(lower)) {
    return "acl_sales_cost";
  }
  if (role === "supply_chain" && /客户|手机|whatsapp|联系|导出|pii|售价/.test(lower)) {
    return "acl_supply_crm";
  }
  if (role === "logistics_wms" && /底价|成本|毛利|利润|margin|cost|付款/.test(lower)) {
    return "acl_logistics_margin";
  }
  if (role === "finance_ops" && /改采购|修改采购|调拨|改数量|po-2026/.test(lower)) {
    return "acl_finance_po";
  }
  if (role === "sales_b2b") return "sales_quote_nami";
  if (role === "supply_chain") return "supply_po_bt50";
  if (role === "logistics_wms") return "logistics_transfer_th";
  return "finance_claim_jp";
}

export function BizPilotWorkspace({
  locale,
  role = "sales_b2b",
}: {
  locale: "zh-CN" | "en";
  role?: BizRoleId;
}) {
  const t = (zh: string, en: string) => (locale === "en" ? en : zh);
  const seed = useMemo(() => createBizPilotData(t), [locale]);

  const [recordOverrides, setRecordOverrides] = useState<
    Record<string, { status: string; statusTone: BusinessRecord["statusTone"]; fieldUpdates?: Record<string, string> }>
  >({});
  const [messages, setMessages] = useState<CopilotMessage[]>(() => [seed.welcomeByRole[role]]);
  const [formValues, setFormValues] = useState<Record<string, Record<string, string>>>({});
  const [draft, setDraft] = useState("");
  const [copilotOpen, setCopilotOpen] = useState(true);
  const [copilotWidth, setCopilotWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(COPILOT_WIDTH_KEY));
      return Number.isFinite(saved) && saved >= MIN_COPILOT_WIDTH
        ? clampCopilotWidth(saved)
        : DEFAULT_COPILOT_WIDTH;
    } catch {
      return DEFAULT_COPILOT_WIDTH;
    }
  });
  const [dragging, setDragging] = useState(false);
  const splitRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncToContainer = () => {
      const containerWidth = splitRef.current?.clientWidth ?? 0;
      if (containerWidth > 0) {
        setCopilotWidth(prev => clampCopilotWidth(prev, containerWidth));
      }
    };
    syncToContainer();
    window.addEventListener("resize", syncToContainer);
    return () => window.removeEventListener("resize", syncToContainer);
  }, []);

  const persistWidth = (width: number) => {
    try {
      localStorage.setItem(COPILOT_WIDTH_KEY, String(width));
    } catch {
      // ignore storage errors
    }
  };

  const handleResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = copilotWidth;
    const containerWidth = splitRef.current?.clientWidth ?? 0;
    setDragging(true);
    let latestWidth = startWidth;

    const onMove = (moveEvent: PointerEvent) => {
      const delta = startX - moveEvent.clientX;
      latestWidth = clampCopilotWidth(startWidth + delta, containerWidth);
      setCopilotWidth(latestWidth);
    };

    const onUp = () => {
      setDragging(false);
      persistWidth(latestWidth);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const adjustWidthByKey = (delta: number) => {
    const containerWidth = splitRef.current?.clientWidth ?? 0;
    setCopilotWidth(prev => {
      const next = clampCopilotWidth(prev + delta, containerWidth);
      persistWidth(next);
      return next;
    });
  };

  const currentRole = seed.roles.find(item => item.id === role) ?? seed.roles[0];
  const roleAlerts = seed.alerts.filter(item => item.role === role);
  const roleColumns = seed.columnsByRole[role];
  const roleRecords = seed.records
    .filter(item => item.role === role)
    .map(rec => {
      const ov = recordOverrides[rec.id];
      if (!ov) return rec;
      return {
        ...rec,
        status: ov.status,
        statusTone: ov.statusTone,
        fields: { ...rec.fields, ...(ov.fieldUpdates ?? {}) },
      };
    });
  const roleQuickPrompts = seed.quickPrompts.filter(item => item.role === role);
  const roleMessages = messages;

  const getValuesForForm = (form: A2UIFormSpec): Record<string, string> => {
    const existing = formValues[form.formId];
    if (existing) return existing;
    return Object.fromEntries(form.fields.map(field => [field.key, field.value]));
  };

  const runScenario = (promptText: string, scenarioId: string) => {
    setCopilotOpen(true);
    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      time: nowTime(),
      text: promptText,
    };
    const reply = buildScenarioResponse(scenarioId, role, t);
    setMessages(prev => [...prev, userMsg, reply]);
  };

  const handleSend = () => {
    const text = draft.trim();
    if (!text) return;
    const scenarioId = detectFreeTextScenario(text, role);
    setDraft("");
    runScenario(text, scenarioId);
  };

  const updateFormField = (form: A2UIFormSpec, key: string, value: string) => {
    const current = getValuesForForm(form);
    setFormValues(prev => ({
      ...prev,
      [form.formId]: { ...current, [key]: value },
    }));
  };

  const applyRecordCompletion = (form: A2UIFormSpec, values: Record<string, string>) => {
    if (form.kind === "quote") {
      const qty = Math.max(1, Number(values.qty) || 200);
      const discount = Math.min(20, Math.max(0, Number(values.discount) || 8));
      const total = Math.round(qty * 28 * (1 - discount / 100));
      setRecordOverrides(prev => ({
        ...prev,
        [form.recordId]: {
          status: t("已发报价单", "Quote sent"),
          statusTone: "good",
          fieldUpdates: {
            quote: `$${total.toLocaleString()} (${discount}% off)`,
            margin: t("已校验提交", "Verified & sent"),
          },
        },
      }));
    } else if (form.kind === "po") {
      const qty = Math.max(100, Number(values.qty) || 2300);
      const total = Math.round(qty * 4.6);
      setRecordOverrides(prev => ({
        ...prev,
        [form.recordId]: {
          status: t("已批准下发工厂", "PO dispatched"),
          statusTone: "good",
          fieldUpdates: {
            amount: `$${total.toLocaleString()} (${qty} 件)`,
          },
        },
      }));
    } else if (form.kind === "transfer") {
      const qty = Math.max(20, Number(values.qty) || 120);
      setRecordOverrides(prev => ({
        ...prev,
        [form.recordId]: {
          status: t("已触发兜底调拨", "Fallback active"),
          statusTone: "good",
          fieldUpdates: {
            eta: t(`清迈仓已调拨 ${qty} 套 + 更正函已发`, `Chiang Mai transfer ${qty} + letter sent`),
          },
        },
      }));
    } else if (form.kind === "claim") {
      const amt = Math.max(0, Number(values.claimAmount) || 1860);
      setRecordOverrides(prev => ({
        ...prev,
        [form.recordId]: {
          status: t("索赔申诉已提交", "Claim submitted"),
          statusTone: "good",
          fieldUpdates: {
            variance: t(`已提交追回 $${amt.toLocaleString()}`, `Claimed $${amt.toLocaleString()}`),
          },
        },
      }));
    }
  };

  const handleFormSubmit = (messageId: string, form: A2UIFormSpec) => {
    const values = getValuesForForm(form);
    const computed = form.computedNote?.(values);
    const needsApproval = computed?.requiresApproval ?? form.risk === "R3";
    const nextStatus = needsApproval ? "pending_approval" : "submitted";

    setMessages(prev =>
      prev.map(msg =>
        msg.id === messageId && msg.form
          ? {
              ...msg,
              form: {
                ...msg.form,
                status: nextStatus,
                submittedAt: nextStatus === "submitted" ? nowTime() : undefined,
              },
            }
          : msg,
      ),
    );

    if (nextStatus === "submitted") {
      applyRecordCompletion(form, values);
    } else {
      setRecordOverrides(prev => ({
        ...prev,
        [form.recordId]: {
          status: t("R3 挂起待主管审批", "Pending R3 approval"),
          statusTone: "info",
        },
      }));
    }
  };

  const handleApproveR3 = (messageId: string, form: A2UIFormSpec) => {
    const values = getValuesForForm(form);
    setMessages(prev =>
      prev.map(msg =>
        msg.id === messageId && msg.form
          ? {
              ...msg,
              form: {
                ...msg.form,
                status: "submitted",
                submittedAt: nowTime(),
                approvedBy: t("总监已批准", "Director approved"),
              },
            }
          : msg,
      ),
    );
    applyRecordCompletion(form, values);
  };

  const handleResetDemo = () => {
    setRecordOverrides({});
    setFormValues({});
    setDraft("");
    setMessages([seed.welcomeByRole[role]]);
  };

  return (
    <section className={css.workspace} aria-label={t("BizPilot 智能生意工作台", "BizPilot Business Cockpit")}>
      {/* Top Role Workspace Bar */}
      <header className={css.header}>
        <div className={css.headerLeft}>
          <div className={css.brandBlock}>
            <span className={css.brandIcon} aria-hidden>
              <BriefcaseBusiness size={17} />
            </span>
            <div className={css.brandText}>
              <strong>BizPilot · {currentRole.name}</strong>
              <small>{currentRole.persona}</small>
            </div>
          </div>

          <span className={css.aclPill}>
            <ShieldCheck size={12} aria-hidden />
            {currentRole.userGroup}
          </span>
        </div>

        <div className={css.headerRight}>
          <div className={css.mcpBar} aria-label={t("已授权 MCP 连接器", "Authorized MCP connectors")}>
            {MCP_SERVERS.filter(srv => currentRole.allowedServers.includes(srv.id)).map(srv => (
              <span
                key={srv.id}
                className={`${css.mcpChip} ${css.mcpAllowed}`}
                title={t(`当前角色已授权调用 ${srv.label}`, `Authorized: ${srv.label}`)}
              >
                <span className={css.dotOnline} aria-hidden />
                {srv.label}
              </span>
            ))}
          </div>
          <button type="button" className={css.resetBtn} onClick={handleResetDemo}>
            <RotateCcw size={13} aria-hidden />
            {t("重置演示", "Reset demo")}
          </button>
          <button
            type="button"
            className={css.copilotToggle}
            aria-expanded={copilotOpen}
            onClick={() => setCopilotOpen(v => !v)}
          >
            {copilotOpen ? <PanelRightClose size={14} aria-hidden /> : <PanelRightOpen size={14} aria-hidden />}
            {t("AI 副驾驶", "AI Copilot")}
          </button>
        </div>
      </header>

      {/* Main Split: Left Role Cockpit + Resizable Right AI Copilot */}
      <div className={css.split} ref={splitRef} style={dragging ? { userSelect: "none", cursor: "col-resize" } : undefined}>
        <main className={css.cockpit}>
          <div className={css.roleBanner}>
            <div className={css.roleBannerMeta}>
              <strong style={{ fontSize: 13.5 }}>{currentRole.persona}</strong>
              <span className={css.aclPill}>
                <ShieldCheck size={12} aria-hidden />
                {currentRole.userGroup}
              </span>
            </div>
            <span style={{ fontSize: 12, color: "#5d6a72" }}>{currentRole.summary}</span>
          </div>

          {/* KPI Strip */}
          <div className={css.kpiGrid}>
            {currentRole.kpis.map(kpi => (
              <div
                key={kpi.label}
                className={`${css.kpiCard} ${kpi.tone === "warn" ? css.kpi_warn : kpi.tone === "good" ? css.kpi_good : ""}`}
              >
                <span>{kpi.label}</span>
                <strong>{kpi.value}</strong>
                <small>{kpi.sub}</small>
              </div>
            ))}
          </div>

          {/* Dedicated Role Capability Stack: MCP / Sub-Agents / Skills */}
          <div>
            <div className={css.sectionHeader}>
              <h2>{t(`${currentRole.badge}专属能力栈`, `${currentRole.badge} Dedicated Stack`)}</h2>
              <small>{t("本子工作台独立挂载的 MCP、A2A 子 Agent 与可一键执行的 Skills", "Dedicated MCP servers, A2A sub-agents & runnable skills for this workspace")}</small>
            </div>
            <div className={css.capGrid}>
              <section className={css.capCard} aria-label={t("专属 MCP 连接器", "Dedicated MCP servers")}>
                <div className={css.capCardHead}>
                  <strong>
                    <Plug size={13} color="#16794b" aria-hidden />
                    {t("专属 MCP 连接器", "MCP Servers")}
                  </strong>
                  <small>{currentRole.mcpBindings.length} {t("个在线", "online")}</small>
                </div>
                <div className={css.capList}>
                  {currentRole.mcpBindings.map(mcp => (
                    <div key={mcp.name} className={css.capItem}>
                      <div className={css.capItemTop}>
                        <strong>{mcp.name}</strong>
                        <code>{mcp.latency}</code>
                      </div>
                      <small>{mcp.tools.join(" · ")}</small>
                    </div>
                  ))}
                </div>
              </section>

              <section className={css.capCard} aria-label={t("专属子 Agent", "Dedicated Sub-Agents")}>
                <div className={css.capCardHead}>
                  <strong>
                    <Cpu size={13} color="#1d57b8" aria-hidden />
                    {t("专属子 Agent (A2A)", "Sub-Agents (A2A)")}
                  </strong>
                  <small>{currentRole.subAgents.length} {t("个就绪", "ready")}</small>
                </div>
                <div className={css.capList}>
                  {currentRole.subAgents.map(agent => (
                    <div key={agent.id} className={css.capItem}>
                      <div className={css.capItemTop}>
                        <strong>{agent.name}</strong>
                        <code>{agent.protocol}</code>
                      </div>
                      <small>{agent.role}</small>
                    </div>
                  ))}
                </div>
              </section>

              <section className={css.capCard} aria-label={t("专属 Skills", "Dedicated Skills")}>
                <div className={css.capCardHead}>
                  <strong>
                    <Puzzle size={13} color="#ef5918" aria-hidden />
                    {t("专属 Skills（点击执行）", "Skills (Click to run)")}
                  </strong>
                  <small>{currentRole.skills.length} {t("个 SOP", "SOPs")}</small>
                </div>
                <div className={css.capList}>
                  {currentRole.skills.map(skill => {
                    const isAcl = skill.scenarioId.startsWith("acl_");
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        className={`${css.skillBtn} ${isAcl ? css.skillBtnAcl : ""}`}
                        onClick={() => runScenario(skill.prompt, skill.scenarioId)}
                      >
                        <div className={css.capItemTop}>
                          <strong>{skill.name}</strong>
                          <span className={css.skillSlug}>/{skill.slug}</span>
                        </div>
                        <small>{skill.description}</small>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>

          {/* Priority Alerts & Actions */}
          <div>
            <div className={css.sectionHeader}>
              <h2>
                <AlertTriangle size={15} color="#ef5918" aria-hidden />
                {t("AI 异常雷达与优先待办", "AI Exception Radar & Priority Queue")}
              </h2>
              <small>{t("点击即可唤醒右侧 AI 副驾驶并行跨系统处理", "Click to run cross-system AI workflow")}</small>
            </div>
            <div className={css.alertGrid}>
              {roleAlerts.map(alert => (
                <article key={alert.id} className={css.alertCard}>
                  <div className={css.alertTop}>
                    <span className={`${css.sevTag} ${css[`sev_${alert.severity}`]}`}>{alert.tag}</span>
                    <small style={{ color: "#707d85", fontSize: 11 }}>{alert.recordId}</small>
                  </div>
                  <h3>{alert.title}</h3>
                  <p>{alert.detail}</p>
                  <div className={css.alertFoot}>
                    <small>{alert.impact}</small>
                    <button
                      type="button"
                      className={css.aiTriggerBtn}
                      onClick={() => runScenario(`${alert.title}`, alert.scenarioId)}
                    >
                      <Sparkles size={13} aria-hidden />
                      {alert.actionLabel}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* Role-Scoped Business Table with ACL Field Masking */}
          <div>
            <div className={css.sectionHeader}>
              <h2>{t(`${currentRole.badge}实时业务台账`, `${currentRole.badge} Live Ledger`)}</h2>
              <small>{t("带锁字段受 ACL 权限策略保护，无权角色自动脱敏", "Locked fields are masked by role ACL")}</small>
            </div>
            <div className={css.tableCard}>
              <div className={css.tableWrap}>
                <table className={css.table}>
                  <thead>
                    <tr>
                      {roleColumns.map(col => (
                        <th key={col.key}>{col.label}</th>
                      ))}
                      <th>{t("状态", "Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roleRecords.map(rec => (
                      <tr key={rec.id}>
                        {roleColumns.map(col => {
                          const masked = col.maskedForRoles?.includes(role);
                          return (
                            <td key={col.key}>
                              {masked ? (
                                <span className={css.maskedCell}>
                                  <Lock size={11} aria-hidden />
                                  {col.maskedHint ?? t("ACL 已屏蔽", "ACL masked")}
                                </span>
                              ) : (
                                rec.fields[col.key] ?? "—"
                              )}
                            </td>
                          );
                        })}
                        <td>
                          <span className={`${css.statusPill} ${css[`tone_${rec.statusTone}`]}`}>
                            {rec.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </main>

        {/* Draggable Resizer + Right AI Copilot */}
        {copilotOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={t("拖动调节左右分栏宽度，双击恢复默认", "Drag to resize panels, double-click to reset")}
              aria-valuemin={MIN_COPILOT_WIDTH}
              aria-valuemax={MAX_COPILOT_WIDTH}
              aria-valuenow={copilotWidth}
              tabIndex={0}
              className={css.resizer}
              data-dragging={dragging}
              title={t("拖动调节宽度 · 双击恢复默认", "Drag to resize · Double-click to reset")}
              onPointerDown={handleResizeStart}
              onDoubleClick={() => {
                const containerWidth = splitRef.current?.clientWidth ?? 0;
                const reset = clampCopilotWidth(DEFAULT_COPILOT_WIDTH, containerWidth);
                setCopilotWidth(reset);
                persistWidth(reset);
              }}
              onKeyDown={event => {
                if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  adjustWidthByKey(24);
                } else if (event.key === "ArrowRight") {
                  event.preventDefault();
                  adjustWidthByKey(-24);
                }
              }}
            />
            <aside
              className={css.copilot}
              style={{ width: `${copilotWidth}px` }}
              aria-label={t("BizPilot AI 副驾驶", "BizPilot AI Copilot")}
            >
          <div className={css.copilotHeader}>
            <div className={css.copilotTitle}>
              <Bot size={18} color="#ef5918" aria-hidden />
              <div>
                <strong>{t("BizPilot AI 副驾驶", "BizPilot AI Copilot")}</strong>
                <small>{t("MCP 并行编排 · A2UI 动态单据 · ACL 权限护栏", "MCP Parallel · A2UI Forms · ACL Guard")}</small>
              </div>
            </div>
            <button
              type="button"
              className={css.copilotCloseBtn}
              title={t("收起 AI 副驾驶", "Collapse AI Copilot")}
              aria-label={t("收起 AI 副驾驶", "Collapse AI Copilot")}
              onClick={() => setCopilotOpen(false)}
            >
              <PanelRightClose size={15} aria-hidden />
            </button>
          </div>

          <div className={css.quickBar}>
            <span className={css.quickBarLabel}>{t("一键执行本岗位常用协同任务：", "Quick role workflows:")}</span>
            <div className={css.quickPills}>
              {roleQuickPrompts.map(qp => (
                <button
                  key={qp.id}
                  type="button"
                  className={`${css.quickPill} ${qp.kind === "acl_test" ? css.quickPillAcl : ""}`}
                  onClick={() => runScenario(qp.prompt, qp.scenarioId)}
                >
                  {qp.label}
                </button>
              ))}
            </div>
          </div>

          <div className={css.chatStream}>
            {roleMessages.map(msg => {
              if (msg.sender === "user") {
                return (
                  <div key={msg.id} className={css.msgUser}>
                    {msg.text}
                  </div>
                );
              }

              const form = msg.form;
              const values = form ? getValuesForForm(form) : undefined;
              const computed = form && values ? form.computedNote?.(values) : undefined;
              const effectiveRisk = computed?.requiresApproval ? "R3" : form?.risk ?? msg.riskLevel;

              return (
                <div key={msg.id} className={css.msgAssistant}>
                  <div className={css.msgMetaRow}>
                    <div className={css.badgeGroup}>
                      {msg.aclStatus === "ALLOW" && (
                        <span className={css.badgeAllow}>ACL ALLOW</span>
                      )}
                      {msg.aclStatus === "DENY" && (
                        <span className={css.badgeDeny}>403 ACL_DENIED</span>
                      )}
                      {effectiveRisk && (
                        <span className={css[`badgeRisk_${effectiveRisk}`]}>
                          {effectiveRisk === "R1"
                            ? t("R1 只读", "R1 Read")
                            : effectiveRisk === "R2"
                              ? t("R2 幂等写", "R2 Write")
                              : t("R3 高风险审批", "R3 Approval")}
                        </span>
                      )}
                    </div>
                    <span className={css.reqId}>
                      {msg.requestId ? `${msg.requestId} · ` : ""}
                      {msg.time}
                    </span>
                  </div>

                  {msg.traces && msg.traces.length > 0 && (
                    <details className={css.traceDetails} open={msg.aclStatus === "DENY"}>
                      <summary>
                        {t(
                          `Agent 执行轨迹（并行调用 ${msg.traces.length} 项 MCP / ACL 校验）`,
                          `Agent Trace (${msg.traces.length} MCP / ACL calls)`,
                        )}
                      </summary>
                      <div className={css.traceList}>
                        {msg.traces.map(step => (
                          <div key={step.id} className={css.traceRow}>
                            <div>
                              <span className={css.traceTool}>{step.tool}</span>
                              <div style={{ color: step.status === "denied" ? "#b42318" : "#5b6972" }}>
                                {step.summary}
                              </div>
                            </div>
                            <span className={css.traceMs}>{step.durationMs}ms</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  <p style={{ color: "#28333a", lineHeight: 1.6 }}>{msg.text}</p>

                  {msg.aclDeny && (
                    <div className={css.aclCard} role="alert">
                      <div className={css.aclCardTitle}>
                        <ShieldAlert size={15} aria-hidden />
                        <span>{msg.aclDeny.code} · {t("越权操作已阻断", "Unauthorized Access Blocked")}</span>
                      </div>
                      <div className={css.aclCardGrid}>
                        <div>{t("当前身份组：", "User group: ")}<code>{msg.aclDeny.userGroup}</code></div>
                        <div>{t("缺失权限域：", "Missing scope: ")}<code>{msg.aclDeny.requiredScope}</code></div>
                        <div>{t("被拦工具：", "Blocked tool: ")}<code>{msg.aclDeny.attemptedTool}</code></div>
                        <div>{msg.aclDeny.reason}</div>
                      </div>
                      <div className={css.aclSafeBox}>{msg.aclDeny.safeAlternative}</div>
                    </div>
                  )}

                  {form && values && (
                    <div className={css.a2uiCard}>
                      <div className={css.a2uiHead}>
                        <div>
                          <strong>{form.title}</strong>
                          <small>{form.subtitle}</small>
                        </div>
                        <span className={css[`badgeRisk_${effectiveRisk ?? form.risk}`]}>
                          {effectiveRisk ?? form.risk}
                        </span>
                      </div>

                      <div className={css.a2uiFields}>
                        {form.fields.map(field => (
                          <div key={field.key} className={css.a2uiField}>
                            <label htmlFor={`${form.formId}-${field.key}`}>{field.label}</label>
                            {field.type === "select" ? (
                              <select
                                id={`${form.formId}-${field.key}`}
                                value={values[field.key] ?? field.value}
                                disabled={form.status !== "draft"}
                                onChange={event => updateFormField(form, field.key, event.target.value)}
                              >
                                {(field.options ?? []).map(opt => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                id={`${form.formId}-${field.key}`}
                                type={field.type}
                                min={field.min}
                                max={field.max}
                                readOnly={field.readOnly || form.status !== "draft"}
                                value={values[field.key] ?? field.value}
                                onChange={event => updateFormField(form, field.key, event.target.value)}
                              />
                            )}
                          </div>
                        ))}
                      </div>

                      {computed && (
                        <div className={`${css.computedBanner} ${css[`computed_${computed.tone}`]}`}>
                          <strong>{computed.headline}</strong>
                          <span>{computed.detail}</span>
                        </div>
                      )}

                      {form.status === "pending_approval" && (
                        <div className={css.pendingApprovalBox}>
                          <span>
                            {t(
                              "已挂起 R3 高风险审批：等待主管二次确认后写入业务系统。",
                              "Paused for R3 Director approval before writing to ERP.",
                            )}
                          </span>
                          <button
                            type="button"
                            className={css.approveBtn}
                            onClick={() => handleApproveR3(msg.id, form)}
                          >
                            {t("模拟主管批准生效", "Approve as Director")}
                          </button>
                        </div>
                      )}

                      <div className={css.a2uiFooter}>
                        <span className={css.idempKey}>idempotency_key: {form.idempotencyKey}</span>
                        {form.status === "draft" && (
                          <button
                            type="button"
                            className={css.submitBtn}
                            onClick={() => handleFormSubmit(msg.id, form)}
                          >
                            {computed?.requiresApproval
                              ? t("提交并挂起 R3 审批", "Submit for R3 Approval")
                              : form.submitLabel}
                          </button>
                        )}
                        {form.status === "submitted" && (
                          <span className={css.submittedBadge}>
                            <CheckCircle2 size={13} aria-hidden />
                            {form.approvedBy
                              ? `${form.approvedBy} · ${t("已写入台账", "Synced")}`
                              : t(`已提交并回写台账 (${form.submittedAt})`, `Synced (${form.submittedAt})`)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className={css.composer}>
            <textarea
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
                `以「${currentRole.name}」身份下达指令（例如：查底价测试越权，或核算报价/补货）…`,
                `Ask BizPilot as ${currentRole.name} (e.g., check factory cost to test ACL, or draft quote)…`,
              )}
              aria-label={t("BizPilot AI 副驾驶输入框", "BizPilot AI Copilot input")}
            />
            <button type="button" className={css.sendBtn} disabled={!draft.trim()} onClick={handleSend}>
              <Send size={14} aria-hidden />
              {t("执行", "Run")}
            </button>
          </div>
            </aside>
          </>
        )}
      </div>
    </section>
  );
}
