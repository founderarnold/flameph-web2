"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { pointsSince } from "@/app/account/points-actions";
import { POINT_UNLOCKS, pointUnlocks } from "@/lib/ecosystem-points";

const SEEN = "flame_points_seen";
const UNLOCKS = "flame_unlocks_seen";
const RESERVED = "flame_reserved_seen";
/** Anything that earns points says so with this event (a like, a comment, a share); a new page checks by itself. */
export const POINTS_EVENT = "flame:points";
export const checkPoints = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(POINTS_EVENT)); };

type Unlock = (typeof POINT_UNLOCKS)[number];

/**
 * Makes earning visible (owner, 21 Dec 2026): a small "+3 points" that floats up when an action earns points (and
 * "+2 points, nakareserba" for Share and earn points waiting for approval, 0063), and a
 * congratulations card, once, when the member's points unlock a Plus extra, with a Share button. Nothing shows when
 * nothing was earned. The first visit only remembers what is already unlocked, so no old unlock pops up.
 */
export function PointsPop() {
  const [pop, setPop] = useState<{ n: number; id: number; reserved?: boolean } | null>(null);
  const [card, setCard] = useState<{ u: Unlock; code: string | null } | null>(null);
  const [msg, setMsg] = useState("");
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      let since: string | null = null;
      try { since = localStorage.getItem(SEEN); } catch {}
      let rSince: string | null = null;
      try { rSince = localStorage.getItem(RESERVED); } catch {}
      const news = await pointsSince(since ?? new Date().toISOString(), rSince).catch(() => null);
      if (!news) return;
      try { localStorage.setItem(SEEN, news.last ?? since ?? new Date().toISOString()); } catch {}
      try { localStorage.setItem(RESERVED, news.reservedLast ?? rSince ?? new Date().toISOString()); } catch {}
      if (since && news.points > 0) setPop({ n: news.points, id: Date.now() });
      // Share and earn: a friend's verified visit or a completed sale. Shown as reserved (not usable yet).
      else if (rSince && news.reserved > 0) setPop({ n: news.reserved, id: Date.now(), reserved: true });
      // Unlock card: only for an unlock this device has not shown yet.
      const open = pointUnlocks(news.earned).filter((u) => u.unlocked).map((u) => u.key as string);
      let shown: string[] | null = null;
      try { shown = JSON.parse(localStorage.getItem(UNLOCKS) ?? "null"); } catch {}
      if (!Array.isArray(shown)) { try { localStorage.setItem(UNLOCKS, JSON.stringify(open)); } catch {} return; }
      const fresh = POINT_UNLOCKS.find((u) => open.includes(u.key) && !shown!.includes(u.key));
      if (fresh) {
        try { localStorage.setItem(UNLOCKS, JSON.stringify([...shown, fresh.key])); } catch {}
        setCard({ u: fresh, code: news.code });
      }
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    void check();
    // The database adds the points as the action is saved; a short wait lets a quick second action count together.
    const later = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void check(), 1200); };
    window.addEventListener(POINTS_EVENT, later);
    return () => { window.removeEventListener(POINTS_EVENT, later); if (timer.current) clearTimeout(timer.current); };
  }, [check]);

  useEffect(() => {
    if (!pop) return;
    const t = setTimeout(() => setPop(null), 2600);
    return () => clearTimeout(t);
  }, [pop]);

  const share = async () => {
    if (!card) return;
    const url = `${window.location.origin}/join${card.code ? `?ref=${card.code}` : ""}`;
    const text = `I just unlocked ${card.u.name} on FLAME PH by being active in the community: ${card.u.extras.toLowerCase()}. Join FLAME PH free and start earning points too.`;
    try {
      if (typeof navigator.share === "function") { await navigator.share({ title: `I unlocked ${card.u.name}`, text, url }); return; }
      await navigator.clipboard.writeText(`${text}\n\n${url}`);
      setMsg("Copied. Paste it in any chat.");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setMsg("Could not share just now.");
    }
  };

  return (
    <>
      {pop && (
        <div key={pop.id} role="status" aria-live="polite" data-points-pop className="points-pop pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-flame px-4 py-2 text-base font-extrabold text-white shadow-lg">
          +{pop.n} point{pop.n === 1 ? "" : "s"}{pop.reserved ? ", nakareserba" : ""}
        </div>
      )}
      {card && (
        <div role="dialog" aria-label={`You unlocked ${card.u.name}`} data-unlock-card className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-sm rounded-2xl border border-line bg-bg p-5 text-center shadow-2xl">
          <p aria-hidden className="text-4xl">🎉</p>
          <p className="mt-2 text-sm font-bold uppercase text-flame-strong">{card.u.min} points reached</p>
          <h2 className="mt-1 text-xl font-extrabold text-primary">You unlocked {card.u.name}!</h2>
          <p className="mt-1 text-[15px] text-muted">{card.u.tool}: {card.u.extras}.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={share} className="btn btn-primary min-h-11">Share</button>
            <Link href="/account/rewards" onClick={() => setCard(null)} className="btn btn-outline min-h-11">See Rewards</Link>
          </div>
          <button type="button" onClick={() => setCard(null)} className="mt-2 min-h-11 text-sm text-muted underline">Close</button>
          <p role="status" aria-live="polite" className="text-sm text-muted empty:hidden">{msg}</p>
        </div>
      )}
    </>
  );
}
