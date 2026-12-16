"use server";
import { revalidatePath } from "next/cache";
import { alertStaff } from "@/lib/alerts-server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { after } from "next/server";
import { campaignErrorKey, campaignInputFromForm, isUuid } from "@/lib/campaigns";

// The campaign owner's actions (Workshop Pilot Phase 6, migration 0050). They pass the owner's choices on with the
// owner's own sign-in (never the server key); the database checks ownership, public listing, picture, link, package,
// places, dates and (for sponsors) the accepted offer.

const BASE = "/account/campaigns";
const s = (v: FormDataEntryValue | null, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Save a draft, or save and send it for review. */
export async function saveCampaign(fd: FormData) {
  const id = s(fd.get("campaign_id"), 40);
  const back = id && isUuid(id) ? `${BASE}/${id}` : `${BASE}/new?kind=${s(fd.get("kind"), 20)}${fd.get("application_id") ? `&application=${s(fd.get("application_id"), 40)}` : ""}`;
  const { supabase, user } = await requireUser(back);
  const request = s(fd.get("request_key"), 40);
  const { ok, input } = campaignInputFromForm((k) => s(fd.get(k)), (k) => fd.getAll(k).map((v) => s(v, 40)));
  if (!ok || !isUuid(request)) redirect(`${back}${back.includes("?") ? "&" : "?"}err=bad_input`);
  const { data, error } = await supabase.rpc("campaign_save", { p_request: request, p_input: input, p_campaign: id && isUuid(id) ? id : null });
  if (error || !data) redirect(`${back}${back.includes("?") ? "&" : "?"}err=${campaignErrorKey(error?.message)}`);
  const cid = String(data);
  revalidatePath(BASE);
  if (s(fd.get("intent"), 10) === "submit") {
    const { error: e2 } = await supabase.rpc("campaign_submit", { p_campaign: cid });
    if (e2) redirect(`${BASE}/${cid}?done=saved&err=${campaignErrorKey(e2.message)}`);
    after(() => campaignSentAlert(cid, user.id));
    redirect(`${BASE}/${cid}?done=submitted`);
  }
  redirect(`${BASE}/${cid}?done=saved`);
}

/** Phone alert for the team: a card is waiting for final approval (Admin > Settings > Phone alerts). */
function campaignSentAlert(id: string, actorId: string) {
  return alertStaff({ title: "Campaign sent for review", body: "A Workshop Sponsor card or advertisement is waiting for final approval in Admin > Sponsors > Campaigns.", url: `/admin/sponsors/campaigns/${id}`, tag: `campaign-${id}` }, actorId);
}

async function step(fd: FormData, fn: "campaign_submit" | "campaign_pause" | "campaign_resume", done: string) {
  const id = s(fd.get("campaign_id"), 40);
  if (!isUuid(id)) redirect(BASE);
  const { supabase, user } = await requireUser(`${BASE}/${id}`);
  const { error } = await supabase.rpc(fn, { p_campaign: id });
  if (error) redirect(`${BASE}/${id}?err=${campaignErrorKey(error.message)}`);
  if (fn === "campaign_submit") after(() => campaignSentAlert(id, user.id));
  revalidatePath(BASE);
  redirect(`${BASE}/${id}?done=${done}`);
}

export async function submitCampaign(fd: FormData) { await step(fd, "campaign_submit", "submitted"); }
export async function pauseCampaign(fd: FormData) { await step(fd, "campaign_pause", "paused"); }
export async function resumeCampaign(fd: FormData) { await step(fd, "campaign_resume", "resumed"); }
