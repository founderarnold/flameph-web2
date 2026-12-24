import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import { staffIds } from "@/lib/alerts-server";
import { RELAY_ENV, RELAY_PASS_SECONDS, capLine, capWarning, cleanIceServers, stepsPassed, type RelayState } from "@/lib/call-relay";

// FLAME PH Chat calls, Phase 7 Step 7: talking to the rented call helper (Cloudflare Realtime TURN) from the SERVER only.
// - The key (CLOUDFLARE_TURN_KEY_ID + CLOUDFLARE_TURN_KEY_API_TOKEN) is read from the server's settings and is never
//   sent to a phone, saved, or written to a log. Phones only ever get a short-lived pass.
// - The service key is used here only for the monthly NUMBERS (call_relay_state, call_relay_months: how many calls,
//   how many minutes) and to find the admins to warn. It never reads a message, a call or a handshake note.

const CLOUDFLARE = "https://rtc.live.cloudflare.com/v1/turn/keys";
/** Local test only (never on the live site): point at a stand-in helper. */
const apiBase = () => (process.env.NODE_ENV !== "production" && process.env.CALL_RELAY_TEST_API) || CLOUDFLARE;

/** Tidy a pasted value: spaces, quotes around it, or a pasted "Bearer " in front are removed. */
const tidy = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "").replace(/^Bearer\s+/i, "").trim();
const keys = () => {
  const id = tidy(process.env[RELAY_ENV.keyId]);
  const token = tidy(process.env[RELAY_ENV.token]);
  return id && token && /^[A-Za-z0-9_-]{8,128}$/.test(id) ? { id, token } : null;
};

/** Why a pass could not be had, in words safe to show an admin (never the key or the pass). */
export type RelayWhy = "ok" | "not_set" | "wrong_key_or_secret" | "wrong_key_id" | "refused" | "no_answer" | "odd_answer";

/** Are both settings filled in? (Says nothing about whether they are right: only a real pass proves that.) */
export const relayConfigured = () => keys() !== null;

/** Ask the helper for a short-lived pass. Returns null on any problem (the call then tries phone to phone only). */
export async function fetchRelayPass(ttl = RELAY_PASS_SECONDS): Promise<RTCIceServer[] | null> {
  return (await fetchRelayPassWhy(ttl)).servers;
}

/** The same, with the reason when it fails (HTTP status number only; nothing secret). */
export async function fetchRelayPassWhy(ttl = RELAY_PASS_SECONDS): Promise<{ servers: RTCIceServer[] | null; why: RelayWhy; status?: number }> {
  const k = keys();
  if (!k) return { servers: null, why: "not_set" };
  try {
    const res = await fetch(`${apiBase()}/${encodeURIComponent(k.id)}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { authorization: `Bearer ${k.token}`, "content-type": "application/json" },
      body: JSON.stringify({ ttl }),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      console.warn(`[call-relay] pass refused by the helper: HTTP ${res.status}`);
      const why: RelayWhy = res.status === 401 || res.status === 403 ? "wrong_key_or_secret" : res.status === 404 ? "wrong_key_id" : "refused";
      return { servers: null, why, status: res.status };
    }
    const servers = cleanIceServers(await res.json().catch(() => null));
    return servers.some((s) => typeof s.username === "string") ? { servers, why: "ok" } : { servers: null, why: "odd_answer", status: res.status };
  } catch (e) {
    console.warn(`[call-relay] helper not reachable: ${(e as Error)?.name ?? "error"}`);
    return { servers: null, why: "no_answer" };
  }
}

/** Cancel a pass when its call is over, so it can't be used again. Best effort. */
export async function revokeRelayPass(username: string): Promise<boolean> {
  const k = keys();
  if (!k || !/^[A-Za-z0-9+/=_:.-]{6,200}$/.test(username)) return false;
  try {
    const res = await fetch(`${apiBase()}/${encodeURIComponent(k.id)}/credentials/${encodeURIComponent(username)}/revoke`, {
      method: "POST", headers: { authorization: `Bearer ${k.token}` }, cache: "no-store", signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch { return false; }
}

export type RelayNumbers = {
  state: RelayState; used_php: number; cap_php: number; gb: number; pct?: number; relay_calls: number; direct_calls: number; relay_minutes: number;
  warned_steps?: Record<string, string>;
};

/** This month's numbers, read with the server key (numbers only). */
export async function relayNumbers(): Promise<RelayNumbers | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.rpc("call_relay_state");
  if (error || !data || typeof data !== "object" || !("used_php" in data)) return null;
  return data as RelayNumbers;
}

/**
 * Warn the founder and admins once a month at 50%, 75% and 90% of the cap, and once when it is reached (Inbox, phone
 * and email, following each person's own "Admin alerts" choices). Only the highest new step is sent. Never throws.
 */
export async function warnOwnerIfNeeded(n: RelayNumbers | null): Promise<number | null> {
  try {
    if (!n || n.state === "unknown") return null;
    const pct = typeof n.pct === "number" ? n.pct : n.cap_php > 0 ? (n.used_php / n.cap_php) * 100 : 100;
    const passed = stepsPassed(pct, n.state);
    if (!passed.length) return null;
    const admin = createAdminClient();
    if (!admin) return null;
    let send: number | null = null;
    // Mark each passed step once (the database refuses a second mark), so two calls at once can't send two warnings.
    for (const step of passed) {
      if (n.warned_steps && String(step) in n.warned_steps) continue;
      const { data } = await admin.rpc("mark_relay_warning", { p_step: String(step) });
      if (data === true) send = step;
    }
    if (send === null) return null;
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit" }).format(new Date());
    const text = capWarning(send, capLine(n.used_php, n.cap_php));
    // Inbox notice, phone alert and email (each admin's own "Admin alerts" choices decide phone and email).
    const email = { subject: `FLAME PH: ${text.title}`, text: `${text.body}\n\nOpen Admin > Chat launch: https://flameph.org/admin/chat-launch#helper` };
    for (const id of await staffIds()) await notify(id, "staff", { ...text, url: "/admin/chat-launch#helper", tag: `call-relay-${send}-${month}`, email });
    return send;
  } catch { return null; /* a warning must never stop a call */ }
}
