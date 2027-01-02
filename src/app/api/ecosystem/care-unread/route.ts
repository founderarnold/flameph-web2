import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { readSiteCall, switchOn, userForSub, validSub } from "@/lib/ecosystem-sso";

/**
 * How many messages wait for one member in each of their WeCare care circle chats, so that WeCare can show "New message"
 * with one button that opens it. Server-to-server only, signed by WeCare, single use.
 *   POST { client: "wecare", token }   token purpose "care-unread", claims { sub }   →   { chats: [{ ref, unread }] }
 * Only numbers and WeCare's own codes go back: no names and no message text. Needs database update 0089.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "care-unread");
  if (!call || call.client !== "wecare") return NextResponse.json({ error: "bad_request" }, { status: 401 });
  // Its own allowance, so that looking for messages can never use up the one for opening a chat.
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}:unread` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  const userId = validSub(call.claims.sub) && (await switchOn(admin, "chats")) ? await userForSub(admin, call.client, call.claims.sub) : null;
  const { data, error } = userId ? await admin.rpc("care_unread", { p_user: userId }) : { data: [], error: null };
  if (error) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  return NextResponse.json({ chats: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
