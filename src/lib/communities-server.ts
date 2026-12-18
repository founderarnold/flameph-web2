import "server-only";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import type { PublicCommunity, ReachSummary } from "@/lib/communities";
import { changesSinceLastCheck, reachByWeek, type CountRow, type ReachWeek } from "@/lib/reach-history";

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

// Phase 4 growth chart: the count history of the communities in today's total, read with the server key (counts and
// dates only). Cached like the total and cleared by the same "stats" tag when an admin saves.
async function callHistory(): Promise<CountRow[]> {
  const db = createAdminClient();
  if (!db) throw new Error("Supabase server client is not configured");
  // Approved counts only (0056): a chapter leader's count waiting for approval, or one not approved, never shows.
  const q = () => db.from("social_community_counts").select("id, community_id, count, observed_at").order("observed_at").order("id").limit(20000);
  let { data, error } = await q().eq("review_status", "approved");
  // Before 0056 is applied there is no approval mark yet, and every count is an admin's.
  if (error && /review_status/.test(error.message)) ({ data, error } = await q());
  if (error) throw new Error(`community count history failed: ${error.message}`);
  return (data ?? []).map((r) => ({ community_id: String(r.community_id), count: Number(r.count), observed_at: String(r.observed_at) }));
}
const cachedHistory = unstable_cache(callHistory, ["community-reach-history"], { revalidate: 300, tags: ["stats"] });

/** Weekly total community reach (social communities only), or null on any error. */
export async function getReachHistory(r: ReachSummary): Promise<ReachWeek[] | null> {
  try {
    const ids = new Set((r.communities ?? []).filter((c) => c.in_total).map((c) => c.id));
    return reachByWeek(await cachedHistory(), ids);
  } catch (err) {
    console.error("[community-reach] history:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** Phase 5: "up or down since last check" per community (id -> change), from the same cached history. Empty on error. */
export async function getCountChanges(): Promise<Record<string, number>> {
  try {
    return changesSinceLastCheck(await cachedHistory());
  } catch (err) {
    console.error("[community-reach] changes:", err instanceof Error ? err.message : err);
    return {};
  }
}
