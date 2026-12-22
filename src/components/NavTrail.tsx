"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const KEY = "fl:trail";

/** True until the member moves to another page inside the site (the first page of this load). */
let firstPage = true;
/** This load came from outside the site (a shared link, another app, the address bar): no list to go back to. */
const cameFromOutside = () => {
  const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "navigate" && !document.referrer.startsWith(window.location.origin);
};

/** The page this tab showed just before the current one (same site, this visit), or null. */
export function previousPage(): string | null {
  try {
    if (firstPage && cameFromOutside()) return null;
    const t = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { prev?: string; last?: string } | null;
    if (!t?.last) return null;
    // The page's own effects can run before NavTrail has recorded this page: then `last` is still the page before.
    return t.last === window.location.pathname + window.location.search ? t.prev ?? null : t.last;
  } catch {
    return null;
  }
}

/**
 * Remembers the page before this one in the tab (sessionStorage, this visit only), so a "Back to Friends" link can tell
 * whether pressing it should simply go back (instant, keeps the list's place) or open the list fresh.
 */
export function NavTrail() {
  const pathname = usePathname();
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (seen.current && seen.current !== pathname) firstPage = false;
    seen.current = pathname;
    const here = window.location.pathname + window.location.search;
    try {
      const t = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { prev?: string; last?: string } | null;
      if (t?.last === here) return;
      const fresh = firstPage && cameFromOutside();
      sessionStorage.setItem(KEY, JSON.stringify({ prev: fresh ? null : t?.last ?? null, last: here }));
    } catch {
      // Private mode or storage full: the link simply opens the list.
    }
  }, [pathname]);
  return null;
}
