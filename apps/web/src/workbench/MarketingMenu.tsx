"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronRight } from "lucide-react";
import { marketingModule, marketingPages, type MarketingPage, type View } from "./navigation";
import css from "./MarketingMenu.module.css";

export function MarketingMenu({ en, view, go }: { en: boolean; view: View; go(view: MarketingPage): void }) {
  const active = marketingPages.some(page => page.id === view);
  const [open, setOpen] = useState(active);
  const trigger = useRef<HTMLButtonElement>(null);
  const branch = useRef<HTMLDivElement>(null);
  const id = useId();
  const label = en ? marketingModule.en : marketingModule.name;
  const Icon = marketingModule.icon;
  useEffect(() => { setOpen(active); }, [active, view]);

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

  return <div className={css.menu} onKeyDown={onKeyDown}>
    <button type="button" ref={trigger} data-module={marketingModule.id}
      aria-expanded={open} aria-controls={id} data-active={active && !open}
      onClick={() => setOpen(value => !value)}>
      <Icon aria-hidden/>{label}<ChevronRight className="av-disclosure" aria-hidden/>
    </button>
    <div className={css.branch} id={id} ref={branch} role="group" aria-label={label} hidden={!open}>
      {marketingPages.map(page =>
        <button key={page.id} type="button" data-submodule={page.id}
          aria-current={view === page.id ? "page" : undefined} onClick={() => go(page.id)}>
          <page.icon aria-hidden/>{en ? page.en : page.name}
        </button>)}
    </div>
  </div>;
}
