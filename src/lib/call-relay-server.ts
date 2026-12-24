import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import { staffIds } from "@/lib/alerts-server";
import { RELAY_ENV, RELAY_PASS_SECONDS, capLine, capWarning, cleanIceServers, type RelayState } from "@/lib/call-relay";

// FLAME PH Chat calls, Phase 7 Step 7: talking to the rented call helper (Cloudflare Realtime TURN) from the SERVER only.
// - The key (CLOUDFLARE_TURN_KEY_ID + CLOUDFLARE_TURN_KEY_API_TOKEN) is read from the server's settings and is never
//   sent to a phone, saved, or written to a log. Phones only ever get a short-lived pass.
// - The service key is used here only for the monthly NUMBERS (call_relay_state, call_relay_months: how many calls,
//   how many minutes) and to find the admins to warn. It never reads a message, a call or a handshake note.

const CLOUDFLARE = "https://rtc.live.cloudflare.com/v1/turn/keys";
/** Local test only (never on the live site): point at a stand-in helper. */
const apiBase = () => (process.env.NODE_ENV !== "production" && process.env.CALL_RELAY_TEST_API) || CLOUDFLARE;

const keys = () => {
  const id = process.env[RELAY_ENV.keyId]?.trim();
  const token = process.env[RELAY_ENV.token]?.trim();
  return id && token && /^[A-Za-z0-9_-]{8,128}$/.test(id) ? { id, token } : null;
};

/** Are both settings filled in? (Says nothing about whether they are right: only a real pass proves that.) */
export const relayConfigured = () => keys() !== null;

/** Ask the helper for a short-lived pass. Returns null on any problem (the call then tries phone to phone only). */
export async function fetchRelayPass(ttl = RELAY_PASS_SECONDS): Promise<RTCIceServer[] | null> {
  const k = keys();
  if (!k) return null;
  try {
    const res = await fetch(`${apiBase()}/${encodeURIComponent(k.id)}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { authorization: `Bearer ${k.token}`, "content-type": "application/json" },
      body: JSON.stringify({ ttl }),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) { console.warn(`[call-relay] pass refused by the helper: HTTP ${res.status}`); return null; }
    const servers = cleanIceServers(await res.json());
    return servers.some((s) => typeof s.username === "string") ? servers : null;
  } catch (e) {
    console.warn(`[call-relay] helper not reachable: ${(e as Error)?.name ?? "error"}`);
    return null;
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

export type RelayNumbers = { state: RelayState; used_php: number; cap_php: number; gb: number; relay_calls: number; direct_calls: number; relay_minutes: number };

/** This month's numbers, read with the server key (numbers only). */
export async function relayNumbers(): Promise<RelayNumbers | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.rpc("call_relay_state");
  if (error || !data || typeof data !== "object" || !("used_php" in data)) return null;
  return data as RelayNumbers;
}

/**
 * Warn the owner and admins once a month at 80%, and once when the cap is reached (Inbox, phone and email, following
 * each person's own "Admin alerts" choices). Never throws.
 */
export async function warnOwnerIfNeeded(n: RelayNumbers | null): Promise<void> {
  try {
    if (!n || n.state === "ok") return;
    const admin = createAdminClient();
    if (!admin) return;
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit" }).format(new Date()) + "-01";
    const col = n.state === "near" ? "warned_near_at" : "warned_reached_at";
    // Mark first (only if not marked yet), so two calls at once can't send two warnings.
    const { data: marked } = await admin.from("call_relay_months").update({ [col]: new Date().toISOString() })
      .eq("month", month).is(col, null).select("month");
    if (!marked?.length) return;
    const text = capWarning(n.state, capLine(n.used_php, n.cap_php));
    for (const id of await staffIds()) await notify(id, "staff", { ...text, url: "/admin/chat-launch", tag: `call-relay-${n.state}-${month}` });
  } catch { /* a warning must never stop a call */ }
}
