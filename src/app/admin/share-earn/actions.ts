"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import { canMessageMembers } from "@/lib/workshops-server";
import { PAYING_TIERS, shareConf } from "@/lib/share-earn";

const ADMIN = ["super_admin", "admin"] as const;
const back = (q: string) => redirect(`/admin/share-earn?${q}`);

/** Admin: the switch, the monthly allowance per paying tier, the daily limit and the holds (settings.share_earn). */
export async function saveShareSettings(fd: FormData) {
  await requireStaff([...ADMIN]);
  const admin = createAdminClient();
  if (!admin) back("error=db");
  const num = (k: string) => { const v = Number(fd.get(k)); return Number.isFinite(v) ? Math.round(v) : NaN; };
  const value = shareConf({
    on: fd.get("on") === "on",
    allowance: Object.fromEntries(PAYING_TIERS.map((t) => [t, num(`allowance_${t}`)])),
    daily_campaigns: num("daily_campaigns"), visit_hold_days: num("visit_hold_days"), sale_hold_days: num("sale_hold_days"),
  });
  const { error } = await admin!.from("settings").upsert({ key: "share_earn", value, is_public: false, updated_at: new Date().toISOString() });
  if (error) back("error=db");
  revalidatePath("/admin/share-earn");
  back("done=settings");
}

/** Admin: approve (goes live) or decline a campaign, and tell the sponsor. */
export async function reviewShareCampaign(fd: FormData) {
  const { user } = await requireStaff([...ADMIN]);
  const admin = createAdminClient();
  if (!admin) back("error=db");
  const id = String(fd.get("campaign_id") ?? "");
  const approve = fd.get("decision") === "approve";
  const note = String(fd.get("note") ?? "").trim().slice(0, 300);
  const checks = ["own_offer", "honest", "link"].every((k) => fd.get(k) === "on");
  if (approve && !checks) back("error=checks");
  if (!approve && note.length < 3) back("error=note");
  const { data } = await admin!.rpc("share_campaign_review", { p_admin: user.id, p_campaign: id, p_approve: approve, p_note: note || null });
  if (data !== "active" && data !== "rejected") back(`error=${data === "not_eligible" ? "eligible" : "missing"}`);
  const { data: c } = await admin!.from("share_campaigns").select("sponsor_id, title").eq("id", id).maybeSingle();
  if (c && canMessageMembers()) {
    await notify(c.sponsor_id, "rewards", {
      title: approve ? `Your Share and earn campaign is live: ${c.title}` : `Your Share and earn campaign was not approved: ${c.title}`,
      body: approve ? "Members can now share it and earn points from your monthly allowance." : note,
      url: "/account/rewards/sponsor",
    });
  }
  revalidatePath("/admin/share-earn");
  back(`done=${approve ? "approved" : "declined"}`);
}

/** Admin: reverse one reward after a review (kept in history, never deleted). */
export async function voidShareEvent(fd: FormData) {
  await requireStaff([...ADMIN]);
  const admin = createAdminClient();
  if (!admin) back("error=db");
  const key = String(fd.get("key") ?? "").trim();
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 120);
  if (!/^s[sv]:[A-Za-z0-9:_-]{8,118}$/.test(key) || reason.length < 3) back("error=void");
  const { data } = await admin!.rpc("share_void", { p_key: key, p_reason: reason });
  revalidatePath("/admin/share-earn");
  back(`done=${data === "voided" ? "voided" : "void_none"}`);
}
