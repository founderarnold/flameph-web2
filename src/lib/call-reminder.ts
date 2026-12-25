// "Open our chat, I'm calling" (owner, 25 Dec 2026): when a call doesn't go through, don't just flash a line on the
// screen. Send the other person a real chat message with a link, so their phone gets a message alert and one tap opens
// the chat, ready for the next call.
// - While it is still "Calling…" (their phone hasn't shown the call yet): a button sends the message right away.
// - When the call ends without going through (no answer, couldn't connect, busy, or the caller gave up before their
//   phone showed the call), the message is sent by itself, once. The end screen then stays, says what was sent, and
//   offers "Call again".
// - Never more than one automatic message per chat every 10 minutes, so a few tries in a row don't flood the chat.
//   The button can still be tapped.
// Pure functions, so the same rules are used by the call screen and the tests.

/** At most one automatic reminder per chat in this time. */
export const REMINDER_GAP_MS = 10 * 60 * 1000;

/** Saved on this phone only: when the last reminder went to this chat. */
export const reminderKey = (conversationId: string) => `flame_call_reminder_${conversationId}`;

/** How a call ended, as the call screen knows it (CallEnd in calls.ts plus the call screen's extra notes). */
export type ReminderEnd = string;

/**
 * Should the caller's phone send the reminder when the call ends this way?
 * endedFrom is the call's step just before it ended ("calling" = their phone never showed the call).
 */
export function needsReminder(end: ReminderEnd, endedFrom: string, role: "caller" | "callee" | null): boolean {
  if (role !== "caller") return false;
  // Only before the other person picked up. Once they answered, they already have the chat open, so a message to
  // "open our chat" wouldn't help (a call that dropped in the middle is "lost" and gets no message).
  if (endedFrom !== "calling" && endedFrom !== "ringing") return false;
  if (end === "no_answer" || end === "busy" || end === "failed" || end === "no_route") return true;
  // The caller pressed End while it still said "Calling…": the other phone never showed the call.
  if (end === "cancelled") return endedFrom === "calling";
  return false;
}

/** May the automatic reminder go now? (lastSent = time saved on this phone, or null.) */
export function mayAutoSend(lastSent: number | null, now = Date.now()): boolean {
  return lastSent === null || !Number.isFinite(lastSent) || now - lastSent >= REMINDER_GAP_MS;
}

/** The chat's address, so the message has a link the other person can tap. */
export function chatLinkFor(origin: string, conversationId: string): string {
  return `${origin.replace(/\/+$/, "")}/messages/${conversationId}`;
}

/** The message. "now" = sent while still calling; "after" = sent when the call didn't go through. */
export function reminderText(kind: "now" | "after", link: string): string {
  return kind === "now"
    ? `📞 I'm calling you on FLAME PH now. Please open our chat so the call can ring: ${link}`
    : `📞 I tried to call you on FLAME PH. Please open our chat and keep it open, so my next call can ring: ${link}`;
}

/** What the end screen says about the reminder. */
export type ReminderState = "sending" | "sent" | "ready" | "failed";
export function reminderNote(state: ReminderState, otherName: string): string {
  const first = otherName.trim().split(/\s+/)[0] || otherName;
  if (state === "sending") return `Sending ${first} a message to open your chat…`;
  if (state === "sent") return `We sent ${first} a chat message to open your chat and be ready. Their phone gets a message alert.`;
  if (state === "failed") return "The message didn't send. Tap to try again.";
  return `Send ${first} a message to open your chat and be ready for your call.`;
}

/** Read and save the last reminder time on this phone (quietly does nothing if the browser blocks saving). */
export function lastReminder(conversationId: string): number | null {
  try { const v = window.localStorage.getItem(reminderKey(conversationId)); return v ? Number(v) : null; } catch { return null; }
}
export function markReminder(conversationId: string, now = Date.now()) {
  try { window.localStorage.setItem(reminderKey(conversationId), String(now)); } catch { /* private mode */ }
}
