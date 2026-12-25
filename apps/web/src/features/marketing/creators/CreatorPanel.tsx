import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PanelRight, X } from "lucide-react";
import { Drawer as Modal } from "../MediaPreview";
import type { Translate } from "../types";
import media from "../media.module.css";
import ui from "./creators.module.css";
import css from "./panel.module.css";

type Side = {
  host: HTMLDivElement | null;
  owner: string;
  expanded: boolean;
  show: (id: string) => void;
  dismiss: (id: string) => void;
  clear: () => void;
};
const Panel = createContext<Side | null>(null);

// A single panel belongs to the active control. Folding it preserves the child
// tree (including an unconfirmed drag). Opening a different tool releases it.
export function usePanelValue<T>(initial: T, key?: string): [T, (value: T) => void] {
  const panel = useContext(Panel);
  const id = useId();
  const owner = key ?? id;
  const [value, setValue] = useState(initial);
  const dismiss = panel?.dismiss;
  useEffect(() => () => dismiss?.(owner), [owner, dismiss]);
  return [panel && panel.owner !== owner ? initial : value, next => {
    setValue(next);
    if (next === initial) panel?.dismiss(owner);
    else panel?.show(owner);
  }];
}

export function Drawer(props: ComponentProps<typeof Modal>) {
  const panel = useContext(Panel);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (panel && !panel.expanded) dialog.current?.querySelectorAll("video").forEach(v => v.pause());
  }, [panel?.expanded]);
  if (!panel) return <Modal {...props} />;
  if (!panel.host) return null;
  const { title, close, actions, children, t } = props;
  return createPortal(<dialog ref={dialog} open={panel.expanded} className={css.detail} aria-label={title}>
    <div className={media.panel}>
      <header><h2>{title}</h2>
        <button type="button" className={media.dismiss} aria-label={t("关闭", "Close")} onClick={close}>
          <X size={17} aria-hidden />
        </button>
      </header>
      <div className={media.body}>{children}</div>
      {actions && <footer>{actions}</footer>}
    </div>
  </dialog>, panel.host);
}

export function CreatorPanel({ t, toolbar, children, scrollRef }: {
  t: Translate; toolbar?: HTMLElement | null; children: ReactNode;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}) {
  const id = useId();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [side, setSide] = useState({ owner: "", expanded: false });
  const show = useCallback((owner: string) => setSide({ owner, expanded: true }), []);
  const dismiss = useCallback((owner: string) => setSide(s => s.owner === owner ? { owner: "", expanded: false } : s), []);
  const clear = useCallback(() => setSide(s => s.owner ? { owner: "", expanded: false } : s), []);
  const label = side.expanded ? t("收起右侧栏", "Collapse right panel") : t("展开右侧栏", "Expand right panel");
  const toggle = () => {
    if (!side.owner) show("product");
    else setSide(s => ({ ...s, expanded: !s.expanded }));
  };
  useEffect(() => {
    if (!side.expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog:modal")) {
        setSide(s => ({ ...s, expanded: false }));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [side.expanded]);
  const control = <button type="button" className={"av-icon " + css.toggle} aria-controls={id}
    title={label} aria-label={label} aria-expanded={side.expanded} onClick={toggle}><PanelRight size={16}/></button>;
  return <Panel.Provider value={{ host, ...side, show, dismiss, clear }}>
    <div className={css.frame}>
      {toolbar ? createPortal(control, toolbar) : <div className={css.fallback}>{control}</div>}
      <div className={css.layout}>
        <div className={ui.root + " " + css.main} ref={scrollRef}>{children}</div>
        <div id={id} className={ui.root + " " + css.slot} ref={setHost} hidden={!side.expanded} />
      </div>
    </div>
  </Panel.Provider>;
}

export function useProductPanel() {
  const panel = useContext(Panel);
  return {
    clear: panel?.clear,
    active: panel?.owner === "product",
    show: () => panel?.show("product"),
    close: () => panel?.dismiss("product"),
  };
}
