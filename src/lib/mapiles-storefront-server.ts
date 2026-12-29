import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mediaUrl } from "@/lib/content";
import { OFFERS, PROPERTY_CODE, kindText, matches, pageOf, placeText, priceText, propertyPath, readFilter, sqm } from "@/lib/properties";
import { getPartner, liveProperties } from "@/lib/properties-server";
import { partnerTag, withReferrer } from "@/lib/property-referral";
import { isAccreditedSeller, partnerRoleOf } from "@/lib/property-referral-server";
import { FIRST_TEAM, agentCode, captionNote, licenseShows, licenseText, sellerAs } from "@/lib/real-estate-roles";

// "All Mapiles properties on my MarketplacePH storefront" (owner, 29 Dec 2026), for admins and accredited sales members. It is
// on by itself, so nobody has to find a button first; each person can take it off or show only their own. That choice is one
// private settings row per person. MarketplacePH asks for the list each time (kept there a few minutes), so nothing is copied
// and it always agrees with flameph.org.

const keyOf = (userId: string) => `mapiles_storefront:${userId}`;

/** `mine`: the codes of the partner's own Mapiles listings, shown first. `only`: show nothing else. `chosen`: they pressed a button; until then it is on by itself. */
export type Storefront = { on: boolean; only: boolean; mine: string[]; chosen: boolean };
export async function readStorefront(db: SupabaseClient, userId: string): Promise<Storefront> {
  const { data } = await db.from("settings").select("value").eq("key", keyOf(userId)).maybeSingle();
  const v = (data?.value ?? {}) as Record<string, unknown>;
  const mine = Array.isArray(v.mine) ? v.mine.filter((c): c is string => typeof c === "string" && PROPERTY_CODE.test(c)).slice(0, MINE_MAX) : [];
  return { on: v.on !== false, only: v.only === true && mine.length > 0, mine, chosen: typeof v.on === "boolean" };
}
export const MINE_MAX = 300;
export async function saveStorefront(db: SupabaseClient, userId: string, change: Partial<Omit<Storefront, "chosen">>): Promise<boolean> {
  const { chosen, on, ...was } = await readStorefront(db, userId), value = { ...was, ...(chosen ? { on } : {}), ...change };
  return !(await db.from("settings").upsert({ key: keyOf(userId), value, is_public: false, updated_at: new Date().toISOString() })).error;
}
/** The member's own choice, from flameph.org or from their MarketplacePH store. Written to the audit log. */
export async function chooseStorefront(db: SupabaseClient, userId: string, change: { on: boolean; only?: boolean }, from: string): Promise<boolean> {
  if (!(await saveStorefront(db, userId, change))) return false;
  await db.from("audit_log").insert({ actor_id: userId, action: change.on ? "storefront_properties_on" : "storefront_properties_off", table_name: "settings", row_id: userId, detail: { only_mine: change.only ?? null, from } });
  return true;
}
/** The one choice about a member that is kept outside the member tables. */
export const forgetStorefront = (db: SupabaseClient, userId: string) => db.from("settings").delete().eq("key", keyOf(userId));

