"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

// Position a fixed menu beside its trigger, including inside a scrolling sidebar.
export function usePopupMenu(align: "left" | "right") {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [start, setStart] = useState<"current" | "last" | null>(null);
  const close = () => {
    setStart(null);
    trigger.current?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    if (!start) return;
    const anchor = trigger.current!;
    const list = menu.current!;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      if (anchor.closest("[hidden]") || rect.bottom < 0 || rect.top > window.innerHeight) {
        setStart(null);
        return;
      }
      const above = rect.top - 14;
      const below = window.innerHeight - rect.bottom - 14;
      const up = below < list.scrollHeight + 2 && above > below;
      const left = align === "right" ? rect.right - list.offsetWidth : rect.left;
      list.style.maxHeight = Math.max(0, Math.min(320, up ? above : below)) + "px";
      list.style.left = Math.max(8, Math.min(left, window.innerWidth - list.offsetWidth - 8)) + "px";
      list.style.top = (up ? rect.top - list.offsetHeight - 6 : rect.bottom + 6) + "px";
    };
    const dismiss = (event: Event) => {
      if (!anchor.contains(event.target as Node) && !list.contains(event.target as Node)) setStart(null);
    };
    position();
    const items = list.querySelectorAll<HTMLButtonElement>("button:not([disabled])");
    const checked = list.querySelector<HTMLButtonElement>("button:not([disabled])[aria-checked=true]");
    (start === "last" ? items[items.length - 1] : checked ?? items[0])?.focus();
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    observer.observe(list);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [align, start]);

  return {
    open: start !== null, close,
    triggerProps: {
      ref: trigger, "aria-haspopup": "menu", "aria-expanded": !!start, "aria-controls": start ? id : undefined,
      onClick: () => setStart(start ? null : "current"),
      onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        setStart(event.key === "ArrowUp" ? "last" : "current");
      },
    } as const,
    menuProps: {
      id, ref: menu, role: "menu",
      onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        if (event.key === "Escape" || event.key === "Tab") { close(); return; }
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
        const i = items.findIndex(button => button === document.activeElement);
        const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[event.key];
        if (next === undefined || !items.length) return;
        event.preventDefault();
        items[(next + items.length) % items.length]?.focus();
      },
    },
  };
}
