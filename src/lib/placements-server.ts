import "server-only";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings";
import { sponsorFlags, type AdPlacement } from "@/lib/sponsor-flags";
import type { CampaignCardData } from "@/lib/campaigns";
import { PH_PROVINCES } from "@/content/ph-psgc";
import { PILOT_CITIES, PILOT_REGIONS } from "@/lib/workshops";
import { FOCUS_REGIONS } from "@/lib/regions";
import { REGION_PAGE_CODES, resolvePlace, type PlaceRef, type SponsorCredit } from "@/lib/placements";

// Ad placements (Workshop Pilot Phase 7, migration 0051). Each placement first checks its own switch in Admin >
// Settings: while it is OFF the database is not even asked, so the page is exactly as before. When it is ON, the
// database runs every campaign check again on every card. Any error = no card (the slot stays collapsed).
// Cards are kept for one minute, so the rotation moves on about every minute.

export type ServedCard = CampaignCardData & { campaign_id: string; kind: string; pinned: boolean; business_slug: string };

const cards = unstable_cache(
  async (placement: AdPlacement, level: string | null, code: string | null, event: string | null, limit: number): Promise<ServedCard[]> => {
    const supabase = createPublicClient();
    if (!supabase) return [];
    const { data, error } = await supabase.rpc("campaign_cards_place", {
      p_placement: placement, p_level: level, p_code: code, p_event: event, p_category: null, p_limit: limit,
    });
    return error || !Array.isArray(data) ? [] : (data as ServedCard[]);
  },
  ["placement-cards-0051"],
  { revalidate: 60, tags: ["sponsor-placements"] },
);

const credits = unstable_cache(
  async (event: string): Promise<SponsorCredit[]> => {
    const supabase = createPublicClient();
    if (!supabase) return [];
    const { data, error } = await supabase.rpc("event_sponsor_credits", { p_event: event });
    return error || !Array.isArray(data) ? [] : (data as SponsorCredit[]);
  },
  ["event-sponsor-credits-0051"],
  { revalidate: 60, tags: ["sponsor-placements"] },
);

/** Is this placement switched on in Admin > Settings? */
export async function placementIsOn(placement: AdPlacement) {
  return sponsorFlags((await getSettings()).sponsor_pilot).placements[placement];
}

/** Approved cards for one placement and place. Empty while the switch is off or nothing matches. */
export async function placementCards(placement: AdPlacement, opts: { place?: PlaceRef | null; event?: string | null; limit?: number } = {}) {
  if (!(await placementIsOn(placement))) return [];
  return cards(placement, opts.place?.level ?? null, opts.place?.code ?? null, opts.event ?? null, Math.min(Math.max(opts.limit ?? 1, 1), 6));
}

/** The standard "Meet the Sponsors" credit for one event (every confirmed sponsor the offer names for the event page). */
export async function eventSponsorCredits(eventId: string) {
  if (!(await placementIsOn("event_meet_sponsors"))) return [];
  return credits(eventId);
}

/** The pilot places the chapter search can name, for resolvePlace(). */
const PROVINCES = PH_PROVINCES.filter(([, , region]) => PILOT_REGIONS.some((r) => r.code === region)).map(([code, name, region]) => ({ code, name, region }));
const CITIES = PILOT_CITIES.map((c) => ({ code: c.code, name: c.name, province: c.province, region: c.region }));
const REGIONS = FOCUS_REGIONS.map((r) => ({ code: REGION_PAGE_CODES[r.slug], names: [r.long, r.name, r.region, ...(r.slug === "ncr" ? ["National Capital Region"] : [])] }));

/** The chapter search text as one pilot place, or null (never a guess). */
export const placeFromSearch = (q: string) => resolvePlace(q, CITIES, PROVINCES, REGIONS);

/** A chapter region page (/chapters/<slug>) as a place. */
export function placeFromRegionPage(slug: string): PlaceRef | null {
  const r = FOCUS_REGIONS.find((x) => x.slug === slug);
  return r && REGION_PAGE_CODES[slug] ? { level: "region", code: REGION_PAGE_CODES[slug], label: r.long } : null;
}
