"use client";
/**
 * Chat sounds (owner, 22 Dec 2026: "no notification sound in every chat message received and sent").
 * "Flame spark" plays when a message arrives, a soft pop when yours is sent. Both are FLAME PH's own sounds
 * (scripts/make-chat-sounds.py, CC0). Members can turn them off; the choice is kept on this device.
 *
 * Phones only let a page play sound after the member has touched it once, so the first tap or key press anywhere
 * "unlocks" the sounds quietly. Until then a new message only vibrates (on phones that allow it).
 */
export type ChatSound = "message" | "sent";

const KEY = "flame_chat_sound";
export const CHAT_SOUND_EVENT = "flame:chat-sound";
const FILES: Record<ChatSound, string> = { message: "/sounds/flame-message.mp3", sent: "/sounds/flame-sent.mp3" };
const VOLUME: Record<ChatSound, number> = { message: 0.8, sent: 0.45 };

const players: Partial<Record<ChatSound, HTMLAudioElement>> = {};
let unlocked = false;
let lastAt = 0;

export function chatSoundOn(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}

export function setChatSound(on: boolean) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {}
  window.dispatchEvent(new Event(CHAT_SOUND_EVENT));
}

function player(kind: ChatSound): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!players[kind]) {
    const a = new Audio(FILES[kind]);
    a.preload = "auto";
    a.volume = VOLUME[kind];
    players[kind] = a;
  }
  return players[kind]!;
}

/** Call once on the client. Loads the sounds and unlocks them on the member's first tap or key press. */
export function primeChatSounds() {
  if (typeof window === "undefined" || unlocked) return;
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    for (const kind of ["message", "sent"] as ChatSound[]) {
      const a = player(kind);
      if (!a) continue;
      a.muted = true;
      void a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; });
    }
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
  player("message"); player("sent");
}

/** Plays a chat sound unless the member turned sounds off. Several messages at once make one sound. */
export function playChatSound(kind: ChatSound) {
  if (typeof window === "undefined" || !chatSoundOn()) return;
  const now = Date.now();
  if (kind === "message") {
    if (now - lastAt < 1500) return;
    lastAt = now;
    try { navigator.vibrate?.([60, 40, 60]); } catch {}
  }
  const a = player(kind);
  if (!a) return;
  try { a.currentTime = 0; } catch {}
  void a.play().catch(() => {});
}
