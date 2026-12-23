import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { readSiteCall, switchOn, userForSub, validSub } from "@/lib/ecosystem-sso";
import { isChatSource } from "@/lib/linked-threads";
import { unreadChatsFor } from "@/lib/member-shell-data";
import { myChatSwitches } from "@/lib/chat-switches-server";

/**
 * One member's unread chat total across the ecosystem (FLAME PH messages plus chats on the other sites), so every site
 * can show the same number on its "All chats" link (Phase 2, one inbox).
 * Server-to-server only (POST, no CORS), signed with the calling site's own key, single use, at most 5 minutes old.
 *   POST { client, token }   token purpose "chat-unread", claims { sub }   →   { unread }
 * Only a number goes back: no names, no titles, no message text. Unknown members and the "chats" off switch answer 0.
 * Sites should keep the answer for a minute or more (120 calls a minute per site). Needs database update 0067.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "chat-unread");
  if (!call || !isChatSource(call.client)) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  const headers = { "Cache-Control": "no-store" };
  if (!validSub(call.claims.sub) || !(await switchOn(admin, "chats"))) return NextResponse.json({ unread: 0 }, { headers });
  const userId = await userForSub(admin, call.client, call.claims.sub);
  if (!userId) return NextResponse.json({ unread: 0 }, { headers });
  // The same number as the member's own top bar on flameph.org (src/lib/unread-count.ts): chats with something new, so a
  // chat already answered doesn't count (23 Dec 2026). Before, this counted single messages with unread_chats_for().
  try {
    const unread = await unreadChatsFor(admin, userId, () => myChatSwitches(admin, userId));
    return NextResponse.json({ unread }, { headers });
  } catch {
    return NextResponse.json({ unread: 0 }, { headers });
  }
}
