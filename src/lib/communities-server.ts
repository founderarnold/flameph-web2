import "server-only";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import type { PublicCommunity, ReachSummary } from "@/lib/communities";

async function callSummary(): Promise<ReachSummary> {
  const db = createAdminClient();
  if (!db) throw new Error("Supabase server client is not configured");
  const { data, error } = await db.rpc("community_reach_summary");
  if (error) throw new Error(`community_reach_summary failed: ${error.message}`);
  if (!data) throw new Error("community_reach_summary returned no data");
  return data as ReachSummary;
}

/**
 * THE Community Reach total (community_reach_summary in 0054). The database function runs with the server key only, so
 * visitors can never call it directly; it returns public fields only. Returns null on any error: never a made-up number.
 * Admin pages read it fresh.
 */
export async function loadReachSummary(): Promise<ReachSummary | null> {
  try {
    return await callSummary();
  } catch (err) {
    console.error("[community-reach]", err instanceof Error ? err.message : err);
    return null;
  }
}

// Public pages: cached 5 minutes like the other live numbers, and cleared at once when an admin saves (tag "stats").
// A failure is thrown inside the cache (never stored), retried once, then shown as nothing at all.
const cachedSummary = unstable_cache(callSummary, ["community-reach-summary"], { revalidate: 300, tags: ["stats"] });

export async function getReach(): Promise<ReachSummary | null> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await cachedSummary();
    } catch (err) {
      console.error(`[community-reach] attempt ${attempt} failed:`, err instanceof Error ? err.message : err);
    }
  }
  return null;
}

/** The public reach blocks appear only once at least one approved community has a count in the total. */
export const reachIsShown = (r: ReachSummary | null): r is ReachSummary => !!r && r.communities_in_total > 0;

/** Communities for one place: approved for public display and switched on for that place. Featured first (database order). */
export function communitiesFor(r: ReachSummary, place: "home" | "impact"): PublicCommunity[] {
  return (r.communities ?? []).filter((c) => (place === "home" ? c.show_home : c.show_impact));
}