/** Mapiles photos can be 3 MB. MarketplacePH gets the small copy that flameph.org already makes for its own pages. */
export const photoCopy = (path: string | null | undefined, w: 640 | 1024): string | null => {
  const url = path ? mediaUrl(path) : null;
  return url && /^https:/.test(url) ? `https://www.flameph.org/_next/image?${new URLSearchParams({ url, w: String(w), q: "75" })}` : null;
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/**
 * What a member's MarketplacePH store says about them, from what flameph.org already has on file, so nobody types it
 * twice: their name and place, their position, and the licensed broker. Their mobile number is theirs to show or not:
 * MarketplacePH only offers it to them as a button.
 */
export async function storeDetails(db: SupabaseClient, userId: string) {
  const [partner, role, { data: me }] = await Promise.all([getPartner(), partnerRoleOf(db, userId), db.from("profiles").select("full_name, mobile, province, city").eq("id", userId).maybeSingle()]);
  const team = role?.kind === "accredited" ? role.team ?? FIRST_TEAM : FIRST_TEAM, title = role?.kind === "accredited" ? role.title ?? "Sales member" : null;
  const own = role?.kind === "accredited" && role.license && licenseShows(role.license) ? licenseText(role.license) : null;
  const broker = `Licensed broker: ${partner.broker_name}, PRC license no. ${partner.prc_no}${partner.dhsud_no ? `, DHSUD registration no. ${partner.dhsud_no}` : ""}.`;
  const name = text(me?.full_name, 60);
  return {
    name, ...sellerAs(role), province: text(me?.province, 80), city: text(me?.city, 80), mobile: text(me?.mobile, 20),
    broker_name: partner.broker_name, prc_no: partner.prc_no, dhsud_no: partner.dhsud_no, company: FIRST_TEAM,
    tagline: title ? `${title}, accredited with ${team}`.slice(0, 160) : `Properties of ${FIRST_TEAM}`,
    about: [
      `${title ? `I am a ${title} accredited with ${team}${own ? `, and a ${own}` : ""}. ` : ""}I share homes, lots and business spaces of ${FIRST_TEAM}. Ask me about a property, the price, or a day to visit.`,
      broker, "This store is for affiliate marketing of Mapiles Realty. Never pay a reservation or deposit before you visit and see the papers.",
    ].join("\n\n"),
  };
}

export type FeedAsk = { page?: unknown; q?: unknown; type?: unknown; offer?: unknown; province?: unknown; max?: unknown; size?: unknown };
/** Only what every visitor of flameph.org already sees. `off`: they took it off. `not_seller`: not an accredited seller (any more). */
export async function storefrontFeed(db: SupabaseClient, userId: string, ask: FeedAsk) {
  if (!(await isAccreditedSeller(db, userId))) return { result: "off" as const, why: "not_seller" as const };
  const set = await readStorefront(db, userId);
  if (!set.on) return { result: "off" as const, why: "off" as const };
  const [live, partner, role, { data: me }] = await Promise.all([liveProperties(), getPartner(), partnerRoleOf(db, userId), db.from("profiles").select("member_code, status").eq("id", userId).maybeSingle()]);
  if (me?.status && me.status !== "active") return { result: "off" as const, why: "not_seller" as const };
  // Their own Mapiles listings first, or alone when they chose that.
  const own = new Set(set.mine), first = live.filter((p) => own.has(p.code)), all = set.only && first.length ? first : [...first, ...live.filter((p) => !own.has(p.code))];
  const f = readFilter(Object.fromEntries(Object.entries(ask).map(([k, v]) => [k, typeof v === "string" ? v : undefined])));
  const found = all.filter((p) => matches(p, f)), { items, at, pages } = pageOf(found, ask.page, Math.min(24, Math.max(1, Math.floor(Number(ask.size)) || 24)));
  return {
    result: "ok" as const, chosen: set.chosen, total: all.length, found: found.length, page: at, pages, note: captionNote(partner, "en"),
    types: [...new Set(all.map(kindText))].sort(), provinces: [...new Set(all.map((p) => p.province))].sort(),
    items: items.map((p) => ({
      code: p.code, title: p.title, offer: p.facts?.presell && p.offer === "sale" ? "Pre-selling" : OFFERS[p.offer], price: priceText(p), place: placeText(p), kind: kindText(p),
      size: p.floor_sqm ? `${sqm(p.floor_sqm)} floor` : p.lot_sqm ? `${sqm(p.lot_sqm)} lot` : "", photo: photoCopy(p.photos[0], 640),
      url: `https://www.flameph.org${withReferrer(propertyPath(p.code), partnerTag(role, me?.member_code, agentCode(p.facts?.source_ref)))}`,
    })),
  };
}

/** Every live property once, short, for MarketplacePH's own search and categories. No member, no office notes: only what visitors see. */
export async function publicList() {
  const [live, partner] = await Promise.all([liveProperties(), getPartner()]);
  return {
    note: captionNote(partner, "en"),
    items: live.map((p) => ({
      code: p.code, title: p.title, offer: p.offer, presell: Boolean(p.facts?.presell), price: p.price, province: p.province, city: p.city, area: p.area,
      propertyType: p.property_type, kind: kindText(p), developer: p.facts?.developer ?? "", bedrooms: p.facts?.bedrooms, bathrooms: p.facts?.bathrooms,
      floor: p.floor_sqm, lot: p.lot_sqm, photo: photoCopy(p.photos[0], 640), at: p.published_at,
    })),
  };
}
