"use client";
// FLAME PH Chat calls: the ring sound, the buzz and the background alert (owner's ask, 24 Dec 2026: "no sound no ring").
// - The sound is made in the browser (Web Audio), so there is no sound file to download and nothing is sent anywhere.
// - Phones only let a page play sound after the person has touched that page once. unlockCallSound() listens for
//   that first touch, so a later incoming call can ring. Before any touch the phone may stay silent: we can't change that.
// - Buzzing (vibrate) works on most Android phones. iPhones don't let web pages buzz.
// - This rings only while a FLAME PH page with the chat is open. A phone that is locked, or with the browser closed,
//   is not reached by this (that needs push alerts, a later step).

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) { try { ctx = new AC(); } catch { return null; } }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** Call once on the chat page: the first tap or key press anywhere lets later rings make sound. */
export function unlockCallSound(): () => void {
  if (typeof window === "undefined") return () => {};
  const go = () => { audio(); off(); };
  const off = () => { window.removeEventListener("pointerdown", go); window.removeEventListener("keydown", go); };
  window.addEventListener("pointerdown", go, { passive: true });
  window.addEventListener("keydown", go);
  return off;
}

/** True when the page may make sound right now (the person has touched the page). */
export const canPlaySound = () => ctx?.state === "running";

function beep(a: AudioContext, freqs: number[], start: number, length: number, volume: number) {
  const g = a.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(volume, start + 0.02);
  g.gain.setValueAtTime(volume, start + length - 0.03);
  g.gain.linearRampToValueAtTime(0, start + length);
  g.connect(a.destination);
  for (const f of freqs) {
    const o = a.createOscillator();
    o.type = "sine"; o.frequency.value = f;
    o.connect(g); o.start(start); o.stop(start + length + 0.01);
  }
}

/** The two sounds: "incoming" for the person being called, "ringback" for the caller while the other phone rings. */
export type RingKind = "incoming" | "ringback";

/** Every this many milliseconds the pattern repeats. */
export const RING_REPEAT_MS: Record<RingKind, number> = { incoming: 3000, ringback: 4000 };

/** One round of the sound (and a buzz for "incoming"). Safe to call when sound or buzzing isn't allowed: it just stays quiet. */
function playOnce(kind: RingKind) {
  const a = audio();
  if (a && a.state === "running") {
    const t = a.currentTime + 0.02;
    if (kind === "incoming") { beep(a, [440, 480], t, 0.4, 0.22); beep(a, [440, 480], t + 0.6, 0.4, 0.22); beep(a, [440, 480], t + 1.2, 0.4, 0.22); }
    else beep(a, [425], t, 1.0, 0.12); // the usual "ringing" tone a caller hears
  }
  if (kind === "incoming" && typeof navigator !== "undefined" && "vibrate" in navigator) {
    try { navigator.vibrate([400, 200, 400, 200, 400]); } catch { /* not allowed: stay quiet */ }
  }
}

/** Start ringing; returns stop(). */
export function startRing(kind: RingKind): () => void {
  playOnce(kind);
  const t = window.setInterval(() => playOnce(kind), RING_REPEAT_MS[kind]);
  return () => {
    window.clearInterval(t);
    if (kind === "incoming" && "vibrate" in navigator) { try { navigator.vibrate(0); } catch { /* ignore */ } }
  };
}

/**
 * While the FLAME PH tab is in the background (another tab or app in front), show a phone alert for the incoming call,
 * only if the member already allowed FLAME PH alerts. Returns close(). Nothing private is in it, not even the caller's name:
 * it can show on a locked screen (owner's rule, Step 6).
 */
export function showCallAlert(callId: string, url: string): () => void {
  let closed = false;
  let shown: Notification | null = null;
  if (typeof window === "undefined" || typeof Notification === "undefined" || Notification.permission !== "granted") return () => {};
  if (document.visibilityState === "visible") return () => {};
  const title = "Incoming call on FLAME PH";
  const opts: NotificationOptions & { vibrate?: number[]; renotify?: boolean; requireInteraction?: boolean } = {
    body: "Tap to open.", tag: `call-${callId}`, renotify: true,
    requireInteraction: true, vibrate: [400, 200, 400, 200, 400], icon: "/icons/icon-192.png", badge: "/icons/badge-96.png",
    data: { url },
  };
  const reg = navigator.serviceWorker?.ready;
  if (reg) {
    void reg.then((r) => (closed ? undefined : r.showNotification(title, opts))).catch(() => {});
  } else {
    try { shown = new Notification(title, opts); shown.onclick = () => { window.focus(); shown?.close(); }; } catch { /* ignore */ }
  }
  return () => {
    closed = true;
    shown?.close();
    void navigator.serviceWorker?.ready.then((r) => r.getNotifications({ tag: `call-${callId}` })).then((ns) => ns?.forEach((n) => n.close())).catch(() => {});
  };
}
