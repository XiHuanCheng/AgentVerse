"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronRight } from "lucide-react";
import { bizpilotModule, bizpilotPages, type BizPilotPage, type View } from "./navigation";
import css from "./MarketingMenu.module.css";

export function BizPilotMenu({ en, view, go }: { en: boolean; view: View; go(view: BizPilotPage): void }) {
  const active = view === "bizpilot" || bizpilotPages.some(page => page.id === view);
  const [open, setOpen] = useState(active);
  const trigger = useRef<HTMLButtonElement>(null);
  const branch = useRef<HTMLDivElement>(null);
  const id = useId();
  const label = en ? bizpilotModule.en : bizpilotModule.name;
  const Icon = bizpilotModule.icon;
  useEffect(() => {
    if (active) setOpen(true);
  }, [active, view]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || !trigger.current || !branch.current) return;
    if (event.key === "ArrowRight" && !open) {
      setOpen(true);
    } else if (open && (event.key === "Escape" || event.key === "ArrowLeft")) {
      setOpen(false);
      trigger.current.focus();
    } else if (open && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const items = [trigger.current, ...branch.current.querySelectorAll("button")];
      const next = items.indexOf(event.target as HTMLButtonElement) + (event.key === "ArrowUp" ? -1 : 1);
      items[next]?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div className={css.menu} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={trigger}
        data-module={bizpilotModule.id}
        aria-expanded={open}
        aria-controls={id}
        data-active={active && !open}
        onClick={() => setOpen(value => !value)}
      >
        <Icon aria-hidden />
        {label}
        <ChevronRight className="av-disclosure" aria-hidden />
      </button>
      <div className={css.branch} id={id} ref={branch} role="group" aria-label={label} hidden={!open}>
        {bizpilotPages.map(page => (
          <button
            key={page.id}
            type="button"
            data-submodule={page.id}
            aria-current={view === page.id || (view === "bizpilot" && page.id === "bizpilot-sales") ? "page" : undefined}
            onClick={() => go(page.id)}
          >
            <page.icon aria-hidden />
            {en ? page.en : page.name}
          </button>
        ))}
      </div>
    </div>
  );
}
