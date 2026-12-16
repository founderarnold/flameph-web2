"use server";
import { revalidatePath } from "next/cache";
import { alertApplicant } from "@/lib/alerts-server";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { centavosFromText, deliverablesFromForm, safeHttps, sponsorErrorKey, SPONSOR_TIERS } from "@/lib/sponsors";
import { sponsorStatusNotice, type NoticeMode } from "@/lib/sponsor-notices";
import { campaignErrorKey } from "@/lib/campaigns";

// Admin > Sponsors (Workshop Pilot Phase 5). Coordinators = admins and chapter leaders (their own chapter's cities);
// final team approval and cancelling = admins only. The database checks all of it; these call it with the staff
// member's own sign-in (never the server key), write the audit log and send the (test-only) notice.

const STAFF = ["super_admin", "admin", "chapter_leader"] as const;
const s = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const page = (app: string) => `/admin/sponsors/${app}`;
const fail = (app: string, message: string | undefined, hash = ""): never => redirect(`${page(app)}?err=${sponsorErrorKey(message)}${hash}`);
const ok = (app: string, done: string, n: NoticeMode): never => {
  revalidatePath("/admin/sponsors");
  revalidatePath(page(app));
  revalidatePath(`/get-involved/sponsor-event/applications/${app}`);
  return redirect(`${page(app)}?done=${done}&notice=${n}`);
};

/** Start review, decline, mark delivered, or cancel (admins). */
export async function setSponsorStatus(fd: FormData) {
  const ctx = await adminContext([...STAFF]);
  const app = uuid(s(fd.get("application_id"), 40));
  const to = s(fd.get("to"), 20);
  if (!app || !["under_review", "declined", "delivered", "cancelled"].includes(to)) redirect("/admin/sponsors");
  const note = s(fd.get("note"), 1000) || null;
  if ((to === "declined" || to === "cancelled") && !note) fail(app, "bad_input", "#actions");
  const { error } = await ctx.supabase.rpc("sponsor_set_status", { p_app: app, p_status: to, p_note: note });
  if (error) fail(app, error.message, "#actions");
  await ctx.audit(`sponsor_${to}`, "sponsor_applications", app, { note });
  ok(app, to, await sponsorStatusNotice(app, to, ctx.user.id));
}

/** Send an offer: the exact contribution, kiosk, placements with dates, and reschedule / cancellation terms. */
export async function sendSponsorOffer(fd: FormData) {
  const ctx = await adminContext([...STAFF]);
  const app = uuid(s(fd.get("application_id"), 40));
  if (!app) redirect("/admin/sponsors");
  const tier = s(fd.get("tier"), 20);
  const cash = centavosFromText(s(fd.get("cash"), 20));
  const inKind = s(fd.get("in_kind_terms"), 2000) || null;
  const resched = s(fd.get("reschedule_terms"), 2000);
  const cancel = s(fd.get("cancellation_terms"), 2000);
  const expires = s(fd.get("expires"), 10);
  if (!(tier in SPONSOR_TIERS) || Number.isNaN(cash) || (cash == null && !inKind) || resched.length < 5 || cancel.length < 5) fail(app, "bad_input", "#offer");
  const deliverables = deliverablesFromForm((k) => s(fd.get(k), 200));
  const { error } = await ctx.supabase.rpc("sponsor_send_offer", {
    p_app: app, p_tier: tier, p_reschedule_terms: resched, p_cancellation_terms: cancel, p_cash_centavos: cash,
    p_in_kind_terms: inKind, p_deliverables: deliverables, p_kiosk: fd.get("kiosk") === "on",
    p_expires: /^\d{4}-\d{2}-\d{2}$/.test(expires) ? new Date(`${expires}T23:59:00+08:00`).toISOString() : null,
  });
  if (error) fail(app, error.message, "#offer");
  await ctx.audit("sponsor_offer_sent", "sponsor_applications", app, { tier, cash_centavos: cash, deliverables: deliverables.length });
  ok(app, "offer", await sponsorStatusNotice(app, "offer_sent", ctx.user.id));
}

/** Final team approval (admins). Gives one free venue-approved kiosk in the same step when the offer includes one. */
export async function confirmSponsor(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const app = uuid(s(fd.get("application_id"), 40));
  if (!app) redirect("/admin/sponsors");
  const kiosk = uuid(s(fd.get("kiosk_id"), 40));
  const { data, error } = await ctx.supabase.rpc("sponsor_confirm", { p_app: app, p_kiosk: kiosk });
  if (error) fail(app, error.message, "#actions");
  const res = data as { kiosk: string | null; offer_version: number };
  await ctx.audit("sponsor_confirmed", "sponsor_applications", app, res);
  ok(app, "confirmed", await sponsorStatusNotice(app, "confirmed", ctx.user.id, res?.kiosk ? `Your kiosk: ${res.kiosk}.` : undefined));
}

/** Add (or update) a venue-approved kiosk for an event; remove one that is not given yet. */
export async function saveKiosk(fd: FormData) {
  const ctx = await adminContext([...STAFF]);
  const ev = uuid(s(fd.get("event_id"), 40));
  if (!ev) redirect("/admin/sponsors/kiosks");
  const map = safeHttps(s(fd.get("map_url"), 500));
  const label = s(fd.get("label"), 40);
  const here = `/admin/sponsors/kiosks?event=${ev}`;
  if (!label || map === undefined) redirect(`${here}&err=bad_input#kiosks`);
  const { error } = await ctx.supabase.rpc("event_kiosk_add", {
    p_event: ev, p_label: label, p_venue_approved: fd.get("venue_approved") === "on", p_sampling: fd.get("sampling") === "on",
    p_selling: fd.get("selling") === "on", p_power: fd.get("power") === "on", p_map_url: map ?? null,
  });
  if (error) redirect(`${here}&err=${sponsorErrorKey(error.message)}#kiosks`);
  await ctx.audit("event_kiosk_save", "event_kiosks", ev, { label });
  revalidatePath("/admin/sponsors/kiosks");
  revalidatePath("/get-involved/sponsor-event");
  redirect(`${here}&saved=1#kiosks`);
}

