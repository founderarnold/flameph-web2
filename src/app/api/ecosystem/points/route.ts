import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { log, readSiteCall, switchOn, userForSub, validSub } from "@/lib/ecosystem-sso";
import { pointLevel, pointUnlocks, POINT_SOURCES } from "@/lib/ecosystem-points";

const HUB = "https://www.flameph.org";

/**
 * A member's own FLAME PH points, for another FLAME PH site to show that member (NegosyoDepot's Me tab). Server-to-server
 * only, signed with the site's key, single use (readSiteCall). The site shows the answer only to that signed-in member.
 *   POST { client, token }   token purpose "points", claims { sub }
 * Answers { found, balance, earned, level, unlocks, fromSite, code, invite, redeem } or { found: false }.
 *   level     the points level (by points earned in total) and how many points to the next one
 *   unlocks   the Plus extras points unlock (0061): [{ key, name, min, unlocked, toGo, live }]
 *   fromSite  points counted from this site's events
 *   code      the member's FLAME PH member code, so the site can show the member their own invite link
 *   invite    that invite link on flameph.org; redeem: the Rewards page
 * Logged as 'points_check'. The "points" switch turns it off.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "points");
  if (!call || !POINT_SOURCES.includes(call.client)) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  const sub = call.claims.sub;
  if (!validSub(sub)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const none = () => NextResponse.json({ found: false }, { headers: { "Cache-Control": "no-store" } });
  if (!(await switchOn(admin, "points"))) return none();

  const userId = await userForSub(admin, call.client, sub);
  if (!userId) return none();
  const [{ data: profile }, { data: pts, error }, { data: site }] = await Promise.all([
    admin.from("profiles").select("status, member_code").eq("id", userId).maybeSingle(),
    admin.rpc("member_points_raw", { uid: userId }),
    admin.from("ecosystem_point_events").select("points").eq("user_id", userId).eq("client", call.client).eq("status", "counted"),
  ]);
  if (profile?.status !== "active") return none();
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
  const row = (Array.isArray(pts) ? pts[0] : pts) as { earned?: number; balance?: number } | null;
  const earned = Number(row?.earned ?? 0), balance = Number(row?.balance ?? 0);
  const code = typeof profile.member_code === "string" && /^FP-\d{1,10}$/.test(profile.member_code) ? profile.member_code : null;
  await log(admin, call.client, userId, "points_check", ["balance", "level", "member_code"], "ok");
  return NextResponse.json({
    found: true, balance, earned, level: pointLevel(earned), unlocks: pointUnlocks(earned),
    fromSite: ((site ?? []) as { points: number }[]).reduce((s, x) => s + Number(x.points || 0), 0),
    code, invite: code ? `${HUB}/join?ref=${code}` : null, redeem: `${HUB}/account/rewards`,
  }, { headers: { "Cache-Control": "no-store" } });
}
