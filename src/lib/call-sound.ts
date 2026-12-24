"use client";
// FLAME PH Chat calls: the ring sound, the buzz and the background alert (owner's ask, 24 Dec 2026: "no sound no ring").
// - The ring is a short FLAME PH sound file (public/sounds), played on the phone. Nothing is sent anywhere.
// - Phones only let a page play sound after the person has touched that page once. unlockCallSound() listens for
//   that first touch, so a later incoming call can ring. Before any touch the phone may stay silent: we can't change that.
// - Buzzing (vibrate) works on most Android phones. iPhones don't let web pages buzz.
// - This rings only while a FLAME PH page with the chat is open. A phone that is locked, or with the browser closed,
//   is not reached by this (that needs push alerts, a later step).

import { chatSoundOn } from "@/lib/chat-sound";
import { CALL_ALERT_TEXT } from "@/lib/call-lines";

// Fix, 24 Dec 2026 (owner: "still no ringing on the receiver side"): the ring now plays a sound FILE (like the chat
// "Flame spark"), not a tone made with Web Audio: iPhones silence Web Audio when the side switch is on silent, and some
// phones only unlock it on certain taps. The files are FLAME PH's own (scripts/make-chat-sounds.py, CC0).
const FILES = { incoming: "/sounds/flame-ring.mp3", ringback: "/sounds/flame-ringback.mp3" } as const;
const players: Partial<Record<RingKind, HTMLAudioElement>> = {};
let unlocked = false;

function player(kind: RingKind): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!players[kind]) {
    const a = new Audio(FILES[kind]);
    a.preload = "auto";
    a.loop = true;
    a.volume = kind === "incoming" ? 1 : 0.6;
    players[kind] = a;
  }
  return players[kind]!;
}

/** Call once on a page: the first tap, click or key press anywhere lets later rings make sound. Returns a clean-up. */
export function unlockCallSound(): () => void {
  if (typeof window === "undefined") return () => {};
  const events = ["pointerdown", "touchend", "click", "keydown"] as const;
  const go = () => {
    if (unlocked) { off(); return; }
    for (const kind of ["incoming", "ringback"] as RingKind[]) {
      const a = player(kind);
      if (!a) continue;
      a.muted = true;
      void a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; unlocked = true; window.dispatchEvent(new Event(CALL_SOUND_READY)); })
        .catch(() => { a.muted = false; });
    }
    off();
  };
  const off = () => events.forEach((e) => window.removeEventListener(e, go, true));
  if (!unlocked) events.forEach((e) => window.addEventListener(e, go, true));
  player("incoming"); player("ringback");
  return off;
}

/** Fired once the ring can make sound (after the first tap). */
export const CALL_SOUND_READY = "flameph:call-sound-ready";

/** True when the page may make sound right now (the person has touched the page). */
export const canPlaySound = () => unlocked;

/** The two sounds: "incoming" for the person being called, "ringback" for the caller while the other phone rings. */
export type RingKind = "incoming" | "ringback";

/** Start ringing (sound where allowed, and a repeating buzz for "incoming"); returns stop(). */
export function startRing(kind: RingKind): () => void {
  // The same "Sounds on/off" choice as chat messages (kept on this phone). Off = buzz only, no sound.
  const a = chatSoundOn() ? player(kind) : null;
  const play = () => { if (a) { try { a.currentTime = 0; } catch { /* not loaded yet */ } void a.play().catch(() => {}); } };
  play();
  // A tap during the ring (the first one on this page) lets the sound start at once.
  window.addEventListener(CALL_SOUND_READY, play);
  const buzz = () => { if (kind === "incoming" && "vibrate" in navigator) { try { navigator.vibrate([400, 200, 400, 200, 400]); } catch { /* not allowed */ } } };
  buzz();
  const t = window.setInterval(buzz, 3000);
  return () => {
    window.clearInterval(t);
    window.removeEventListener(CALL_SOUND_READY, play);
    if (a) { a.pause(); try { a.currentTime = 0; } catch { /* ignore */ } }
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
  // In front and able to ring: the page rings by itself. Otherwise (in the background, or sound not unlocked yet by a
  // tap) the phone's own alert sound and buzz do the job.
  if (document.visibilityState === "visible" && unlocked && chatSoundOn()) return () => {};
  const title = CALL_ALERT_TEXT.ring.title;
  const opts: NotificationOptions & { vibrate?: number[]; renotify?: boolean; requireInteraction?: boolean } = {
    body: CALL_ALERT_TEXT.ring.body, tag: `call-${callId}`, renotify: true,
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

/** Words shown on the call screen while the phone hasn't allowed sound yet. */
export const TAP_FOR_SOUND = "🔇 Tap the screen once to hear the ring.";
