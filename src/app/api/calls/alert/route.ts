import { NextResponse } from "next/server";
import { requestClient } from "@/lib/auth";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { createAdminClient } from "@/lib/supabase/server";
import { mergePrefs } from "@/lib/notification-prefs";
import { sendPush } from "@/lib/push";
import { CALL_ALERT_TEXT, CALL_ALERT_TTL } from "@/lib/call-lines";

// FLAME PH Chat calls, Phase 7 Step 6: the phone alert for the person being called.
// - The caller's page asks for it right after the call starts ("ring"), and again if the call ended before anyone
//   answered ("missed"). The call is read with the CALLER's own sign-in (row level security), and must be theirs.
// - The alert says only "Incoming call on FLAME PH" / "Missed call on FLAME PH". No name, no message: it can show on
//   a locked screen. It goes only to phones where the other person turned FLAME PH alerts on, and follows their
//   "Messages" alert choice in Settings.
// - The service key is used only to find the other person's alert devices and alert choices (the same job as every
//   other FLAME PH alert). It never reads a message or a call.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const no = (code: string, status: number) => NextResponse.json({ ok: false, code }, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { call?: unknown; kind?: unknown } | null;
  if (!b || typeof b.call !== "string" || !UUID.test(b.call) || (b.kind !== "ring" && b.kind !== "missed")) return no("bad_request", 400);
  const supabase = await requestClient();
  const { data: auth } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!supabase || !auth.user) return no("signed_out", 401);
  if (!(await myChatSwitches(supabase, auth.user.id)).on.voice_calls) return no("off", 503);

  const { data } = await supabase.from("calls").select("id, conversation_id, caller_id, callee_id, status, answered_at, started_at, ended_at")
    .eq("id", b.call).maybeSingle();
  const c = data as { conversation_id: string; caller_id: string; callee_id: string; status: string; answered_at: string | null; started_at: string; ended_at: string | null } | null;
  if (!c || c.caller_id !== auth.user.id) return no("not_found", 404);
  const now = Date.now();
  if (b.kind === "ring" && !(c.status === "ringing" && now - new Date(c.started_at).getTime() < 60_000)) return no("not_ringing", 409);
  if (b.kind === "missed" && !(c.status === "ended" && !c.answered_at && c.ended_at && now - new Date(c.ended_at).getTime() < 120_000)) return no("not_missed", 409);

  const admin = createAdminClient();
  if (!admin) return no("off", 503);
  const { data: prefs } = await admin.from("notification_prefs").select("*").eq("user_id", c.callee_id).maybeSingle();
  if (!mergePrefs(prefs).messages_push) return NextResponse.json({ ok: true, sent: 0 }, { headers: { "cache-control": "no-store" } });
  const text = CALL_ALERT_TEXT[b.kind];
  // The same tag for both alerts: "Missed call" replaces "Incoming call" on the phone.
  // Step 12: tapping "Incoming call" opens the chat with ?answer=<call>, which checks again that the call is still
  // ringing and still allowed (answer_call refuses otherwise) and shows "Missed call" when it is over. A ring alert is
  // kept for 60 seconds only, so a phone that was off never shows an old "Incoming call" later.
  const url = b.kind === "ring" ? `/messages/${c.conversation_id}?answer=${b.call}` : `/messages/${c.conversation_id}`;
  const sent = await sendPush(c.callee_id, { title: text.title, body: text.body, url, tag: `call-${b.call}`, urgent: b.kind === "ring" }, { ttl: CALL_ALERT_TTL[b.kind] });
  return NextResponse.json({ ok: true, sent }, { headers: { "cache-control": "no-store" } });
}
