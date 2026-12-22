import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { shareConf, type ShareConf, type ShareSite } from "@/lib/share-earn";

// Share and earn on the server (0063). Every write goes through the database functions with the server key, after the
// website has checked who is signed in; the browser never writes points, links or campaigns.

/** A random first-party id for this phone or computer, kept 1 year. Only its hash is stored, and only to stop a member
 *  earning from their own device (sharer or sponsor opening the same link). Never used for anything else. */
export const DEVICE_COOKIE = "flame_dev";
export async function deviceHash(create = false): Promise<string | null> {
  const jar = await cookies();
  let id = jar.get(DEVICE_COOKIE)?.value ?? "";
  if (!/^[A-Za-z0-9_-]{22,64}$/.test(id)) {
    if (!create) return null;
    id = randomBytes(18).toString("base64url");
    try { jar.set(DEVICE_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 365 * 86400, path: "/" }); }
    catch { return null; } // a page (not an action) can't set cookies
  }
  return createHash("sha256").update(`flame-device:${id}`).digest("hex");
}

export async function loadShareConf(admin: SupabaseClient | null = createAdminClient()): Promise<ShareConf> {
  if (!admin) return shareConf(null);
  const { data } = await admin.from("settings").select("value").eq("key", "share_earn").maybeSingle();
  return shareConf(data?.value ?? null);
}

export type Offer = {
  id: string; business_name: string; business_slug: string; site: ShareSite; title: string; blurb: string; dest_url: string;
  visit_points: number; sale_points: number; pool_left: number; created_at: string;
};
/** Live campaigns (all, or one site's). Empty before 0063 or while the switch is off. */
export async function liveOffers(site?: ShareSite): Promise<Offer[]> {
  const admin = createAdminClient();
  if (!admin) return [];
  const { data, error } = await admin.rpc("share_discover", { p_site: site ?? null });
  return error ? [] : ((data ?? []) as Offer[]);
}

export type ShareEvent = { idem_key: string; event_type: string; points: number; status: string; created_at: string; ready_at: string | null; approved_at: string | null; voided_at: string | null; reason: string | null; campaign_id: string | null };
/** The member's own Share and earn rewards (row level security: own rows only). */
export async function myShareEvents(supabase: SupabaseClient, uid: string) {
  const { data, error } = await supabase.from("ecosystem_point_events")
    .select("idem_key, event_type, points, status, created_at, ready_at, approved_at, voided_at, reason, campaign_id")
    .eq("user_id", uid).eq("client", "share").order("created_at", { ascending: false }).limit(100);
  const rows = error ? [] : ((data ?? []) as ShareEvent[]);
  const pending = rows.filter((r) => r.status === "pending");
  return {
    rows,
    pending: pending.reduce((s, r) => s + Number(r.points || 0), 0),
    nextReady: pending.map((r) => r.ready_at).filter(Boolean).sort()[0] ?? null,
    approved: rows.filter((r) => r.status === "counted").reduce((s, r) => s + Number(r.points || 0), 0),
    ok: !error,
  };
}

/** Distinct campaigns this member shared today (Philippine time). */
export async function sharedToday(supabase: SupabaseClient, uid: string) {
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const { count } = await supabase.from("share_daily").select("campaign_id", { count: "exact", head: true }).eq("member_id", uid).eq("day", today);
  return count ?? 0;
}

/** Campaign names for the member's history (live and past campaigns are readable; 0063 policy). */
export async function campaignTitles(supabase: SupabaseClient, ids: string[]) {
  const uniq = [...new Set(ids.filter(Boolean))].slice(0, 100);
  if (!uniq.length) return new Map<string, string>();
  const { data } = await supabase.from("share_campaigns").select("id, title").in("id", uniq);
  return new Map(((data ?? []) as { id: string; title: string }[]).map((c) => [c.id, c.title]));
}
