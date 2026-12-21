import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { ecoTarget, goHref } from "@/lib/ecosystem";
import { notify } from "@/lib/notify";
import { cleanAlert, SITE_ALERT_SOURCES, type AlertResult } from "@/lib/site-alerts";

/**
 * Short alerts from another FLAME PH site (today only NegosyoDepot) in a member's Workspace → Inbox, so members check
 * one place. The Workspace inbox badge counts them like any other unread notice.
 * Server-to-server only (POST, no CORS), signed with the calling site's own key, single use, at most 5 minutes old
 * (readSiteCall).
 *   POST { client, token }   token purpose "site-alert", claims { alerts: [{ sub, from?, ref, title, text?, path }] }
 *   sub   the site's private code for the member to alert (exists only after that member signed in to the site)
 *   from  the site's private code for the member who did it (optional; used only to respect blocks)
 *   ref   the site's own id for this alert: the same ref twice adds nothing (safe to retry)
 *   title / text  a short title and one short line. No message content: the site sends only what kind of thing
 *         happened and on which listing; links and web addresses are refused.
 *   path  where on the site to open, from a fixed list (/#/inbox or /#/inbox/<kind>/<id>). The alert links to
 *         flameph.org/go/negosyodepot, which signs the member in there and opens that page.
 * Respects the member's choices in Settings ("Alerts from NegosyoDepot and FLAME POS": phone ON, email OFF by default), blocks,
 * the "alerts" off switch, at most 10 alerts a call, 120 calls a minute per site and 30 alerts an hour per member.
 * Every alert and every refusal is written to ecosystem_access_log (purpose 'site_alert').
 * Needs database update 0058; before it, every alert answers "failed" and the site keeps it to try again.
 */
const FIELDS = ["title", "text", "link"];

export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "site-alert");
  if (!call || !SITE_ALERT_SOURCES.includes(call.client)) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });

  const list = Array.isArray(call.claims.alerts) ? call.claims.alerts.slice(0, 10) : [];
  const on = await switchOn(admin, "alerts");
  const results: { ref: string; result: AlertResult }[] = [];

  for (const raw of list) {
    const a = cleanAlert(raw);
    const ref = a.ok ? a.ref : String((raw as { ref?: unknown })?.ref ?? "").slice(0, 100);
    if (!a.ok) { results.push({ ref, result: "invalid" }); await log(admin, call.client, null, "site_alert", [], "refused", `invalid ${a.reason}`); continue; }
    if (!on) { results.push({ ref, result: "off" }); continue; }
    const userId = await userForSub(admin, call.client, a.sub);
    if (!userId) { results.push({ ref, result: "unknown_member" }); await log(admin, call.client, null, "site_alert", [], "refused", "unknown_member"); continue; }
    const target = ecoTarget(call.client, a.path);
    if (!target) { results.push({ ref, result: "invalid" }); await log(admin, call.client, userId, "site_alert", [], "refused", "path"); continue; }

    const { data: profile } = await admin.from("profiles").select("status").eq("id", userId).maybeSingle();
    if (profile?.status !== "active") { results.push({ ref, result: "skipped" }); await log(admin, call.client, userId, "site_alert", [], "refused", "not_active"); continue; }
    if (a.from) {
      const actor = await userForSub(admin, call.client, a.from);
      if (actor) {
        const { data: blocks } = await admin.from("member_blocks").select("blocker_id")
          .or(`and(blocker_id.eq.${userId},blocked_id.eq.${actor}),and(blocker_id.eq.${actor},blocked_id.eq.${userId})`).limit(1);
        if (blocks?.length) { results.push({ ref, result: "skipped" }); await log(admin, call.client, userId, "site_alert", [], "refused", "blocked"); continue; }
      }
    }
    // Already added (a retry): answer "duplicate" before it counts against the member's hourly limit.
    const { data: seen, error: seenError } = await admin.from("member_notifications").select("id").eq("user_id", userId).eq("source", call.client).eq("ref", a.ref).limit(1);
    if (seenError) { results.push({ ref, result: "failed" }); continue; }
    if (seen?.length) { results.push({ ref, result: "duplicate" }); continue; }
    const perMember = await checkRateLimit(req, "site_alert", { identifier: `${call.client}:${userId}` });
    if (perMember && !perMember.allowed) { results.push({ ref, result: "limited" }); await log(admin, call.client, userId, "site_alert", [], "refused", "member_limit"); continue; }

    const url = goHref(call.client as "negosyodepot", a.path, "to read your NegosyoDepot inbox");
    const { data: added, error } = await admin.from("member_notifications")
      .upsert({ user_id: userId, kind: "site", title: a.title, body: a.text, url, source: call.client, ref: a.ref }, { onConflict: "user_id,source,ref", ignoreDuplicates: true })
      .select("id");
    if (error) { results.push({ ref, result: "failed" }); continue; }
    if (!added?.length) { results.push({ ref, result: "duplicate" }); continue; }
    // Phone alert and email follow the member's choices; the in-app row is already saved above.
    await notify(userId, "sites", {
      title: a.title, body: a.text ?? undefined, url, inApp: false, tag: `${call.client}:${a.path}`,
      email: { subject: a.title, text: `${a.text ?? a.title}\n\nThe message itself stays on NegosyoDepot. Open it from your FLAME PH Inbox.` },
    });
    await log(admin, call.client, userId, "site_alert", FIELDS, "ok", a.ref);
    results.push({ ref, result: "added" });
  }
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
