import { NextResponse } from "next/server";
import { after } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { isShareSite, storyCaption } from "@/lib/shared-stories";
import { storyReplyText } from "@/lib/stories";
import { cleanStoryAction, storyActionError } from "@/lib/story-actions";
import { alertStoryReply } from "@/lib/story-reply-alert";

/**
 * A heart or a reply on a story, sent from another FLAME PH site (0072, owner 23 Dec 2026): the member stays on
 * MarketplacePH, NegosyoDepot or Manager's Pizza, and it is saved here exactly as if they had tapped on flameph.org.
 * Server-to-server only (POST, no CORS), signed with the calling site's own key, single use, at most 5 minutes old
 * (readSiteCall), for a member who signed in to that site with FLAME PH.
 *   POST { client, token }   token purpose "story-action", claims { sub, post, action: "react" | "unreact" | "reply",
 *                            kind?: "like" | "love" | "helpful", text?: up to 500 characters }
 * Only posts whose author shared them to that site, at most 3 days old. Every chat rule still applies (blocks, mute,
 * rate limits, blocked words): the database function acts as the member (site_story_action, 0072).
 * Answers { ok: true } or { ok: false, error: <code> }. Respects the "stories" off switch. Every call is logged
 * (purpose 'story_action'). Never returns message text or anybody's id.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "story-action");
  if (!call || !isShareSite(call.client)) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 401 });
  const site = call.client;
  const a = cleanStoryAction(call.claims);
  if (!a.ok) {
    await log(admin, site, null, "story_action", [], "refused", `invalid ${a.reason}`);
    return NextResponse.json({ ok: false, error: a.reason === "empty" ? "empty" : "bad_request" }, { status: 400 });
  }
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `story:${site}:${a.sub}` });
  if (limit && !limit.allowed) return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  if (!(await switchOn(admin, "stories"))) return NextResponse.json({ ok: false, error: "off" });
  const userId = await userForSub(admin, site, a.sub);
  if (!userId) return NextResponse.json({ ok: false, error: "unknown_member" });

  let value: string | null = null;
  if (a.action === "react") value = a.kind;
  if (a.action === "reply") {
    // The same chat message flameph.org sends (it says which story it answers). Only the post's first words are read.
    const { data: post } = await admin.from("feed_posts").select("body").eq("id", a.post).maybeSingle();
    value = storyReplyText(a.text, storyCaption((post as { body?: string } | null)?.body), a.post);
  }
  const { data, error } = await admin.rpc("site_story_action", { p_site: site, p_member: userId, p_post: a.post, p_action: a.action, p_value: value });
  if (error) {
    const code = storyActionError(error.message);
    await log(admin, site, userId, "story_action", [a.action], "refused", code);
    return NextResponse.json({ ok: false, error: code });
  }
  await log(admin, site, userId, "story_action", [a.action], "ok", a.post);
  if (a.action === "reply" && typeof data === "string" && value) {
    const conv = data, body = value;
    after(() => alertStoryReply(admin, userId, conv, body));
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
