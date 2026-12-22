import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mediaUrl } from "@/lib/content";
import { memberCards } from "@/lib/people";

// Business cards, member photos and mutual Friends (database update 0064). Every helper returns an empty answer before
// that update, so the pages keep working (initials instead of photos, no mutual Friends, the card falls back to the
// basic member card from member_cards).

export type BusinessCardData = {
  id: string; member_code: string; name: string; photo: string | null; member_type: string | null; tier: string | null;
  member_since: string; city: string | null; province: string | null; industries: string[]; business_stage: string | null;
  chapter: { id: string; name: string } | null;
  business: { name: string; slug: string; sector: string | null; subsector: string | null; description: string | null; logo: string | null;
    photo: string | null; verified: boolean; city: string | null; province: string | null } | null;
  business_count: number; minisites: { slug: string; name: string; category: string | null }[];
  friends: number; followers: number; following: number; groups: number; posts: number; group_buys: number;
  points_earned: number; follows_you: boolean; is_me: boolean;
  /** false when the card came from the older member_cards (before 0064): counts and photo are unknown. */
  full: boolean;
};

const KEY = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|FP-[0-9]{1,12})$/i;
export const isCardKey = (v: string) => KEY.test(v);

export { cardHref } from "@/lib/card-links";

/** One member's business card, by member id or member code. null when not found, blocked or not active. */
export async function businessCard(supabase: SupabaseClient, key: string): Promise<BusinessCardData | null> {
  if (!isCardKey(key)) return null;
  const { data, error } = await supabase.rpc("member_business_card", { p_key: key });
  if (!error) {
    if (!data) return null;
    const d = data as Omit<BusinessCardData, "full">;
    return { ...d, photo: mediaUrl(d.photo), industries: d.industries ?? [], minisites: d.minisites ?? [], full: true,
      points_earned: Number(d.points_earned) || 0 };
  }
  // Before 0064: the basic card (name, business page, place) for an id.
  if (!/^[0-9a-f-]{36}$/i.test(key)) return null;
  const c = (await memberCards(supabase, [key])).get(key);
  if (!c) return null;
  return { id: c.id, member_code: "", name: c.name, photo: null, member_type: null, tier: null, member_since: "", city: c.city, province: c.province,
    industries: [], business_stage: null, chapter: null,
    business: c.slug ? { name: c.name, slug: c.slug, sector: c.sector, subsector: null, description: null, logo: null, photo: null, verified: false, city: c.city, province: c.province } : null,
    business_count: c.slug ? 1 : 0, minisites: [], friends: 0, followers: 0, following: 0, groups: 0, posts: 0, group_buys: 0, points_earned: 0,
    follows_you: false, is_me: false, full: false };
}

/** The best photo for each member (own photo, business logo, business photo, sign-in photo). Empty before 0064. */
export async function memberPhotos(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)].slice(0, 100);
  if (!unique.length) return new Map();
  const { data, error } = await supabase.rpc("member_photos", { ids: unique });
  const out = new Map<string, string>();
  for (const r of (error ? [] : data ?? []) as { id: string; photo: string | null }[]) {
    const url = mediaUrl(r.photo);
    if (url) out.set(r.id, url);
  }
  return out;
}

export type Mutual = { count: number; faces: { id: string; name: string; photo: string | null }[] };

/** Mutual Friends with each member, with up to 3 faces each. Empty before 0064. */
export async function mutualFriends(supabase: SupabaseClient, ids: string[]): Promise<Map<string, Mutual>> {
  const unique = [...new Set(ids)].slice(0, 100);
  if (!unique.length) return new Map();
  const { data, error } = await supabase.rpc("mutual_friends", { ids: unique });
  const rows = (error ? [] : data ?? []) as { id: string; mutual: number; sample: string[] | null }[];
  const faceIds = [...new Set(rows.flatMap((r) => r.sample ?? []))];
  const [names, photos] = await Promise.all([memberCards(supabase, faceIds), memberPhotos(supabase, faceIds)]);
  return new Map(rows.map((r) => [r.id, {
    count: Number(r.mutual) || 0,
    faces: (r.sample ?? []).map((f) => ({ id: f, name: names.get(f)?.name ?? "FLAME PH member", photo: photos.get(f) ?? null })),
  }]));
}

/** Who follows the viewer (one-way). The database already lets a member read their own followers (0016). */
export async function followerIds(supabase: SupabaseClient, me: string): Promise<Set<string>> {
  const { data, error } = await supabase.from("member_follows").select("follower_id").eq("followee_id", me).limit(500);
  return new Set(error ? [] : (data ?? []).map((r) => r.follower_id as string));
}
