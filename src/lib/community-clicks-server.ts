import "server-only";
import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { isRobot, manilaDay } from "@/lib/ad-metrics";
import { secret, visitorInput } from "@/lib/ad-metrics-server";
import type { ClickKind, ClickPlace } from "@/lib/communities";

// Community Reach Phase 3 (0055): count one Join or Copy Link press. Same privacy rules as the sponsor card counts
// (Workshop Pilot Phase 8): the internet address and browser name are only mixed, in memory, into a one-way code with a
// server secret, so the same person counts once per community, page, button and Manila day. Nothing personal is stored.
export async function recordCommunityClick(headers: Headers, id: string, place: ClickPlace, kind: ClickKind): Promise<boolean> {
  if (isRobot(headers.get("user-agent"))) return false;
  const purpose = `${headers.get("purpose") ?? ""} ${headers.get("sec-purpose") ?? ""} ${headers.get("x-purpose") ?? ""}`;
  if (/prefetch|preview|prerender/i.test(purpose)) return false;
  const key = secret();
  const admin = createAdminClient();
  if (!key || !admin) return false;
  const fp = crypto.createHmac("sha256", key).update(["community", visitorInput(headers), id, place, kind, manilaDay()].join("|")).digest("hex");
  const { data, error } = await admin.rpc("community_click_record", { p_community: id, p_place: place, p_kind: kind, p_fingerprint: fp });
  return !error && data === true;
}
