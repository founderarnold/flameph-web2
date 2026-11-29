import "server-only";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/server";

export type Stats = {
  members: number;
  members_this_month: number;
  provinces: number;
  cities: number;
  businesses: number;
  verified_businesses: number;
  active_chapters: number;
  events_held: number;
  event_attendees: number;
  ai_answers: number;
  ai_ratings: number;
  ai_helpful_rate: number | null;
  resource_downloads: number;
  generated_at: string;
};

const CACHE = { revalidate: 300, tags: ["stats"] };

/**
 * Calls a stats RPC and THROWS on any failure. Throwing (instead of returning null)
 * matters: unstable_cache stores whatever the function returns for 5 minutes, so a
 * returned null would keep the "temporarily unavailable" dashes on screen long after
 * a one-off database hiccup. A thrown error is never cached.
 */
async function callRpc<T>(fn: string, emptyValue?: T): Promise<T> {
  const supabase = createPublicClient();
  if (!supabase) throw new Error("Supabase public client is not configured");
  const { data, error } = await supabase.rpc(fn);
  if (error) throw new Error(`${fn} failed: ${error.message}`);
  if (data === null || data === undefined) {
    if (emptyValue !== undefined) return emptyValue;
    throw new Error(`${fn} returned no data`);
  }
  return data as T;
}

/** Tries the cached loader, retries once, then gives up with null: never a fake number. */
async function loadOrNull<T>(load: () => Promise<T>, label: string): Promise<T | null> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await load();
    } catch (err) {
      console.error(`[stats] ${label} attempt ${attempt} failed:`, err instanceof Error ? err.message : err);
    }
  }
  return null;
}

const cachedStats = unstable_cache(() => callRpc<Stats>("public_stats"), ["public-stats"], CACHE);
const cachedGrowth = unstable_cache(
  () => callRpc<{ week: string; new_members: number; total: number }[]>("weekly_member_growth", []),
  ["weekly-growth"],
  CACHE,
);
const cachedProvinces = unstable_cache(
  () => callRpc<{ province: string; members: number }[]>("member_provinces", []),
  ["member-provinces"],
  CACHE,
);

/** Live statistics from the database, cached for 5 minutes. Returns null on error: never a fake number. */
export const getStats = () => loadOrNull(cachedStats, "public_stats");
export const getGrowth = () => loadOrNull(cachedGrowth, "weekly_member_growth");
export const getProvinces = () => loadOrNull(cachedProvinces, "member_provinces");
