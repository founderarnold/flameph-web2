import "server-only";
import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { isRobot, manilaDay } from "@/lib/ad-metrics";
import { secret, visitorInput } from "@/lib/ad-metrics-server";
import type { OpenRef, OpenTotal } from "@/lib/share-opens";

/**
 * Count one opened share link (0082). Same privacy rules as the sponsor cards and community buttons: the internet
 * address and browser name are only mixed, in memory, into a one-way code with a server secret, so the same person
 * counts once per link and Manila day. Robots and chat previews never count, nor does the owner of the link.
 * Before 0082 is applied the call simply fails and nothing is counted.
 */
export async function recordOpen(headers: Headers, { kind, ref }: OpenRef, viewer: string | null): Promise<boolean> {
  if (isRobot(headers.get("user-agent"))) return false;
  const purpose = `${headers.get("purpose") ?? ""} ${headers.get("sec-purpose") ?? ""} ${headers.get("x-purpose") ?? ""}`;
  if (/prefetch|preview|prerender/i.test(purpose)) return false;
  const key = secret();
  const admin = createAdminClient();
  if (!key || !admin) return false;
  const fp = crypto.createHmac("sha256", key).update(["share-open", visitorInput(headers), kind, ref, manilaDay()].join("|")).digest("hex");
  const { data, error } = await admin.rpc("share_open_record", { p_kind: kind, p_ref: ref, p_viewer: viewer, p_fingerprint: fp });
  return !error && data === true;
}

/** The signed-in member's own totals, or null before 0082. */
export async function myOpenTotals(supabase: SupabaseClient): Promise<OpenTotal[] | null> {
  const { data, error } = await supabase.rpc("share_open_totals");
  return error || !Array.isArray(data) ? null : (data as OpenTotal[]);
}
