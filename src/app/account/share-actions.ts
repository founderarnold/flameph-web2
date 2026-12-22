"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { cleanCampaign, LINK_PROBLEMS } from "@/lib/share-earn";
import { deviceHash } from "@/lib/share-earn-server";
import { alertStaff } from "@/lib/alerts-server";

export type LinkAnswer = { ok: true; token: string; used: number; cap: number } | { ok: false; message: string; used?: number; cap?: number };

/**
 * A member's own share link for one campaign (0063 share_link): one reusable link per campaign, the first link of a
 * campaign each day counts toward the daily limit. Also gives this phone or computer its device id (hash only), so the
 * sharer can't earn from opening their own link.
 */
export async function getShareLink(campaignId: string): Promise<LinkAnswer> {
  const { user } = await requireUser("/account/rewards/share");
  if (typeof campaignId !== "string" || !/^[0-9a-f-]{36}$/i.test(campaignId)) return { ok: false, message: LINK_PROBLEMS.inactive };
  const admin = createAdminClient();
  if (!admin) return { ok: false, message: LINK_PROBLEMS.failed };
  const { data, error } = await admin.rpc("share_link", { p_member: user.id, p_campaign: campaignId, p_device: await deviceHash(true) });
  const row = (Array.isArray(data) ? data[0] : data) as { result?: string; token?: string | null; used_today?: number; daily_limit?: number } | null;
  if (error || !row) return { ok: false, message: LINK_PROBLEMS.failed };
  if (row.result === "ok" && row.token) return { ok: true, token: row.token, used: Number(row.used_today ?? 0), cap: Number(row.daily_limit ?? 5) };
  return { ok: false, message: LINK_PROBLEMS[String(row.result)] ?? LINK_PROBLEMS.failed, used: Number(row.used_today ?? 0), cap: Number(row.daily_limit ?? 5) };
}

/** Sponsor: send a campaign for FLAME PH review. The database checks the business, the tier and the allowance again. */
export async function createShareCampaign(fd: FormData) {
  const { user } = await requireUser("/account/rewards/sponsor");
  const admin = createAdminClient();
  if (!admin) redirect("/account/rewards/sponsor?error=failed");
  const { data: al } = await admin.rpc("share_allowance", { p_user: user.id });
  const left = Number((Array.isArray(al) ? al[0] : al)?.left_this_month ?? 0);
  const raw = Object.fromEntries(["business_id", "site", "title", "blurb", "dest_url", "visit_points", "sale_points", "allocation"].map((k) => [k, fd.get(k)]));
  const c = cleanCampaign(raw, left);
  if (!c.ok) redirect(`/account/rewards/sponsor?error=${c.problem}#new`);
  const v = c.value;
  const { data, error } = await admin.rpc("share_campaign_create", {
    p_sponsor: user.id, p_business: v.business_id, p_site: v.site, p_title: v.title, p_blurb: v.blurb, p_url: v.dest_url,
    p_visit: v.visit_points, p_sale: v.sale_points, p_allocation: v.allocation, p_device: await deviceHash(true),
  });
  const row = (Array.isArray(data) ? data[0] : data) as { result?: string } | null;
  if (error || row?.result !== "submitted") redirect(`/account/rewards/sponsor?error=${row?.result ?? "failed"}#new`);
  await alertStaff({ title: "Share and earn campaign to review", body: v.title, url: "/admin/share-earn" }, user.id);
  revalidatePath("/account/rewards/sponsor");
  redirect("/account/rewards/sponsor?done=submitted");
}

/** Sponsor: pause, resume or end their own campaign. */
export async function setShareCampaign(fd: FormData) {
  const { user } = await requireUser("/account/rewards/sponsor");
  const id = String(fd.get("campaign_id") ?? "");
  const action = String(fd.get("action") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["pause", "resume", "end"].includes(action)) redirect("/account/rewards/sponsor?error=failed");
  const admin = createAdminClient();
  if (!admin) redirect("/account/rewards/sponsor?error=failed");
  const { data } = await admin.rpc("share_campaign_set", { p_sponsor: user.id, p_campaign: id, p_action: action });
  revalidatePath("/account/rewards/sponsor");
  redirect(`/account/rewards/sponsor?done=${["paused", "active", "ended"].includes(String(data)) ? data : "none"}`);
}
