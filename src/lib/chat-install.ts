// Phase 7 Step 12: "Install FLAME PH CHAT" offer on chat.flameph.org (owner's plan).
// - Shown once per phone: after it shows (or is closed) it never pops up again. Settings keeps an Install button.
// - Never shown when the app is already installed (opened from the home screen) or just got installed.
// - Android/computer Chrome: one tap opens the phone's own install box. iPhone Safari: the two steps. Other iPhone
//   browsers and in-app browsers (Messenger, Facebook): how to open it in Safari or Chrome first.
// Only a "shown" flag is kept on the phone. No messages, passwords or call passes.
import type { Device } from "@/lib/install-prompt";

export const INSTALL_OFFER_KEY = "flame_chat_install_offer";

export type OfferKind = "prompt" | "iphone-safari" | "iphone-other" | "inapp" | null;

/** Which offer to show now, or null for none. */
export function installOfferKind(o: { device: Device; standalone: boolean; seen: boolean; hasPrompt: boolean; installed: boolean }): OfferKind {
  if (o.standalone || o.installed || o.seen) return null;
  if (o.device === "iphone-safari") return "iphone-safari";
  if (o.device === "iphone-other") return "iphone-other";
  if (o.device === "inapp") return "inapp";
  return o.hasPrompt ? "prompt" : null; // Android/computer: only when the browser offers installing
}

export const INSTALL_WORDS = {
  title: "Put FLAME PH CHAT on your home screen",
  why: "Opens full screen like an app, straight into your chats. Free, no app store. Same sign-in, same chats.",
  button: "Install FLAME PH CHAT",
  later: "Not now",
  iphoneSafari: "In Safari, tap Share (the square with an arrow), then \u201cAdd to Home Screen\u201d.",
  iphoneOther: "On iPhone, open chat.flameph.org in Safari first, then tap Share and \u201cAdd to Home Screen\u201d.",
  inapp: "This window can't install apps. Open chat.flameph.org in Chrome or Safari first.",
  done: "Installed. Open FLAME PH CHAT from your home screen.",
} as const;
