"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Shared behaviour for the phone menu and the Create sheet:
 * - the page behind does not scroll while it is open (also on iPhone Safari, which ignores overflow: hidden on its own),
 *   and keeps its place when it closes;
 * - the page behind is hidden from screen readers and can't be reached with the keyboard while it is open (inert);
 * - Escape and the phone's back button close it (back does not leave the page);
 * - keyboard focus stays inside while open and goes back to the button that opened it;
 * - tapping a link closes it first, then opens the page (so Back from that page does not land on a closed menu).
 * `key` marks the extra history entry this dialog adds.
 */
export function useDialog({ open, setOpen, panel, key }: { open: boolean; setOpen: (v: boolean) => void; panel: React.RefObject<HTMLElement | null>; key: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const pending = useRef<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  // A page change from anywhere closes it.
  useEffect(() => { setOpen(false); }, [pathname, setOpen]);

  const close = useCallback(() => {
    if (typeof window !== "undefined" && window.history.state?.[key]) window.history.back(); // the popstate below closes it
    else setOpen(false);
  }, [key, setOpen]);

  /** Close, then go to `href`. */
  const go = useCallback((href: string) => {
    if (window.history.state?.[key]) { pending.current = href; window.history.back(); }
    else { setOpen(false); router.push(href); }
  }, [key, router, setOpen]);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement as HTMLElement | null;
    // Scroll lock: pin the page where it is. Restored (with its scroll place) on close.
    const body = document.body, html = document.documentElement;
    const y = window.scrollY;
    const saved = { body: body.getAttribute("style"), html: html.style.overflow };
    Object.assign(body.style, { position: "fixed", top: `-${y}px`, left: "0", right: "0", width: "100%", overflow: "hidden" });
    html.style.overflow = "hidden";
    // Everything else on the page is set aside while the dialog is open.
    const root = panel.current?.closest<HTMLElement>("[role='dialog']") ?? panel.current;
    const asleep = root ? [...body.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.contains(root) && !c.inert && c.tagName !== "SCRIPT") : [];
    asleep.forEach((c) => { c.inert = true; });
    const state = window.history.state ?? {};
    if (!state[key]) window.history.pushState({ ...state, [key]: true }, "", window.location.href);
    const onPop = () => {
      setOpen(false);
      const to = pending.current;
      pending.current = null;
      if (to) setTimeout(() => router.push(to), 0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (e.defaultPrevented) return; e.preventDefault(); close(); return; } // e.g. the menu search box cleared its words first
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey);
    const t = window.setTimeout(() => panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true }), 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
      asleep.forEach((c) => { c.inert = false; });
      if (saved.body === null) body.removeAttribute("style"); else body.setAttribute("style", saved.body);
      html.style.overflow = saved.html;
      window.scrollTo({ top: y, left: 0, behavior: "instant" });
      opener.current?.focus?.({ preventScroll: true });
    };
  }, [open, key, close, panel, router, setOpen]);

  /** onClick for links inside: plain taps close first, then navigate. New-tab and modified clicks are left alone. */
  const linkClick = useCallback((href: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(href);
  }, [go]);

  return { close, go, linkClick };
}
