"use client";
import { useSyncExternalStore } from "react";
import { readSaved, readTag, referrerIn, type SavedReferrer } from "@/lib/property-referral";

// Whose property link this visitor opened. Kept on this device only (no cookie) for 30 days, shown on every real estate
// page and form, and removable with one tap. It is sent only with a property request or question. The newest link wins.

const KEY = "flameph-property-referrer";
let current: SavedReferrer | null = null;
let started = false;
const listeners = new Set<() => void>();
const set = (v: SavedReferrer | null) => {
  current = v;
  try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch { /* private window: kept until the page closes */ }
  listeners.forEach((f) => f());
};

async function look(search: string) {
  const q = new URLSearchParams(search), by = referrerIn({ ref: q.get("ref"), by: q.get("by") });
  if (!by || by === current?.code) return;
  try {
    const r = await fetch(`/api/real-estate/referrer?${readTag(by).agent ? "ref" : "by"}=${by}`);
    const j = r.ok ? await r.json() as { name?: string; title?: string } : null;
    if (j?.name) set({ code: by, name: j.name, title: j.title ?? "", at: Date.now() });
  } catch { /* offline: nothing is remembered */ }
}

/** Call once per page (the real estate tabs do). */
export function noticeReferrer() {
  if (!started) {
    started = true;
    try { const v = readSaved(localStorage.getItem(KEY)); if (v) { current = v; listeners.forEach((f) => f()); } } catch { /* private window */ }
  }
  void look(window.location.search);
}
export const forgetReferrer = () => set(null);
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useReferrer = () => useSyncExternalStore(subscribe, () => current, () => null);
