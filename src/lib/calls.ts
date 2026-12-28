// FLAME PH Chat calls (Phase 7). Who may call whom is decided by the database (call_permission, migration 0075);
// this file only turns its answer into plain words for the screen. No server-only imports (used by tests too).

/** Every answer call_permission() can give. */
export const CALL_ANSWERS = [
  "ok", "not_signed_in", "calls_off", "not_in_pilot", "not_in_chat", "not_active_member", "moderator_mute",
  "unavailable", "blocked", "not_accepted",
  // 0080 (Step 15): video and group calls are for paid members; the starter's monthly minutes and daily starts.
  "not_paid", "minutes_used_up", "daily_limit",
] as const;
export type CallAnswer = (typeof CALL_ANSWERS)[number];
export const isCallAnswer = (v: unknown): v is CallAnswer => typeof v === "string" && (CALL_ANSWERS as readonly string[]).includes(v);

/**
 * What the member sees when a call can't start. Short and kind; never says why another member is unavailable
 * (suspended, closed or muted all read the same), so nobody learns about someone else's moderation.
 */
export const CALL_DENIED_TEXT: Record<Exclude<CallAnswer, "ok">, string> = {
  not_signed_in: "Please sign in to call.",
  calls_off: "Calls aren't available yet.",
  not_in_pilot: "Calls are being tried by a small group first. This person isn't in the call test yet.",
  not_in_chat: "You can only call people you already chat with.",
  not_active_member: "Your account can't make calls right now.",
  moderator_mute: "You can't make calls while your account is restricted.",
  unavailable: "This person can't take calls right now.",
  blocked: "You can't call this person.",
  not_accepted: "You can call once both of you have accepted this chat.",
  not_paid: "Video and group calls are for paid FLAME PH members. Voice calls stay free.",
  minutes_used_up: "You've used this month's video and group call minutes. Voice calls still work. Your minutes reset on the 1st.",
  daily_limit: "You've started 5 video or group calls today. Please try again tomorrow, or make a voice call.",
};

/**
 * The only words a call screen may use about privacy (owner, 28 Dec 2026). Calls are scrambled while they travel; a
 * group call passes through the provider's server, so they are NOT end-to-end encrypted and must never say so.
 */
export const CALL_PRIVACY_LABEL = "Encrypted in transit";

/** The answer as words; anything unexpected reads as "not available", never as allowed. */
export function callDeniedText(answer: unknown): string | null {
  if (answer === "ok") return null;
  return isCallAnswer(answer) ? CALL_DENIED_TEXT[answer as Exclude<CallAnswer, "ok">] : CALL_DENIED_TEXT.calls_off;
}

// ---------------------------------------------------------------------------------------------------------------
// Step 5 (0076): the call itself. Voice only, phone to phone ("direct"). No call helper (relay) yet: that is Step 7.

/**
 * Where a phone asks "what is my address on the internet?" before connecting straight to the other phone (STUN).
 * It only answers that question: the voice never goes through it. Cloudflare's public STUN address needs no account
 * and no key. The call helper (relay, TURN) passes are added per call in Step 7 (src/lib/call-relay.ts), behind the
 * "Call helper" switch and the monthly cap.
 */
export const DIRECT_ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];

/** Microphone only. A voice call never asks for the camera; a video call asks for it only when the person taps Camera. */
export const CALL_MEDIA: MediaStreamConstraints = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false };

/** How long the phone rings before the caller's screen gives up ("No answer"). The database closes it after 90 s. */
/**
 * The second call button, next to Send (owner's ask, 24 Dec 2026), tells the one call box on the page to start a call
 * with this browser event. There is still only one call box per chat page, so a call can't start twice.
 */
export const START_CALL_EVENT = "flameph:start-call";
export type StartCallDetail = { conversationId: string; kind?: CallKind };

// ---------------------------------------------------------------------------------------------------------------
// Step 15 piece 2b: one-to-one VIDEO calls for paid members (0080 rules, 0081 start_video_call).
export type CallKind = "voice" | "video";
/**
 * The camera when the person turns it on. Small and smooth (360p, at most 24 pictures a second) so it works on
 * ordinary mobile data and costs little through the call helper. The camera ALWAYS starts off: a video call begins
 * with the microphone only, and the camera is asked for only when the person taps "Camera".
 */
