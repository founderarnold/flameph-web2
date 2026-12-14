import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { mediaUrl } from "@/lib/content";
import type { BuilderOptions } from "@/lib/campaigns";
import type { BuilderBiz } from "@/components/sponsors/CampaignBuilder";

// Campaign builder (Workshop Pilot Phase 6): server-side helpers.

/** The builder data for the signed-in member, with each listing picture turned into its public address. */
export async function builderOptions(supabase: SupabaseClient): Promise<(Omit<BuilderOptions, "businesses"> & { businesses: BuilderBiz[] }) | null> {
  const { data, error } = await supabase.rpc("campaign_builder_options");
  if (error || !data) return null;
  const o = data as BuilderOptions;
  return { ...o, businesses: o.businesses.map((b) => ({ ...b, images: b.images.map((i) => ({ ...i, url: mediaUrl(i.path) })) })) };
}

/** Hourly (with the workshop jobs): pause shown campaigns whose listing, mini-website, product, picture or link stopped
 *  being public, or whose sponsor is no longer confirmed; end campaigns past their end time. Server key only. */
export async function runCampaignSweep(): Promise<{ paused: number; ended: number } | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.rpc("campaign_health_sweep");
  if (error) return null; // Before 0050 is applied the function does not exist yet: nothing to do.
  return data as { paused: number; ended: number };
}

/** Hourly (with the workshop jobs), Phase 8: delete duplicate-guard codes older than 2 days (ad_metric_purge, 0046).
 *  The daily numbers stay. Server key only. */
export async function purgeMetricGuard(): Promise<number | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.rpc("ad_metric_purge");
  return error ? null : Number(data) || 0;
}
