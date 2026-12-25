// FLAME PH Chat calls, Phase 7 Step 7: the call helper (a RENTED relay, Cloudflare Realtime TURN).
// Pieces shared by the server and the phone. Nothing here holds a key.
//
// How a call picks its way (plain words):
// - Each phone gets a short-lived "helper pass" from our server, only for a call it is really in (the server checks).
// - The phones then try every way at once and keep the best one. Phone to phone ("direct") always comes first; the
//   helper is only used when the phones can't reach each other. This is the normal way calls on the web work.
// - When the call connects, the phone looks at which way won and records "direct" or "relay" (a word, never an address).
// - When this month's helper use reaches the owner's cap, no new helper passes are given out. Calls still try phone to
//   phone (that costs nothing) and text chat keeps working.

/** The setting names the owner fills in (Vercel > flameph-web2 > Settings > Environment Variables). Never the values. */
export const RELAY_ENV = { keyId: "CLOUDFLARE_TURN_KEY_ID", token: "CLOUDFLARE_TURN_KEY_API_TOKEN" } as const;

/** How long one helper pass works. Calls are closed by the database after 6 hours, but a pass this long covers almost
 *  every voice call. A call through the helper that runs past it may drop (not tested). */
export const RELAY_PASS_SECONDS = 2 * 60 * 60;

/** The phone waits at most this long for a helper pass, then tries phone to phone only.
 *  25 Dec 2026: was 2.5 s. Our server (USA) checks the call with the database (Asia) before it asks Cloudflare, which
 *  can take more than 2.5 s; the phone then gave up on the helper and the call failed on networks that need it. */
export const RELAY_PASS_WAIT_MS = 8000;

export type RelayState = "ok" | "near" | "reached" | "unknown";

/** Warning steps (percent of the monthly cap). 100 = the cap is reached. */
export const WARN_STEPS = [50, 75, 90] as const;

/** Which warning steps this month's use has passed (100 when the cap is reached). */
export function stepsPassed(pct: number, state: RelayState): number[] {
  const out: number[] = WARN_STEPS.filter((s) => pct >= s);
  if (state === "reached") out.push(100);
  return out;
}

export type RelayPass = { iceServers: RTCIceServer[]; ttl: number; username: string | null; forceRelay: boolean };

const ICE_URL = /^(stun|turns?):[a-z0-9.\-]+(:\d{2,5})?(\?transport=(udp|tcp))?$/i;

/** Keep only well-formed STUN/TURN entries from the provider's answer (anything odd is dropped). */
export function cleanIceServers(v: unknown): RTCIceServer[] {
  // Cloudflare's current answer is a list; its older one was a single entry. Both are accepted.
  const raw0 = v && typeof v === "object" ? (v as { iceServers?: unknown }).iceServers : undefined;
  const list: unknown[] = Array.isArray(raw0) ? raw0 : raw0 && typeof raw0 === "object" ? [raw0] : [];
  const out: RTCIceServer[] = [];
  for (const s of list) {
    if (!s || typeof s !== "object") continue;
    const raw = (s as { urls?: unknown }).urls;
    const urls = (Array.isArray(raw) ? raw : [raw]).filter((u): u is string => typeof u === "string" && ICE_URL.test(u));
    if (!urls.length) continue;
    const turn = urls.some((u) => /^turns?:/i.test(u));
    const { username, credential } = s as { username?: unknown; credential?: unknown };
    if (turn) {
      if (typeof username !== "string" || typeof credential !== "string" || !username || !credential) continue;
      out.push({ urls, username, credential });
    } else out.push({ urls });
  }
  return out;
}

/** The helper pass's user name (needed to cancel the pass when the call ends). Not a secret on its own. */
export function passUsername(servers: RTCIceServer[]): string | null {
  const t = servers.find((s) => typeof s.username === "string" && s.username);
  return t?.username ? String(t.username) : null;
}

type StatLike = { id?: string; type?: string; state?: string; nominated?: boolean; selected?: boolean; localCandidateId?: string; remoteCandidateId?: string; candidateType?: string; selectedCandidatePairId?: string };

/**
 * Did this connection go through the helper? Looks only at the TYPE of the chosen route ("relay" or not), never at an
 * address. Works with the stats report a browser gives (a Map-like list).
 */
export function wentThroughHelper(stats: Iterable<StatLike> | { forEach: (fn: (s: StatLike) => void) => void }): boolean | null {
  const all: StatLike[] = [];
  if (typeof (stats as { forEach?: unknown }).forEach === "function") (stats as { forEach: (fn: (s: StatLike) => void) => void }).forEach((s) => all.push(s));
  else for (const s of stats as Iterable<StatLike>) all.push(s);
  const byId = new Map(all.filter((s) => s.id).map((s) => [s.id as string, s]));
  const transport = all.find((s) => s.type === "transport" && s.selectedCandidatePairId);
  const pair = (transport && byId.get(transport.selectedCandidatePairId as string))
    ?? all.find((s) => s.type === "candidate-pair" && s.selected)
    ?? all.find((s) => s.type === "candidate-pair" && s.nominated && s.state === "succeeded");
  if (!pair) return null;
  const local = pair.localCandidateId ? byId.get(pair.localCandidateId) : undefined;
  const remote = pair.remoteCandidateId ? byId.get(pair.remoteCandidateId) : undefined;
  if (!local && !remote) return null;
  return local?.candidateType === "relay" || remote?.candidateType === "relay";
}

/** Money for the admin screen: "₱12.40 of ₱500 (2%)". */
export function capLine(usedPhp: number, capPhp: number): string {
  const pct = capPhp > 0 ? Math.min(100, Math.round((usedPhp / capPhp) * 100)) : 100;
  const peso = (n: number) => `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `${peso(usedPhp)} of ${peso(capPhp)} (${pct}%)`;
}

export const RELAY_STATE_TEXT: Record<RelayState, string> = {
  ok: "Under the cap.",
  near: "Half the cap or more is used. New calls still use the helper until the cap is reached.",
  reached: "Cap reached. No new calls use the helper until next month. Phone-to-phone calls and text chat keep working.",
  unknown: "The numbers are missing, so the helper is paused to be safe. Phone-to-phone calls and text chat keep working.",
};

/** The admins' warning (Inbox, phone, email). Numbers only, no names. */
export function capWarning(step: number, line: string) {
  return step >= 100
    ? { title: "Call helper: monthly cap reached", body: `${line}. New calls no longer use the helper until next month. Text chat and phone-to-phone calls keep working.` }
    : { title: `Call helper: ${step}% of this month's cap used`, body: `${line}. Calls still work. Check Admin > Chat launch.` };
}