export const VIDEO_CAMERA: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 }, facingMode: "user" };
/** Warn this many seconds before a video call's time limit. */
export const TIME_WARN_SECONDS = 120;
/** "25:00 left" (or "0:59 left"). */
export function timeLeftText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left`;
}

export const RING_SECONDS = 45;
/** How long the two phones may take to find each other after Answer before we say they could not connect.
 *  (25 Dec 2026: was 20 s. With the call helper the phones need a few more seconds to try every way.) */
export const CONNECT_SECONDS = 30;
/** After Answer, how long the answering phone waits for the caller's first handshake note (the "offer").
 *  25 Dec 2026: was 5 s. Live records showed people answering before the caller's phone had sent it (the caller first
 *  asks for a call helper pass and lists its network routes, which can take several seconds), so the call failed. */
export const OFFER_WAIT_SECONDS = 15;
/** How long a phone lists its network routes before sending its handshake note: longer when it has a helper pass. */
export const GATHER_MS = 3000;
export const GATHER_WITH_HELPER_MS = 6000;
/** After this long on "Allow the microphone", the call screen says where to find the browser's question. */
export const MIC_HINT_SECONDS = 6;
export const MIC_WAIT_HINT = "Look for the microphone question near the top of your browser and tap Allow. To stop, tap End.";
/** A connected call that loses the other phone for this long ends as "lost connection". */
export const LOST_SECONDS = 10;

/** The words for each moment of a call, as shown on the call screen. */
export type CallPhase = "checking" | "mic" | "calling" | "ringing" | "incoming" | "connecting" | "connected" | "ended";
export const CALL_PHASE_TEXT: Record<CallPhase, string> = {
  checking: "Getting ready…",
  mic: "Allow the microphone to call",
  calling: "Calling…",
  ringing: "Ringing…",
  incoming: "Incoming voice call",
  connecting: "Connecting…",
  connected: "On call",
  ended: "Call ended",
};

/** Why a call ended, as the person sees it at the end of the call. */
export const CALL_END_TEXT = {
  hung_up: "Call ended.",
  no_answer: "No answer. You can send a message instead.",
  declined: "They can't talk right now.",
  cancelled: "Call cancelled.",
  busy: "They are on another call. Try again later.",
  failed: "The call couldn't connect. Your chat still works.",
  lost: "The call was cut off. Your chat still works.",
  mic_denied: "The microphone is off for this site. Allow it in your browser settings to call.",
  no_mic: "No microphone was found on this device.",
  no_support: "Calls don't work in this browser. Open FLAME PH in Chrome or Safari.",
  too_late: "The call has already ended.",
  no_route: "The call couldn't connect: your two phones couldn't reach each other on these networks. Try again on Wi-Fi, or send a message. Your chat still works.",
  time_up: "Time's up. This video call reached its time limit. You can call again, or make a voice call.",
  no_camera: "The camera is off for this site, or no camera was found. The call goes on with voice only.",
} as const;
export type CallEnd = keyof typeof CALL_END_TEXT;

/** The words for an error from start_call / send_call_signal (0076). Unknown errors read as "couldn't connect". */
export function callErrorText(message: string | null | undefined): string {
  const m = message ?? "";
  if (m.includes("feature_paused")) return CALL_DENIED_TEXT.calls_off;
  if (m.includes("call_you_are_on_a_call")) return "You are already on a call.";
  if (m.includes("call_too_many")) return "Too many calls in a short time. Please wait a few minutes.";
  if (m.includes("call_ended")) return CALL_END_TEXT.too_late;
  const reason = /call_([a-z_]+)/.exec(m)?.[1];
  if (reason && isCallAnswer(reason) && reason !== "ok") return CALL_DENIED_TEXT[reason as Exclude<CallAnswer, "ok">];
  return CALL_END_TEXT.failed;
}

/** The microphone error as words. */
export function micErrorEnd(err: unknown): CallEnd {
  const name = (err as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") return "mic_denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_mic";
  return "failed";
}

/** 0:07, 4:05, 1:02:09 */
export function callClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}

/** Should the phone icon show? Hidden while calls are off for this person, or when calling could never work here. */
export function showCallButton(answer: unknown): boolean {
  // "not_in_pilot" shows the icon too (only pilot members get this far): tapping it says the other person isn't in the
  // call test yet, instead of the icon just not being there.
  return isCallAnswer(answer) && !["calls_off", "not_in_chat", "not_signed_in", "blocked"].includes(answer);
}
