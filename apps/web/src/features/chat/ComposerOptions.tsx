"use client";

import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bot, Check, ChevronDown, Hand, ShieldAlert, Settings2, Sparkles, Zap } from "lucide-react";
import { matchesModelRoute, MODEL_ROUTES, ROUTE_MODELS, type ModelRoute } from "@datafoundry/contracts";
import { useLocale } from "../../i18n/locale-context";
import { useDataTaskIdentity } from "../../workbench/identity";
import { isModelProfileUsable, normalizeLlmSettings, type WorkspaceConfigItem } from "../../workbench/workspace-state";
import type { GeneralOptions } from "./general-chat";
import styles from "./ComposerOptions.module.css";

type Effort = NonNullable<GeneralOptions["reasoningEffort"]>;
type Permission = "ask" | "auto" | "full";
type Action = "attachment" | "download" | "link" | "full";
type Prompt = { title: string; detail: string; confirm: string; resolve(ok: boolean): void };

export function needsApproval(permission: Permission, action: Action) {
  if (action === "full") return true;
  return permission === "ask" || (permission === "auto" && action !== "attachment");
}

function OptionsMenu({ label, button, children, disabled = false, accent = false }: {
  label: string; button: ReactNode; children(close: () => void): ReactNode; disabled?: boolean; accent?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current!;
    const list = menu.current!;
    const fit = () => {
      const rect = anchor.getBoundingClientRect();
      if (!rect.width || disabled) { setOpen(false); return; }
      const above = rect.top - 50;
      const below = window.innerHeight - rect.bottom - 18;
      const up = below < list.scrollHeight && above > below;
      list.style.maxHeight = Math.max(112, up ? above : below) + "px";
      list.style.left = Math.max(10, Math.min(window.innerWidth - list.offsetWidth - 10,
        rect.left + rect.width / 2 - list.offsetWidth / 2)) + "px";
      list.style.top = (up ? rect.top - list.offsetHeight - 7 : rect.bottom + 7) + "px";
    };
    const dismiss = (e: Event) => {
      if (!anchor.contains(e.target as Node) && !list.contains(e.target as Node)) setOpen(false);
    };
    const press = (e: KeyboardEvent) => {
      if (e.key === "Escape") { close(); e.preventDefault(); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        const i = buttons.findIndex(node => node === document.activeElement);
        e.preventDefault();
        buttons[(i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(list);
    observer.observe(anchor);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", press);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", press);
      window.removeEventListener("resize", fit);
    };
  }, [open, disabled]);
  return <>
    <button type="button" className={styles.trigger} data-accent={accent} aria-label={label} title={label}
      aria-expanded={open} disabled={disabled} ref={trigger} onClick={() => setOpen(!open)}>
      {button}<ChevronDown size={13}/>
    </button>
    {open && createPortal(<div className={styles.menu} role="group" aria-label={label} ref={menu}>
      {children(close)}
    </div>, document.body)}
  </>;
}

function Confirm({ prompt, finish }: { prompt: Prompt; finish(value: boolean): void }) {
  const { locale } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={styles.confirm} aria-labelledby="av-approve-title"
    onCancel={event => { event.preventDefault(); finish(false); }}>
    <h3 id="av-approve-title">{prompt.title}</h3>
    <p>{prompt.detail}</p>
    <footer>
      <button type="button" onClick={() => finish(false)}>{locale === "en" ? "Cancel" : "取消"}</button>
      <button type="button" onClick={() => finish(true)}>{prompt.confirm}</button>
    </footer>
  </dialog>;
}

export function useApprovals(thread: string, visible: boolean) {
  const { locale } = useLocale();
  const t = (zh: string, en: string) => locale === "en" ? en : zh;
  const [selection, setSelection] = useState<{thread: string; mode: Permission}>();
  const permission = selection?.thread === thread ? selection.mode : "ask";
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [info, setInfo] = useState(false);
  const active = useRef<Prompt | null>(null);
  const finish = (value: boolean) => {
    active.current?.resolve(value);
    active.current = null;
    setPrompt(null);
  };
  useEffect(() => {
    setSelection(undefined);
    setPrompt(null);
    return () => { active.current?.resolve(false); active.current = null; };
  }, [thread, visible]);
  const scope = t("仅限本次对话中你选中的图片、你点击的外部链接和文件导出。不会授予读取其他本机文件或后台联网的权限。",
    "Only applies to selected images, links you click and exports in this chat. No access to other files or background web browsing.");
  const approve = (action: Action, detail: string) => {
    if (!needsApproval(permission, action)) return Promise.resolve(true);
    if (!visible || active.current) return Promise.resolve(false);
    const title = {
      attachment: t("允许发送这张图片？","Send this image?"), link: t("允许打开外部链接？","Open external link?"),
      download: t("允许将对话保存为文件？","Export this conversation?"), full: t("开启完全访问权限？","Enable full access?")
    }[action];
    return new Promise<boolean>(resolve => {
      const value = {title, detail, resolve, confirm: action === "full" ? t("确认开启","Enable") : t("允许本次","Allow once")};
      active.current = value;
      setPrompt(value);
    });
  };
  const choices = [
    ["ask", Hand, t("请求批准","Ask for approval"), t("发送图片、打开外链和导出文件前始终询问","Ask before sending images, opening links or exporting files")],
    ["auto", Bot, t("帮我批准","Auto-approve"), t("允许发送选定图片，打开外链和导出文件时询问","Allow selected images, ask for links and exports")],
    ["full", ShieldAlert, t("完全访问权限","Full access"), t("本次对话内允许以上操作，不再逐次询问","Allow these actions without further prompts in this chat")],
  ] as const;
  const [, Icon, name] = choices.find(c => c[0] === permission)!;
  const control = <>
    <OptionsMenu key={thread + String(visible)} label={t("操作审批","Approvals")} accent={permission === "full"} button={<><Icon size={16}/><span>{name}</span></>}>
      {close => <>
        <div className={styles.caption}>{t("如何批准 AgentVerse 操作？","Approve AgentVerse actions")}
          <button type="button" aria-expanded={info} onClick={() => setInfo(v => !v)}>{t("了解更多","Details")}</button>
        </div>
        {info && <p className={styles.help}>{scope}</p>}
        {choices.map(([mode, Glyph, title, text]) =>
          <button type="button" key={mode} className={styles.row} aria-pressed={mode === permission} onClick={async () => {
            close();
            if (mode === permission) return;
            if (mode !== "full" || await approve("full", scope)) setSelection({thread,mode});
          }}>
            <Glyph size={18}/><span><b>{title}</b><small>{text}</small></span>{mode === permission && <Check size={16}/>}
          </button>)}
      </>}
    </OptionsMenu>
    {prompt && <Confirm prompt={prompt} finish={finish}/>}
  </>;
  return { control, approve };
}

function modelKey(m: WorkspaceConfigItem) {
  return (normalizeLlmSettings(m.settings).modelName || m.name).toLowerCase().replace(/^deepseek-ai\//, "");
}
export function isFlash(m: WorkspaceConfigItem) {
  return /^(deepseek-flash|deepseek[- ]v4\.1[- ]flash(?:-1017)?)$/.test(modelKey(m));
}

// Persist the tier independently of a mutable profile ID. "standard" keeps the
// existing free GLM choice even when the user has also added a billing account.
const choiceKeys: Record<ModelRoute, string> = {
  advanced: "advanced:ark", standard: "standard:glm-4.7-flash",
  "standard-qwen": "standard:qwen3.7-plus", fast: "fast:deepseek"
};

function profileRoute(item: WorkspaceConfigItem) {
  const { baseUrl, modelName } = normalizeLlmSettings(item.settings);
  const server = item.id === "server-default" && item.builtin;
  // The server profile hides its URL in the UI. The API validates the actual host.
  return MODEL_ROUTES.find(route => matchesModelRoute(route, modelName,
    server && (!baseUrl || baseUrl === "server") ? ROUTE_MODELS[route].baseUrl : baseUrl));
}

export function useChatModel(models: WorkspaceConfigItem[], modelId: string | null | undefined,
  loading: boolean, configure: () => void, visible: boolean) {
  const { locale } = useLocale();
  const { scopeKey } = useDataTaskIdentity();
  const t = (zh: string, en: string) => locale === "en" ? en : zh;
  const key = "agentverse:chat-model:" + scopeKey;
  const [choice, setChoice] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(key);
      // Restore the tier only. A connected Lite profile is still required.
      return saved === "advanced:ark-seed-2.2-turbo" ? choiceKeys.advanced : saved || "";
    } catch { return ""; }
  });
  const [more, setMore] = useState(false);
  const [effort, setEffort] = useState<Effort>(() => {
    try {
      const value = localStorage.getItem(key + ":effort");
      return value === "high" || value === "max" ? value : "off";
    } catch { return "off"; }
  });
  const routes = models.map(item => ({ item, route: profileRoute(item) }));
  function ready(route: ModelRoute) {
    const candidates = routes.filter(p => p.route === route && !p.item.settings?.fallbackProfileId &&
      isModelProfileUsable(p.item));
    return (candidates.find(p => p.item.enabled) ?? candidates[0])?.item;
  }
  const savedRoute = MODEL_ROUTES.find(route => choiceKeys[route] === choice);
  const current = choice ? models.find(m => m.id === choice) :
    ready("fast") ?? models.find(m => m.id === modelId) ?? models[0];
  const route = savedRoute ?? (current && profileRoute(current));
  const model = route ? ready(route) : current;
  const isFast = route === "fast";
  const isStandard = route === "standard" || route === "standard-qwen";
  const standard = route === "standard-qwen" ? "standard-qwen" : "standard";
  const standardLabel = t("标准模式","Standard");
  const advancedLabel = t("高级模式","Advanced");
  const name = isFast ? t("快速模式","Fast") :
    isStandard ? standardLabel + " · " + (standard === "standard" ? t("智谱", "GLM") : t("千问", "Qwen")) :
    route === "advanced" ? advancedLabel + t(" · 豆包", " · Doubao") :
    model?.name || (loading ? "…" : t("配置模型","Configure model"));
  const available = ["off", "high", "max"] as const;
  const labels = {off:t("关闭","Off"),high:t("高","High"),max:t("最高","Max")};
  const select = (id: string) => {
    setChoice(id);
    try { localStorage.setItem(key, id); } catch { /* In-memory selection is enough. */ }
  };
  const selectTier = (route: ModelRoute) => {
    select(choiceKeys[route]);
    if (!ready(route)) configure();
  };
  const hint = (route: ModelRoute) => ready(route) ? "" : routes.some(p => p.route === route && !p.item.settings?.fallbackProfileId)
    ? t(" · 测试连接"," · Test connection") : t(" · 前往配置"," · Set up");
  const options: GeneralOptions = { ...(route && { modelRoute: route }), ...(isFast && { reasoningEffort: effort }) };
  const others = routes.filter(p => !p.route).map(p => p.item);
  const control = <OptionsMenu key={String(visible)} label={t("选择模型","Select model")} button={<>
    {isFast ? <Zap size={15}/> : route === "advanced" ? <Sparkles size={15}/> : <Bot size={15}/>}
    <span>{name}{isFast && effort !== "off" && " · " + labels[effort]}</span>
  </>}>
    {close => <>
      <div className={styles.caption}>{t("选择模型","Choose a model")}</div>
      <button className={styles.row} type="button" aria-pressed={route === "advanced"}
        onClick={() => { close(); selectTier("advanced"); }}>
        <Sparkles size={18}/><span><b>{advancedLabel}</b>
          <small>{t("火山方舟 · 豆包 Seed 2.1 Lite · 按量计费","Ark · Doubao Seed 2.1 Lite · Metered")}{hint("advanced")}</small>
        </span>{route === "advanced" && <Check size={16}/>}
      </button>
      <button className={styles.row} type="button" aria-pressed={isStandard}
        onClick={() => { close(); selectTier(standard); }}>
        <Bot size={18}/><span><b>{standardLabel}</b>
          <small>{standard === "standard" ? t("智谱 GLM-4.7-Flash · 免费","GLM-4.7-Flash · Free")
            : t("千问 3.7 Plus · 按量计费","Qwen 3.7 Plus · Metered")}{hint(standard)}</small>
        </span>{isStandard && <Check size={16}/>}
      </button>
      <div className={styles.choices} role="group" aria-label={t("标准模式供应商","Standard provider")}>
        <button type="button" aria-pressed={route === "standard"} onClick={() => { close(); selectTier("standard"); }}>
          {t("智谱 · 免费","GLM · Free")}
        </button>
        <button type="button" aria-pressed={route === "standard-qwen"} onClick={() => { close(); selectTier("standard-qwen"); }}>
          {t("千问 · 按量计费","Qwen · Metered")}
        </button>
      </div>
      <button className={styles.row} type="button" aria-pressed={isFast}
        onClick={() => { close(); selectTier("fast"); }}>
        <Zap size={18}/><span><b>{t("快速模式","Fast")}</b>
        <small>DeepSeek V4.1 Flash{ready("fast") ? t(" · 支持图片"," · Vision") : hint("fast")}</small></span>
        {isFast && <Check size={16}/>}
      </button>
      {isFast && <div className={styles.section}>
        <div className={styles.caption}>{t("思考强度","Thinking effort")}</div>
        <div className={styles.choices}>{available.map(level => <button key={level} type="button"
          aria-pressed={level === effort} onClick={() => {
            setEffort(level);
            try { localStorage.setItem(key + ":effort", level); } catch { /* In-memory only. */ }
            close();}}>
          {labels[level]}
        </button>)}</div>
      </div>}
      <div className={styles.section}>
        {others.length > 0 && <button className={styles.row} type="button" aria-expanded={more}
          onClick={() => setMore(!more)}><Bot size={16}/><span>{t("其他模型","Other models")}</span><ChevronDown size={14}/></button>}
        {more && others.map(m => <button className={styles.row} type="button" key={m.id}
          onClick={() => {select(m.id);close();}}><span>{m.name}</span>{m === model && <Check size={14}/>}</button>)}
        <button className={styles.row} type="button" onClick={() => { close(); configure(); }}><Settings2 size={16}/>{t("模型设置","Model settings")}</button>
      </div>
    </>}
  </OptionsMenu>;
  return { control, model, options, canAttach: isFast && Boolean(model) };
}
