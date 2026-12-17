import "server-only";
import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { fingerprintInput, isRobot, manilaDay, type MetricKind } from "@/lib/ad-metrics";

// Workshop Pilot Phase 8 (0052): count one view, click or kiosk QR scan. Server only (uses the server key).
// The duplicate-guard code is a one-way HMAC of (internet address + browser name, card, place, kind, Manila day) with a
// server secret. The address and browser name are used only to make that code, in memory, and are never stored or logged.

export function secret() {
  return process.env.AD_METRIC_SECRET || process.env.CRON_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

/** Who is asking, as one-way input only: first internet address in the forwarded list plus the browser name. */
export function visitorInput(headers: Headers) {
  const ip = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || headers.get("x-real-ip") || "";
  return `${ip}#${headers.get("user-agent") ?? ""}`;
}

/** Count it once. Returns false (and counts nothing) for robots, missing setup, or anything the database refuses. */
export async function recordMetric(headers: Headers, campaign: string, placement: string, kind: MetricKind): Promise<boolean> {
  if (isRobot(headers.get("user-agent"))) return false;
  // Link previews and prefetches never count.
  const purpose = `${headers.get("purpose") ?? ""} ${headers.get("sec-purpose") ?? ""} ${headers.get("x-purpose") ?? ""}`;
  if (/prefetch|preview|prerender/i.test(purpose)) return false;
  const key = secret();
  const admin = createAdminClient();
  if (!key || !admin) return false;
  const fp = crypto.createHmac("sha256", key).update(fingerprintInput(visitorInput(headers), campaign, placement, kind, manilaDay())).digest("hex");
  const { data, error } = await admin.rpc("ad_metric_record", { p_campaign: campaign, p_placement: placement, p_kind: kind, p_fingerprint: fp });
  return !error && data === true;
}
