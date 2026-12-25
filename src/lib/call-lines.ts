// FLAME PH Chat calls, Phase 7 Step 6: the call lines in a chat ("Missed call", "Call ended · 4 min") and the call
// history list. Pure functions, so the same words show in the chat, in the history and in the tests.
// The words come only from the calls table (who called, when, how it ended). No call sound or content is kept.

/** The columns a member may read for their own calls (row level security, 0074). */
export const CALL_LOG_COLS = "id, conversation_id, caller_id, callee_id, status, end_reason, started_at, answered_at, ended_at, duration_seconds";

export type CallLog = {
  id: string; conversation_id: string; caller_id: string; callee_id: string;
  status: "ringing" | "connected" | "ended";
  end_reason: "completed" | "missed" | "declined" | "cancelled" | "busy" | "failed" | "limit_reached" | null;
  started_at: string; answered_at: string | null; ended_at: string | null; duration_seconds: number | null;
};

/** Told by the call box when a call starts or ends, so the chat and the call history read the calls again. */
export const CALLS_CHANGED_EVENT = "flameph:calls-changed";

/** "less than 1 min", "4 min", "1 h 5 min". */
export function durationText(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  if (s < 60) return "less than 1 min";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** A call this member didn't pick up: someone called them and it ended without an answer (not one they declined). */
export function isMissedFor(c: CallLog, me: string): boolean {
  return c.callee_id === me && c.status === "ended" && !c.answered_at && ["missed", "cancelled", "busy", "limit_reached"].includes(c.end_reason ?? "");
}

export type CallLine = {
  icon: string;
  text: string;
  /** "missed" shows in red; "plain" in grey. */
  tone: "missed" | "plain";
  /** Show "Call back" (the other person tried to reach this member, or didn't pick up). */
  callBack: boolean;
  /** Who called: "in" = the other person called this member. */
  way: "in" | "out";
};

/** The line for one call, as this member sees it. otherName is the other person's name. */
export function callLineFor(c: CallLog, me: string, otherName: string): CallLine {
  const out = c.caller_id === me;
  const way = out ? "out" : "in";
  const first = otherName.trim().split(/\s+/)[0] || otherName;
  if (c.status === "ringing") return { icon: "📞", text: out ? "Calling…" : `${first} is calling`, tone: "plain", callBack: false, way };
  if (c.status === "connected") return { icon: "📞", text: "Call in progress", tone: "plain", callBack: false, way };
  if (c.end_reason === "completed" || (c.answered_at && c.end_reason === "failed")) {
    return { icon: "📞", text: `Call ended · ${durationText(c.duration_seconds)}`, tone: "plain", callBack: false, way };
  }
  if (isMissedFor(c, me)) {
    const busy = c.end_reason === "busy" ? " (you were on another call)" : "";
    return { icon: "📵", text: `Missed call from ${first}${busy}`, tone: "missed", callBack: true, way };
  }
  if (out) {
    const text: Record<string, string> = {
      missed: `${first} didn't answer`, cancelled: "Call cancelled", declined: `${first} declined the call`,
      busy: `${first} was on another call`, failed: "Call couldn't connect", limit_reached: "Call couldn't connect",
    };
    return { icon: "📞", text: text[c.end_reason ?? ""] ?? "Call ended", tone: "plain", callBack: c.end_reason !== "cancelled", way };
  }
  if (c.end_reason === "declined") return { icon: "📞", text: "You declined a call", tone: "plain", callBack: true, way };
  return { icon: "📞", text: "Call couldn't connect", tone: "plain", callBack: true, way };
}

/** The calls that belong between two messages in the chat: after `after` (exclusive), up to `upTo` (inclusive). */
export function callsBetween(calls: CallLog[], after: string | null, upTo: string | null): CallLog[] {
  return calls
    .filter((c) => (after === null || c.started_at > after) && (upTo === null || c.started_at <= upTo))
    .sort((a, b) => a.started_at.localeCompare(b.started_at));
}

/** The phone alerts (lock screen): nothing private, not even the caller's name (owner's rule, Step 6). */
export const CALL_ALERT_TEXT = {
  ring: { title: "Incoming call on FLAME PH", body: "Tap to open." },
  missed: { title: "Missed call on FLAME PH", body: "Tap to open." },
} as const;

/** Step 12: an alert tapped too late. The chat opens and says what happened (never answers an old call). */
export const CALL_TAP_TEXT = {
  ended: "Missed call. The call ended before you opened it. Tap Call to call back.",
  gone: "This call can't be opened any more.",
} as const;

/** How long a call alert is kept for a phone that is off or offline. A ring older than this is useless. */
export const CALL_ALERT_TTL = { ring: 60, missed: 86400 } as const;
