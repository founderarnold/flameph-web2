import "server-only";
import { unstable_cache } from "next/cache";
import { createAdminClient, createPublicClient } from "@/lib/supabase/server";
import { PROPERTY_CODE, PROPERTY_COLS, manilaToday, partnerReady, readPartner, type Partner, type Property } from "@/lib/properties";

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

/** Live and no-longer-available properties, newest first, read the way a visitor can. Before 0083 the list is empty. */
const publicRows = unstable_cache(
  async (): Promise<Property[]> => {
    const db = createPublicClient();
    if (!db) return [];
    const { data, error } = await db.from("property_listings").select(PROPERTY_COLS).order("published_at", { ascending: false }).limit(300);
    return error ? [] : ((data ?? []) as unknown as Property[]);
  },
  ["property-listings"],
  { revalidate: 300, tags: ["properties"] },
);

/** Nothing shows while the broker's details are missing or expired. */
async function shown(): Promise<Property[]> {
  const partner = await getPartner();
  return partnerReady(partner, manilaToday()) ? publicRows() : [];
}
export const liveProperties = async () => (await shown()).filter((p) => p.status === "live");
export async function propertyByCode(code: string): Promise<Property | null> {
  const c = code.toUpperCase();
  return PROPERTY_CODE.test(c) ? (await shown()).find((p) => p.code === c) ?? null : null;
}
