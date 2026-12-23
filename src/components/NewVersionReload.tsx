"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// Owner, 23 Dec 2026: after a fix went live, a phone that already had the site open kept running the old version,
// still showing the old "Please allow the microphone…" note. Moving between pages here never loads new code, and an
// app on the home screen can stay open for days. This checks which version is live: when the phone comes back to the
// site, every 10 minutes while it is open, and on page moves (at most once a minute). When a newer one is live, it loads
// it: at once if the member isn't typing, otherwise on their next page move. Drafts in chat are kept on the phone.
const BUILT = process.env.NEXT_PUBLIC_BUILD_SHA || "dev";
const EVERY = 10 * 60_000;
const typing = () => {
  const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  return !!el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.isContentEditable) && !!el.value;
};

async function liveSha(): Promise<string | null> {
  try {
    const r = await fetch("/api/version", { cache: "no-store" });
    return r.ok ? (((await r.json()) as { sha?: string }).sha ?? null) : null;
  } catch { return null; } // offline: try again later
}
const newer = (v: string | null) => !!v && v !== "dev" && v !== BUILT;
/** Reload once per live version in this tab: if a reload still brings the old version (a cache), don't loop. */
function reloadFor(v: string) {
  const key = "flame-reloaded-for";
  try { if (sessionStorage.getItem(key) === v) return; sessionStorage.setItem(key, v); } catch { return; }
  window.location.reload();
}

export function NewVersionReload() {
  const path = usePathname();
  const stale = useRef(false);
  const lastCheck = useRef(0);
  const first = useRef(true);
  const live = useRef("");

  useEffect(() => {
    if (BUILT === "dev") return;
    const check = async () => {
      if (document.visibilityState !== "visible" || stale.current) return;
      lastCheck.current = Date.now();
      const v = await liveSha();
      if (v && newer(v)) {
        stale.current = true;
        live.current = v;
        if (!typing()) reloadFor(v);
      }
    };
    const onShow = () => { void check(); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    const id = window.setInterval(onShow, EVERY);
    void check();
    return () => { document.removeEventListener("visibilitychange", onShow); window.removeEventListener("pageshow", onShow); window.clearInterval(id); };
  }, []);

  // A page move with an old version on screen: load the page fresh, so it comes with the new version.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (stale.current) { reloadFor(live.current); return; }
    if (BUILT === "dev" || Date.now() - lastCheck.current < 60_000) return;
    lastCheck.current = Date.now();
    void liveSha().then((v) => { if (v && newer(v)) { stale.current = true; live.current = v; reloadFor(v); } });
  }, [path]);

  return null;
}
