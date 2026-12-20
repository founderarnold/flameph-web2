import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { cleanPointEvent, POINT_SOURCES, type PointResult } from "@/lib/ecosystem-points";

/**
 * Reward points for what a member did on another FLAME PH site (today only NegosyoDepot). FLAME PH stays the only
 * points balance: the site reports the event, the database decides the points and the caps (0059), and member_points()
 * counts it. Server-to-server only (POST, no CORS), signed with the calling site's own key, single use, at most
 * 5 minutes old (readSiteCall).
 *   POST { client, token }   token purpose "point-event", claims { events: [...] } (at most 10)
 *     earn  { key, sub, type, source }   key: the site's own id for the event (the same key twice adds nothing);
 *                                        sub: the site's private code for the member; type: see SITE_POINTS;
 *                                        source: the site's id for the record (a listing, a quote, a deal)
 *     void  { key, sub, void: true }     the event no longer stands (a quote withdrawn): its points drop out
 * Answers { results: [{ key, result, points }] }. result: added, duplicate, capped, voided, already, missing, invalid,
 * off, unknown_member, skipped (account not active) or failed (try again later).
 * Every event is written to ecosystem_access_log (purpose 'point_event'). The "points" switch turns it all off.
 * Needs database update 0059; before it, every event answers "failed" and the site keeps it to try again.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "point-event");
  if (!call || !POINT_SOURCES.includes(call.client)) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });

  const list = Array.isArray(call.claims.events) ? call.claims.events.slice(0, 10) : [];
  const on = await switchOn(admin, "points");
  const results: { key: string; result: PointResult; points: number }[] = [];

  for (const raw of list) {
    const e = cleanPointEvent(raw);
    const key = e.ok ? e.key : String((raw as { key?: unknown })?.key ?? "").slice(0, 100);
    if (!e.ok) { results.push({ key, result: "invalid", points: 0 }); await log(admin, call.client, null, "point_event", [], "refused", `invalid ${e.reason}`); continue; }
    if (!on) { results.push({ key, result: "off", points: 0 }); continue; }
    const userId = await userForSub(admin, call.client, e.sub);
    if (!userId) { results.push({ key, result: "unknown_member", points: 0 }); await log(admin, call.client, null, "point_event", [], "refused", "unknown_member"); continue; }

    if (e.void) {
      const { data, error } = await admin.rpc("ecosystem_point_void", { p_client: call.client, p_key: e.key });
      if (error) { results.push({ key, result: "failed", points: 0 }); continue; }
      const result = (["voided", "already", "missing"].includes(String(data)) ? data : "failed") as PointResult;
      results.push({ key, result, points: 0 });
      await log(admin, call.client, userId, "point_event", ["event"], "ok", `${result} ${e.key}`.slice(0, 200));
      continue;
    }
    const { data: profile } = await admin.from("profiles").select("status").eq("id", userId).maybeSingle();
    if (profile?.status !== "active") { results.push({ key, result: "skipped", points: 0 }); await log(admin, call.client, userId, "point_event", [], "refused", "not_active"); continue; }
    const { data, error } = await admin.rpc("ecosystem_point_event", { p_client: call.client, p_key: e.key, p_user: userId, p_type: e.type, p_source: e.source });
    const row = (Array.isArray(data) ? data[0] : data) as { result?: string; points?: number } | null;
    if (error || !row) { results.push({ key, result: "failed", points: 0 }); continue; }
    const result = (["added", "duplicate", "capped", "voided", "invalid"].includes(String(row.result)) ? row.result : "failed") as PointResult;
    const points = result === "added" ? Math.max(0, Number(row.points) || 0) : 0;
    results.push({ key, result, points });
    await log(admin, call.client, userId, "point_event", ["event"], "ok", `${result} ${e.type} ${e.key}`.slice(0, 200));
  }
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
