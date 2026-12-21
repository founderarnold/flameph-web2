"use server";
import { createClient } from "@/lib/supabase/server";

export type PointsNews = { points: number; last: string | null; earned: number; code: string | null };

/**
 * For the "+N points" pop-up (0061): reward points the signed-in member got since `since` (at most the last 10 minutes,
 * so an old visit never shows a big number), and their points earned in total, for the unlock card. Reads only the
 * member's own rows (row level security). Null when signed out or before the points update.
 */
export async function pointsSince(since: string): Promise<PointsNews | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return null;
  const floor = Date.now() - 10 * 60 * 1000;
  const t = Date.parse(typeof since === "string" ? since.slice(0, 40) : "");
  const from = new Date(Number.isFinite(t) ? Math.max(t, floor) : floor).toISOString();
  const [{ data: rows }, { data: pts }, { data: prof }] = await Promise.all([
    supabase.from("ecosystem_point_events").select("points, created_at").eq("user_id", user.id).eq("status", "counted")
      .gt("created_at", from).order("created_at", { ascending: false }).limit(50),
    supabase.rpc("member_points"),
    supabase.from("profiles").select("member_code").eq("id", user.id).maybeSingle(),
  ]);
  const list = (rows ?? []) as { points: number; created_at: string }[];
  const row = (Array.isArray(pts) ? pts[0] : pts) as { earned?: number } | null;
  const code = typeof prof?.member_code === "string" && /^FP-\d{1,10}$/.test(prof.member_code) ? prof.member_code : null;
  return { points: list.reduce((s, r) => s + Number(r.points || 0), 0), last: list[0]?.created_at ?? null, earned: Number(row?.earned ?? 0), code };
}
