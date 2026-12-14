"use client";
import { useEffect, useRef } from "react";

// Workshop Pilot Phase 8 (0052): counts views and clicks for the cards in ONE placement slot. A view = the card is at
// least half on screen for at least 1 second; a click = the card's button or link is pressed. Each is sent at most
// once per page load; the server counts the same person once per card, place and day. Sends only the card id, the
// place and "view" / "click": no name, no cookie, nothing typed. Draws nothing; links work the same without it.

export function SlotMetrics({ placement }: { placement: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const slot = ref.current?.closest("[data-placement]");
    if (!slot) return;
    const sent = new Set<string>();
    const send = (c: string, k: "view" | "click") => {
      const key = `${c}:${k}`;
      if (sent.has(key)) return;
      sent.add(key);
      const body = JSON.stringify({ c, p: placement, k });
      try {
        if (navigator.sendBeacon?.("/api/ads/m", new Blob([body], { type: "application/json" }))) return;
      } catch { /* fall back below */ }
      fetch("/api/ads/m", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true, credentials: "omit" }).catch(() => {});
    };
    const cards = [...slot.querySelectorAll<HTMLElement>("[data-campaign]")];
    const timers = new Map<Element, number>();
    const io = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
      for (const e of entries) {
        const c = (e.target as HTMLElement).dataset.campaign;
        if (!c) continue;
        if (e.isIntersecting && e.intersectionRatio >= 0.5 && document.visibilityState === "visible") {
          if (!timers.has(e.target)) timers.set(e.target, window.setTimeout(() => { send(c, "view"); io?.unobserve(e.target); }, 1000));
        } else {
          window.clearTimeout(timers.get(e.target));
          timers.delete(e.target);
        }
      }
    }, { threshold: [0, 0.5, 1] }) : null;
    cards.forEach((el) => io?.observe(el));
    const onClick = (ev: Event) => {
      const a = (ev.target as Element | null)?.closest("a[href]");
      const card = a?.closest<HTMLElement>("[data-campaign]");
      if (a && card?.dataset.campaign && slot.contains(card)) send(card.dataset.campaign, "click");
    };
    slot.addEventListener("click", onClick, true);
    slot.addEventListener("auxclick", onClick, true);
    return () => {
      io?.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
      slot.removeEventListener("click", onClick, true);
      slot.removeEventListener("auxclick", onClick, true);
    };
  }, [placement]);
  return <span ref={ref} hidden />;
}
