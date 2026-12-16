"use client";
import { useEffect } from "react";
import { useReportWebVitals } from "next/web-vitals";
import { usePathname } from "next/navigation";
/** Share of page views that send speed readings (same as VITALS_SAMPLE in src/lib/release.ts). */
const VITALS_SAMPLE = 0.25;

// Phase 13: sends anonymous page-speed readings (1 in 4 page views) and script errors (at most 5 per page view) to
// /api/monitor, for Admin → Release. Nothing about the member is sent: the server keeps only the page pattern.

const send = (data: Record<string, unknown>) => {
  try {
    const body = JSON.stringify({ ...data, p: location.pathname, d: innerWidth >= 1024 ? "desktop" : "mobile" });
    if (!navigator.sendBeacon?.("/api/monitor", body)) fetch("/api/monitor", { method: "POST", body, keepalive: true }).catch(() => {});
  } catch { /* never break the page for a report */ }
};

/**
 * Phones only, once per page per visit: if something on the page is wider than the screen, report which element (tag,
 * id and first classes, never any words from the page). Such content is cut off by the page's clip (globals.css), but
 * it would mean a layout mistake, and in Firefox it used to push the bottom bar off the screen. Shows up in
 * Admin → Release as an error "Page wider than phone".
 */
function checkWidth() {
  try {
    if (innerWidth >= 768) return;
    const key = `flWide:${location.pathname}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    const W = document.documentElement.clientWidth;
    const found: string[] = [];
    const walk = (el: Element) => {
      for (const c of el.children) {
        if (found.length >= 2) return;
        const r = c.getBoundingClientRect();
        if (!r.width && !r.height && !c.children.length) continue;
        const cs = getComputedStyle(c);
        if (cs.display === "none" || cs.position === "fixed") continue;
        if (r.width && r.right > W + 1) {
          const cls = typeof c.className === "string" ? c.className.split(/\s+/).filter(Boolean).slice(0, 4).join(".") : "";
          found.push(`${c.tagName.toLowerCase()}${c.id ? `#${c.id}` : ""}${cls ? `.${cls}` : ""} ends at ${Math.round(r.right)}px of ${W}px`);
          continue;
        }
        if (cs.overflowX !== "visible") continue; // a scroller or a clip keeps its own content in
        walk(c);
      }
    };
    walk(document.body);
    if (found.length) send({ t: "error", m: `Page wider than phone: ${found.join(" | ")}`.slice(0, 300) });
  } catch { /* never break the page for a report */ }
}

let sampled: boolean | null = null;
let sentErrors = 0;

export function SiteMonitor() {
  useReportWebVitals((m) => {
    if (sampled === null) sampled = Math.random() < VITALS_SAMPLE;
    if (sampled) send({ t: "vital", n: m.name, v: Math.round(m.name === "CLS" ? m.value * 1000 : m.value) / (m.name === "CLS" ? 1000 : 1) });
  });
  useEffect(() => {
    const report = (msg: unknown) => { if (sentErrors++ < 5) send({ t: "error", m: String(msg ?? "unknown").slice(0, 300) }); };
    const onError = (e: ErrorEvent) => { if (e.message && !/ResizeObserver loop|Script error\.?$/.test(e.message)) report(e.message); };
    const onReject = (e: PromiseRejectionEvent) => report(e.reason instanceof Error ? `${e.reason.name}: ${e.reason.message}` : `Unhandled: ${String(e.reason)}`);
    addEventListener("error", onError);
    addEventListener("unhandledrejection", onReject);
    return () => { removeEventListener("error", onError); removeEventListener("unhandledrejection", onReject); };
  }, []);
  const pathname = usePathname();
  useEffect(() => {
    // After the page has settled (pictures in, fonts swapped), when the phone is idle.
    const late = window.setTimeout(() => ("requestIdleCallback" in window ? window.requestIdleCallback(checkWidth, { timeout: 5000 }) : checkWidth()), 4000);
    return () => window.clearTimeout(late);
  }, [pathname]);
  return null;
}

/** For error screens: report the error that the screen is showing. */
export function reportError(err: unknown) {
  if (sentErrors++ < 5) send({ t: "error", m: (err instanceof Error ? `${err.name}: ${err.message}${where(err)}` : String(err)).slice(0, 300) });
}

/**
 * Where in the site's code the error happened (the first line of its trace: file and line), so an error that can't be
 * repeated on a test copy can still be found (16 Dec 2026, "reading 'map'" on /account/consent). No member data is in it.
 */
function where(err: Error): string {
  const line = (err.stack ?? "").split("\n").map((l) => l.trim()).find((l) => /^at |@/.test(l));
  if (!line) return "";
  const at = line.replace(/^at /, "").replace(/https?:\/\/[^/\s)]+/g, "").replace(/\?[^:\s)]*/g, "");
  return ` @ ${at}`.slice(0, 120);
}
