import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifySiteMessage } from "@/lib/sso";
import { PAGES_CLIENT } from "@/lib/minisites";
import { MINISITE_PASS, minisitePass } from "@/lib/ecosystem-points";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Mini website Plus (owner, 21 Dec 2026). The FlamePH Pages app asks, server to server, whether a member qualifies for
 * the free 30-day Basic pass: { token } signed with the Pages app's own sign-in secret (SSO_SECRET_FLAMEPHPAGES), typ
 * "pass", claims { owner_email }. Answers { matched, unlocked, active, days, last30, toUnlock, toRenew } and nothing
 * else about the member. The Pages app starts or renews the pass when `active` is true and otherwise lets it run out.
 *   unlocked  300+ points earned in total;  active  unlocked and 50+ points earned in the last 30 days.
 */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 8_000) return json({ error: "too_large" }, 413);
  const token = String((await req.json().catch(() => null))?.token ?? "");
  const msg = verifySiteMessage(PAGES_CLIENT, "pass", token);
  if (!msg) return json({ error: "bad_signature" }, 401);
  const email = String(msg.owner_email ?? "").trim().toLowerCase().slice(0, 200);
  if (!EMAIL.test(email)) return json({ error: "bad_message" }, 400);
  const admin = createAdminClient();
  if (!admin) return json({ error: "unavailable" }, 503);

  const { data: userId, error } = await admin.rpc("member_id_for_verified_email", { p_email: email });
  if (error) return json({ error: "unavailable" }, 503);
  if (!userId) return json({ matched: false });
  const { data: profile } = await admin.from("profiles").select("status").eq("id", userId).maybeSingle();
  if (profile?.status !== "active") return json({ matched: false });
  const since = new Date(Date.now() - MINISITE_PASS.days * 86400000).toISOString();
  const [{ data: pts, error: pErr }, { data: recent }] = await Promise.all([
    admin.rpc("member_points_raw", { uid: userId }),
    admin.from("ecosystem_point_events").select("points").eq("user_id", userId).eq("status", "counted").gte("created_at", since).limit(2000),
  ]);
  if (pErr) return json({ error: "unavailable" }, 503);
  const earned = Number((Array.isArray(pts) ? pts[0] : pts)?.earned ?? 0);
  const last30 = ((recent ?? []) as { points: number }[]).reduce((s, r) => s + Number(r.points || 0), 0);
  return json({ matched: true, days: MINISITE_PASS.days, ...minisitePass(earned, last30) });
}
