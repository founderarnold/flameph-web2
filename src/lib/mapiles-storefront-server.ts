import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mediaUrl } from "@/lib/content";
import { OFFERS, kindText, matches, pageOf, placeText, priceText, propertyPath, readFilter, sqm } from "@/lib/properties";
import { getPartner, isPropertyPartner, liveProperties } from "@/lib/properties-server";
import { partnerTag, withReferrer } from "@/lib/property-referral";
import { partnerRoleOf } from "@/lib/property-referral-server";
import { agentCode, captionNote } from "@/lib/real-estate-roles";

// "All Mapiles properties on my MarketplacePH storefront" (owner, 29 Dec 2026). The choice is one private settings row per
// partner. MarketplacePH asks for the list each time (kept there about 10 minutes), so nothing is copied and it always
// agrees with flameph.org.

const keyOf = (userId: string) => `mapiles_storefront:${userId}`;

export async function storefrontOn(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await db.from("settings").select("value").eq("key", keyOf(userId)).maybeSingle();
  return (data?.value as { on?: unknown } | null)?.on === true;
}
export async function setStorefront(db: SupabaseClient, userId: string, on: boolean): Promise<boolean> {
  const q = on ? db.from("settings").upsert({ key: keyOf(userId), value: { on: true }, is_public: false, updated_at: new Date().toISOString() }) : db.from("settings").delete().eq("key", keyOf(userId));
  return !(await q).error;
}

/** Mapiles photos can be 3 MB. MarketplacePH gets the small copy that flameph.org already makes for its own list. */
const small = (url: string | null | undefined) => (url && /^https:/.test(url) ? `https://www.flameph.org/_next/image?${new URLSearchParams({ url, w: "640", q: "75" })}` : null);

export type FeedAsk = { page?: unknown; q?: unknown; type?: unknown; offer?: unknown; province?: unknown; max?: unknown; size?: unknown };
/** Only what every visitor of flameph.org already sees. Null: this member did not turn it on, or is not an approved partner (any more). */
export async function storefrontFeed(db: SupabaseClient, userId: string, ask: FeedAsk) {
  if (!(await storefrontOn(db, userId)) || !(await isPropertyPartner(db, userId))) return null;
  const [all, partner, role, { data: me }] = await Promise.all([liveProperties(), getPartner(), partnerRoleOf(db, userId), db.from("profiles").select("member_code, status").eq("id", userId).maybeSingle()]);
  if (me?.status && me.status !== "active") return null;
  const f = readFilter(Object.fromEntries(Object.entries(ask).map(([k, v]) => [k, typeof v === "string" ? v : undefined])));
  const found = all.filter((p) => matches(p, f)), { items, at, pages } = pageOf(found, ask.page, Math.min(24, Math.max(1, Math.floor(Number(ask.size)) || 24)));
  return {
    total: all.length, found: found.length, page: at, pages, note: captionNote(partner, "en"),
    types: [...new Set(all.map(kindText))].sort(), provinces: [...new Set(all.map((p) => p.province))].sort(),
    items: items.map((p) => ({
      code: p.code, title: p.title, offer: OFFERS[p.offer], price: priceText(p), place: placeText(p), kind: kindText(p),
      size: p.floor_sqm ? `${sqm(p.floor_sqm)} floor` : p.lot_sqm ? `${sqm(p.lot_sqm)} lot` : "", photo: small(mediaUrl(p.photos[0])),
      url: `https://www.flameph.org${withReferrer(propertyPath(p.code), partnerTag(role, me?.member_code, agentCode(p.facts?.source_ref)))}`,
    })),
  };
}
