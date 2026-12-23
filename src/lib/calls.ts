// FLAME PH Chat calls (Phase 7). Who may call whom is decided by the database (call_permission, migration 0075);
// this file only turns its answer into plain words for the screen. No server-only imports (used by tests too).

/** Every answer call_permission() can give. */
export const CALL_ANSWERS = [
  "ok", "not_signed_in", "calls_off", "not_in_pilot", "not_in_chat", "not_active_member", "moderator_mute",
  "unavailable", "blocked", "not_accepted",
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
  not_in_pilot: "Calls are being tried by a small group first.",
  not_in_chat: "You can only call people you already chat with.",
  not_active_member: "Your account can't make calls right now.",
  moderator_mute: "You can't make calls while your account is restricted.",
  unavailable: "This person can't take calls right now.",
  blocked: "You can't call this person.",
  not_accepted: "You can call once both of you have accepted this chat.",
};

/** The answer as words; anything unexpected reads as "not available", never as allowed. */
export function callDeniedText(answer: unknown): string | null {
  if (answer === "ok") return null;
  return isCallAnswer(answer) ? CALL_DENIED_TEXT[answer as Exclude<CallAnswer, "ok">] : CALL_DENIED_TEXT.calls_off;
}
