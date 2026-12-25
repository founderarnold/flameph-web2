import { NextResponse } from "next/server";
import { requestClient, getSession, isAdminRole } from "@/lib/auth";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { RELAY_PASS_SECONDS, passUsername } from "@/lib/call-relay";
import { fetchRelayPass, relayNumbers, revokeRelayPass, warnOwnerIfNeeded } from "@/lib/call-relay-server";

// FLAME PH Chat calls, Phase 7 Step 7: a short-lived call helper pass, for one phone in one real call.
// POST { call }            -> { ok, iceServers, ttl, forceRelay } or { ok: false, code }
// POST { call, done, username } -> cancels that pass when the call is over (best effort).
// A pass is given only when ALL of these are true:
//   - the person is signed in, and the "Call helper" switch is on for them (Off / Pilot / Everyone in Admin > Chat launch);
//   - the call is theirs (read with THEIR sign-in, row level security), it is a voice call that is ringing (started in
//     the last 90 seconds) or just answered, and the 0075 call rules still say "ok" for that chat;
//   - this month's helper use is under the owner's cap.
// Nothing about the call is saved here, and the pass is never written to a log.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const H = { "cache-control": "no-store, private" };
const no = (code: string, status: number) => NextResponse.json({ ok: false, code }, { status, headers: H });

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { call?: unknown; done?: unknown; username?: unknown } | null;
  if (!b || typeof b.call !== "string" || !UUID.test(b.call)) return no("bad_request", 400);
  const supabase = await requestClient();
  const { data: auth } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!supabase || !auth.user) return no("signed_out", 401);

  const { data } = await supabase.from("calls").select("id, conversation_id, caller_id, callee_id, kind, status, started_at, answered_at, ended_at")
    .eq("id", b.call).maybeSingle();
  const c = data as { conversation_id: string; caller_id: string; callee_id: string; kind: string; status: string; started_at: string; answered_at: string | null } | null;
  if (!c || (c.caller_id !== auth.user.id && c.callee_id !== auth.user.id)) return no("not_found", 404);

  if (b.done === true) {
    if (typeof b.username !== "string") return no("bad_request", 400);
    const done = await revokeRelayPass(b.username);
    // A call through the helper just ended: check the spending warnings (50%, 75%, 90%, cap).
    void relayNumbers().then(warnOwnerIfNeeded);
    return NextResponse.json({ ok: true, revoked: done }, { headers: H });
  }

  const now = Date.now();
  const fresh = c.status === "ringing" ? now - new Date(c.started_at).getTime() < 90_000
    : c.status === "connected" ? Boolean(c.answered_at) && now - new Date(c.answered_at as string).getTime() < 120_000 : false;
  if (c.kind !== "voice" || !fresh) return no("not_active", 409);
  // 25 Dec 2026: the three checks below are asked of the database at the same time (they used to be one after the
  // other). Our server is in the USA and the database in Asia, so each one costs a trip; one after the other the phone
  // often gave up waiting, and calls on networks that need the helper failed. All three must still say yes.
  const [sw, { data: allowed }, { data: cap }] = await Promise.all([
    myChatSwitches(supabase, auth.user.id),
    supabase.rpc("call_permission", { p_conversation: c.conversation_id, p_kind: "voice" }),
    supabase.rpc("call_relay_state"),
  ]);
  if (!sw.on.voice_calls || !sw.on.call_relay) return no("off", 503);
  if (allowed !== "ok") return no("not_allowed", 403);
  const state = (cap as { state?: string } | null)?.state;
  // Play safe: anything but ok / near (cap reached, or numbers missing) means no new helper pass.
  if (state !== "ok" && state !== "near") {
    if (state === "reached") void relayNumbers().then(warnOwnerIfNeeded);
    return no(state === "reached" ? "cap_reached" : "cap_unknown", 503);
  }
  if (state === "near") void relayNumbers().then(warnOwnerIfNeeded);

  const wantsTest = new URL(req.url).searchParams.get("test") === "relay";
  const [iceServers, s] = await Promise.all([fetchRelayPass(RELAY_PASS_SECONDS), wantsTest ? getSession() : Promise.resolve(null)]);
  if (!iceServers) return no("helper_unavailable", 502);
  // Admins may force their own call through the helper, to test it (counted against the cap like any other call).
  const forceRelay = wantsTest && Boolean(s && isAdminRole(s.roles));
  return NextResponse.json({ ok: true, iceServers, ttl: RELAY_PASS_SECONDS, username: passUsername(iceServers), forceRelay }, { headers: H });
}