export async function removeKiosk(fd: FormData) {
  const ctx = await adminContext([...STAFF]);
  const ev = uuid(s(fd.get("event_id"), 40));
  const kiosk = uuid(s(fd.get("kiosk_id"), 40));
  if (!ev || !kiosk) redirect("/admin/sponsors/kiosks");
  const here = `/admin/sponsors/kiosks?event=${ev}`;
  const { error } = await ctx.supabase.rpc("event_kiosk_remove", { p_kiosk: kiosk });
  if (error) redirect(`${here}&err=${sponsorErrorKey(error.message)}#kiosks`);
  await ctx.audit("event_kiosk_remove", "event_kiosks", kiosk, { event_id: ev });
  revalidatePath("/admin/sponsors/kiosks");
  redirect(`${here}&removed=1#kiosks`);
}

// ---------------------------------------------------------------------------------------------------------------
// Campaigns (Workshop Pilot Phase 6, 0050): final approval of every Workshop Sponsor card and Advertisement is the
// FLAME PH team's (admins). Approval runs every check again in the database with the chosen package.
// ---------------------------------------------------------------------------------------------------------------
const campaignPage = (id: string) => `/admin/sponsors/campaigns/${id}`;

/** Approve (package, rotation share and policy), reject (reason needed) or pause one campaign. */
export async function reviewCampaign(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(s(fd.get("campaign_id"), 40));
  if (!id) redirect("/admin/sponsors/campaigns");
  const decision = s(fd.get("decision"), 10);
  if (!["approve", "reject", "pause"].includes(decision)) redirect(campaignPage(id));
  const weight = Number(s(fd.get("weight"), 2));
  const policy = s(fd.get("policy"), 10);
  const { error } = await ctx.supabase.rpc("campaign_review", {
    p_campaign: id, p_decision: decision, p_note: s(fd.get("note"), 1000) || null,
    p_package: decision === "approve" ? s(fd.get("package"), 40) || null : null,
    p_weight: decision === "approve" && Number.isInteger(weight) && weight >= 1 && weight <= 10 ? weight : null,
    p_policy: decision === "approve" && ["weighted", "equal", "pinned"].includes(policy) ? policy : null,
  });
  if (error) redirect(`${campaignPage(id)}?err=${campaignErrorKey(error.message)}#review`);
  await ctx.audit(`ad_campaign_${decision}`, "ad_campaigns", id, { package: s(fd.get("package"), 40) || null });
  // Tell the card's owner (Admin > Settings > Phone alerts; a [TEST] copy to this admin while OFF).
  const { data: card } = await ctx.db.from("ad_campaigns").select("owner_id, headline").eq("id", id).maybeSingle();
  if (card?.owner_id) {
    const words = { approve: ["approved", "Your card was approved. It shows on the pages and dates you chose."], reject: ["not approved", "Your card was not approved. Open it to read the reason, fix it and send it again."], pause: ["paused", "The FLAME PH team paused your card. Open it to read why."] }[decision as "approve" | "reject" | "pause"];
    const title = `Campaign ${words[0]}: ${card.headline}`.slice(0, 140);
    await alertApplicant(String(card.owner_id), { title, body: words[1], url: `/account/campaigns/${id}`, tag: `campaign-${id}`, email: { subject: title, text: `${words[1]}\n\nNo payment is made on the FLAME PH website.` } }, ctx.user.id);
  }
  revalidatePath("/admin/sponsors/campaigns");
  revalidatePath(campaignPage(id));
  redirect(`${campaignPage(id)}?done=${decision}`);
}

/** Resume a paused campaign (every check runs again). */
export async function resumeCampaignAdmin(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(s(fd.get("campaign_id"), 40));
  if (!id) redirect("/admin/sponsors/campaigns");
  const { error } = await ctx.supabase.rpc("campaign_resume", { p_campaign: id });
  if (error) redirect(`${campaignPage(id)}?err=${campaignErrorKey(error.message)}#review`);
  await ctx.audit("ad_campaign_resume", "ad_campaigns", id, {});
  revalidatePath("/admin/sponsors/campaigns");
  redirect(`${campaignPage(id)}?done=resume`);
}

/** Workshop Pilot Phase 8 (0052): share this exact card in the ecosystem feed for other FLAME PH sites, or take it out.
 *  Manual approval only; any later change to the card takes it out of the feed until it is shared again. */
export async function shareCampaignInFeed(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(s(fd.get("campaign_id"), 40));
  if (!id) redirect("/admin/sponsors/campaigns");
  const on = s(fd.get("on"), 2) === "1";
  const { error } = await ctx.supabase.rpc("ad_feed_approve", { p_campaign: id, p_on: on });
  if (error) redirect(`${campaignPage(id)}?err=${campaignErrorKey(error.message)}#feed`);
  await ctx.audit(on ? "ad_feed_share" : "ad_feed_remove", "ad_campaigns", id);
  revalidatePath(campaignPage(id));
  redirect(`${campaignPage(id)}?done=${on ? "feed_on" : "feed_off"}#feed`);
}
