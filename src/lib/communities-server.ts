import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { ReachSummary } from "@/lib/communities";

/**
 * THE Community Reach total (community_reach_summary in 0054). The database function runs with the server key only, so
 * visitors can never call it directly; it returns public fields only. Returns null on any error: never a made-up number.
 * Phase 1 uses it in Admin; Phase 2 will put it on the homepage, /impact and member Home (cached with the "stats" tag).
 */
export async function loadReachSummary(): Promise<ReachSummary | null> {
  const db = createAdminClient();
  if (!db) return null;
  const { data, error } = await db.rpc("community_reach_summary");
  if (error || !data) {
    if (error) console.error("[community-reach] summary failed:", error.message);
    return null;
  }
  return data as ReachSummary;
}
