import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { readSiteCall, switchOn, userForSub, validSub } from "@/lib/ecosystem-sso";

/**
 * How many messages wait for one member in each of their WeCare care circle chats, so that WeCare can show "New message"
 * with one button that opens it, and in which of them a call is ringing for that member now, so that it can show "Answer".
 * Server-to-server only, signed by WeCare, single use.
 *   POST { client: "wecare", token }   token purpose "care-unread", claims { sub }   →   { chats: [{ ref, unread }], ringing: [ref] }
 * Only numbers and WeCare's own codes go back: no names and no message text. Needs database updates 0089 and 0090.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "care-unread");
  if (!call || call.client !== "wecare") return NextResponse.json({ error: "bad_request" }, { status: 401 });
  if (!validSub(call.claims.sub)) return NextResponse.json({ chats: [], ringing: [] }, { headers: { "Cache-Control": "no-store" } });
  // One allowance per member, so that many open phones can never hide a ringing call from each other.
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}:unread:${call.claims.sub}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  const userId = (await switchOn(admin, "chats")) ? await userForSub(admin, call.client, call.claims.sub) : null;
  if (!userId) return NextResponse.json({ chats: [], ringing: [] }, { headers: { "Cache-Control": "no-store" } });
  const [unread, rings] = await Promise.all([admin.rpc("care_unread", { p_user: userId }), admin.rpc("care_ringing", { p_user: userId })]);
  if (unread.error) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  // Before 0090 there is no care_ringing: the messages still show.
  const ringing = rings.error ? [] : ((rings.data ?? []) as { ref: string }[]).map((r) => r.ref);
  return NextResponse.json({ chats: unread.data ?? [], ringing }, { headers: { "Cache-Control": "no-store" } });
}
