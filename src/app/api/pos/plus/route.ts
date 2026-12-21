import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifySiteMessage } from "@/lib/sso";
import { POINT_UNLOCKS, pointUnlocks } from "@/lib/ecosystem-points";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const POS_PLUS = POINT_UNLOCKS.find((u) => u.key === "pos_plus")!;

/**
 * POS Plus (owner, 21 Dec 2026). FLAME POS asks, server to server, whether a business owner's FLAME PH points unlock
 * POS Plus: { token } signed with FLAME POS's own sign-in secret (SSO_SECRET_FLAMEPOS), typ "plus", claims
 * { owner_email }. Answers { matched, unlocked, min, toGo } and nothing else about the member.
 * The basic POS stays free and unlimited for everyone; Plus only adds extra reports and tools.
 */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 8_000) return json({ error: "too_large" }, 413);
  const token = String((await req.json().catch(() => null))?.token ?? "");
  const msg = verifySiteMessage("flamepos", "plus", token);
  if (!msg) return json({ error: "bad_signature" }, 401);
  const email = String(msg.owner_email ?? "").trim().toLowerCase().slice(0, 200);
  if (!EMAIL.test(email)) return json({ error: "bad_message" }, 400);
  const admin = createAdminClient();
  if (!admin) return json({ error: "unavailable" }, 503);
  const { data: userId, error } = await admin.rpc("member_id_for_verified_email", { p_email: email });
  if (error) return json({ error: "unavailable" }, 503);
  if (!userId) return json({ matched: false, unlocked: false, min: POS_PLUS.min, toGo: POS_PLUS.min });
  const { data: profile } = await admin.from("profiles").select("status").eq("id", userId).maybeSingle();
  if (profile?.status !== "active") return json({ matched: false, unlocked: false, min: POS_PLUS.min, toGo: POS_PLUS.min });
  const { data: pts, error: pErr } = await admin.rpc("member_points_raw", { uid: userId });
  if (pErr) return json({ error: "unavailable" }, 503);
  const earned = Number((Array.isArray(pts) ? pts[0] : pts)?.earned ?? 0);
  const u = pointUnlocks(earned).find((x) => x.key === "pos_plus")!;
  return json({ matched: true, unlocked: u.unlocked, min: u.min, toGo: u.toGo });
}
