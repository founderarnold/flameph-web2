// Voice notes (owner ask, 23 Dec 2026): instead of a one-line "Please allow the microphone…" note, the chat explains
// what happens before the phone asks, and when the microphone is blocked it shows short steps for the member's own
// phone and browser. Plain logic only (no React), so tests can run it.

import words from "@/messages/voice-words.json";

export type VoiceLang = "en" | "fil" | "ceb";
export type MicDevice = "iphone-safari" | "iphone-other" | "android" | "inapp" | "desktop";
/** Why recording could not start. */
export type MicProblem = "blocked" | "no_mic" | "busy" | "unsupported" | "insecure";
/** What the browser says about the microphone before we ask: granted, will ask (prompt), denied, or can't tell. */
export type MicState = "granted" | "prompt" | "denied" | "unknown";

type Words = Record<string, string>;
const W = words as unknown as Record<VoiceLang, Words>;

/** One language's voice words; a missing word falls back to English, then to the key. */
export function voiceT(lang: string) {
  const list = W[(lang in W ? lang : "en") as VoiceLang];
  return (key: string): string => list[key] ?? W.en[key] ?? key;
}

/** Which phone and browser, for the right steps. In-app browsers (Messenger, Facebook…) often can't use the mic at all. */
export function micDevice(ua: string, touchPoints = 0): MicDevice {
  if (/FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\/|TikTok|musical_ly/i.test(ua)) return "inapp";
  const ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) ? "iphone-other" : "iphone-safari";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

/** The browser's error from getUserMedia, in plain terms. */
export function micProblem(err: unknown): MicProblem {
  const name = (err as { name?: string } | null)?.name ?? "";
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") return "no_mic";
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") return "busy";
  if (name === "TypeError") return "unsupported";
  // NotAllowedError / PermissionDeniedError / SecurityError (a site rule or the member said no): blocked.
  return "blocked";
}

/** The numbered steps to turn the microphone back on, for this phone and browser. */
export function unblockSteps(device: MicDevice, lang: string): string[] {
  const t = voiceT(lang);
  const keys: Record<MicDevice, string[]> = {
    android: ["steps.android.1", "steps.android.2", "steps.android.3"],
    "iphone-safari": ["steps.iphone.1", "steps.iphone.2", "steps.iphone.3"],
    "iphone-other": ["steps.iphone_other.1", "steps.iphone_other.2", "steps.iphone_other.3"],
    inapp: ["steps.inapp.1", "steps.inapp.2", "steps.inapp.3"],
    desktop: ["steps.desktop.1", "steps.desktop.2", "steps.desktop.3"],
  };
  return keys[device].map(t);
}

/** Before asking: show the short "your phone will ask next" note only when the browser will actually ask. */
export const needsExplainer = (state: MicState, saidYesBefore: boolean) => state === "prompt" || (state === "unknown" && !saidYesBefore);

/** Press and hold only when no permission question can pop up in the middle of the hold. */
export const canHold = (state: MicState) => state === "granted";

/** A hold this short was a tap that slipped: don't send an empty voice note. */
export const HOLD_MIN_SECONDS = 1;
/** Dragging the finger this far away from where it started cancels a press-and-hold recording. */
export const SLIDE_CANCEL_PX = 80;
