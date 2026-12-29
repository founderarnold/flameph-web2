import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { createAdminClient, createPublicClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/paging";
import { PROPERTY_CODE, PROPERTY_COLS, PROPERTY_FACTS, manilaToday, partnerReady, readPartner, type Partner, type Property } from "@/lib/properties";

export const PARTNER_KEY = "real_estate_partner";

/** The broker details. The row is not public (it also says who confirmed them), so the server reads it and pages show only what visitors need. */
export const getPartner = unstable_cache(
  async (): Promise<Partner> => {
    const db = createAdminClient();
    const { data } = db ? await db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle() : { data: null };
    return readPartner(data?.value);
  },
  ["real-estate-partner"],
  { revalidate: 300, tags: ["properties"] },
);

const LIST_COLS = PROPERTY_COLS.replace(" description,", "");
const LIST_FACTS = ["source_ref", "source_hash", "kind", "developer", ...PROPERTY_FACTS.map((f) => f.key)];
/**
 * Live properties, newest first, read the way a visitor can, for lists and cards: one photo and no description, because
 * the whole Mapiles list must fit in the 2 MB the cache takes. Before 0083 the list is empty.
 */
const publicRows = unstable_cache(
  async (): Promise<Property[]> => {
    const db = createPublicClient();
    if (!db) return [];
    const rows = await fetchAll<Omit<Property, "description">>((a, b) => db.from("property_listings").select(LIST_COLS).eq("status", "live").order("published_at", { ascending: false }).order("code", { ascending: false }).range(a, b)
      .returns<Omit<Property, "description">[]>(), 5000);
    return rows.map((p) => ({ ...p, description: "", photos: p.photos.slice(0, 1), facts: Object.fromEntries(LIST_FACTS.flatMap((k) => (p.facts?.[k] ? [[k, k === "source_hash" ? "1" : p.facts[k]]] : []))) }));
  },
  ["property-list"],
  { revalidate: 300, tags: ["properties"] },
);
/** One live or no-longer-available property with everything a visitor may read. */
const publicRow = unstable_cache(
  async (code: string): Promise<Property | null> => {
    const db = createPublicClient();
    if (!db) return null;
    const { data } = await db.from("property_listings").select(PROPERTY_COLS).eq("code", code).maybeSingle();
    return (data as unknown as Property | null) ?? null;
  },
  ["property-one"],
  { revalidate: 300, tags: ["properties"] },
);

/** Nothing shows while the broker's details are missing or expired. */
const open = async () => partnerReady(await getPartner(), manilaToday());
export const liveProperties = async (): Promise<Property[]> => ((await open()) ? publicRows() : []);
export async function propertyByCode(code: string): Promise<Property | null> {
  const c = code.toUpperCase();
  return PROPERTY_CODE.test(c) && (await open()) ? publicRow(c) : null;
}

/**
 * May this member copy properties (owner, 28 Dec 2026: approved Mapiles partners only)? An approved or active referral
 * partner, someone Corporate H approved or onboarded, or an admin. A suspended referral partner may not.
 */
export async function isPropertyPartner(db: SupabaseClient, userId: string): Promise<boolean> {
  const [admin, referral, career] = await Promise.all([
    db.from("roles").select("role").eq("user_id", userId).in("role", ["super_admin", "admin"]).limit(1),
    db.from("corporate_h_referral_partners").select("status").eq("user_id", userId).in("status", ["approved", "active", "suspended"]).limit(20),
    db.from("corporate_h_applications").select("status").eq("user_id", userId).in("status", ["company_approved", "onboarded"]).limit(1),
  ]);
  if (admin.data?.length) return true;
  if (referral.error || career.error || referral.data.some((r) => r.status === "suspended")) return false;
  return referral.data.length > 0 || career.data.length > 0;
}
