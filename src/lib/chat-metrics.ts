// Pilot measuring on the phone (FLAME PH Chat, Launch phase, 0073). Used by the chat screens only while the "metrics"
// switch is on for this member. Measures, on the sender's own phone and clock (so phone clocks that are off don't
// matter), the time from tapping Send to the same message coming back over the live connection: that is the whole
// trip (phone -> FLAME PH server -> database -> live service -> phone) that the other member's phone also depends on.
// Saves only numbers and short codes: never message text, never who the chat is with.
import type { SupabaseClient } from "@supabase/supabase-js";

export type MetricPlace = "chat" | "group" | "team";
type Event = { kind: "arrival" | "send_failed"; ms?: number; code?: string; place: MetricPlace };

/** A send that hasn't come back live after this long is saved as "no_echo" (counts as slower than 2 seconds). */
export const ECHO_WAIT_MS = 60000;
const FLUSH_EVERY_MS = 15000;
const MAX_BATCH = 25;

export type ChatMeter = {
  /** Send tapped (or Retry). Keeps the first tap's time, so a retry counts the whole wait. */
  start: (clientId: string) => void;
  /** The message came back over the live connection. */
  echo: (clientId: string) => void;
  /** The send showed "Didn't send". */
  fail: (clientId: string, code: string) => void;
  stop: () => void;
};

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function makeChatMeter(supabase: SupabaseClient | null, place: MetricPlace, isLive: () => boolean): ChatMeter {
  const started = new Map<string, number>();
  const timers = new Map<string, number>();
  let queue: Event[] = [];
  const flush = () => {
    if (!supabase || !queue.length) return;
    const batch = queue.slice(0, MAX_BATCH);
    queue = queue.slice(MAX_BATCH);
    // Best effort: a lost batch only means fewer numbers; it never affects the chat.
    void supabase.rpc("log_chat_events", { p_events: batch }).then(() => undefined, () => undefined);
  };
  const push = (e: Event) => { queue.push(e); if (queue.length >= MAX_BATCH) flush(); };
  const every = typeof window !== "undefined" ? window.setInterval(flush, FLUSH_EVERY_MS) : 0;
  const onHide = () => { if (document.visibilityState === "hidden") flush(); };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onHide);

  return {
    start(id) {
      if (!started.has(id)) started.set(id, now());
      window.clearTimeout(timers.get(id));
      timers.set(id, window.setTimeout(() => {
        if (!started.has(id)) return;
        started.delete(id);
        push({ kind: "arrival", code: isLive() ? "no_echo" : "not_live", place });
      }, ECHO_WAIT_MS));
    },
    echo(id) {
      const t0 = started.get(id);
      if (t0 === undefined) return;
      started.delete(id);
      window.clearTimeout(timers.get(id));
      push({ kind: "arrival", ms: Math.max(0, Math.round(now() - t0)), place });
    },
    fail(id, code) {
      // The wait goes on: a Retry that works still counts from the first tap.
      window.clearTimeout(timers.get(id));
      push({ kind: "send_failed", code: (code || "failed").replace(/[^a-z0-9_]/gi, "").slice(0, 40).toLowerCase() || "failed", place });
    },
    stop() {
      window.clearInterval(every);
      document.removeEventListener("visibilitychange", onHide);
      for (const t of timers.values()) window.clearTimeout(t);
      flush();
    },
  };
}
