"use server";
import { after } from "next/server";
import { alertStaff } from "@/lib/alerts-server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { CONTRIBUTIONS, SPONSOR_TIERS, safeHttps, sponsorErrorKey } from "@/lib/sponsors";
import { pilotCity } from "@/lib/workshops";
import { sponsorAcceptedNotice } from "@/lib/sponsor-notices";

// Sponsor an Event: the sponsor's own actions (Workshop Pilot Phase 5). The database decides everything (switch on,
// verified account, own business, open event or pilot city, one open application, exact offer version); these only
// pass the sponsor's choices on, with their own sign-in (never the server key).

const PAGE = "/get-involved/sponsor-event";
const s = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const back = (q: Record<string, string>) => `${PAGE}?${new URLSearchParams(q).toString()}#apply`;

/** Apply to sponsor one event, or ask to be told when an event opens in one city. Free; holds no kiosk or ad slot. */
export async function applySponsor(fd: FormData) {
  const eventId = uuid(s(fd.get("event_id"), 40));
  const city = s(fd.get("city"), 10);
  const area = s(fd.get("kind"), 10) === "area";
  const keep: Record<string, string> = area ? { area: "1", ...(city ? { city } : {}) } : eventId ? { event: eventId } : {};
  const { supabase, user } = await requireUser(back(keep));
  const request = uuid(s(fd.get("request_key"), 40));
  const business = uuid(s(fd.get("business_id"), 40));
  const tier = s(fd.get("tier"), 20);
  const contribution = s(fd.get("contribution"), 20);
  const promoUrl = safeHttps(s(fd.get("promo_url"), 500));
  const contactName = s(fd.get("contact_name"), 120);
  const err = (e: string) => redirect(back({ ...keep, err: e }));
  if (!business) err("no_business");
  if (!request || !(tier in SPONSOR_TIERS) || !(contribution in CONTRIBUTIONS) || contactName.length < 2) err("bad_input");
  if (area ? !pilotCity(city) : !eventId) err(area ? "outside_pilot" : "bad_input");
  if (promoUrl === undefined) err("bad_url");
  const { data, error } = await supabase.rpc("sponsor_apply", {
    p_request: request, p_business: business, p_tier: tier, p_contribution: contribution, p_contact_name: contactName,
    p_event: area ? null : eventId, p_city: area ? city : null,
    p_contribution_note: s(fd.get("contribution_note"), 1000) || null,
    p_promo_item: s(fd.get("promo_item"), 200) || null, p_promo_url: promoUrl ?? null,
    p_needs_booth: fd.get("needs_booth") === "on", p_needs_sampling: fd.get("needs_sampling") === "on",
    p_needs_selling: fd.get("needs_selling") === "on", p_needs_power: fd.get("needs_power") === "on",
    p_contact_phone: s(fd.get("contact_phone"), 40) || null, p_contact_email: s(fd.get("contact_email"), 200) || null,
  });
  if (error || !data) err(sponsorErrorKey(error?.message));
  const appId = String(data);
  after(() => alertStaff({ title: "New sponsor application", body: `${contactName} applied to sponsor ${area ? `events in ${pilotCity(city)?.label ?? "their area"}` : "a workshop"}. Review it in Admin > Sponsors.`, url: `/admin/sponsors/${appId}`, tag: `sponsor-${appId}` }, user.id));
  revalidatePath(PAGE);
  redirect(`${PAGE}/applications/${appId}?done=applied`);
}

/** Accept (only the exact version shown, and only with the box ticked) or decline an offer. */
export async function answerOffer(fd: FormData) {
  const app = uuid(s(fd.get("application_id"), 40));
  const offer = uuid(s(fd.get("offer_id"), 40));
  const accept = s(fd.get("answer"), 10) === "accept";
  if (!app || !offer) redirect(PAGE);
  const here = `${PAGE}/applications/${app}`;
  const { supabase } = await requireUser(here);
  if (accept && fd.get("agree") !== "on") redirect(`${here}?err=must_agree#offer`);
  const { error } = await supabase.rpc("sponsor_answer_offer", { p_offer: offer, p_terms_hash: s(fd.get("terms_hash"), 64), p_accept: accept });
  if (error) redirect(`${here}?err=${sponsorErrorKey(error.message)}#offer`);
  if (accept) after(() => sponsorAcceptedNotice(app!));
  revalidatePath(here);
  redirect(`${here}?done=${accept ? "accepted" : "declined"}`);
}

/** Withdraw my application (before confirmation). Any open offer closes with it. */
export async function withdrawApplication(fd: FormData) {
  const app = uuid(s(fd.get("application_id"), 40));
  if (!app) redirect(PAGE);
  const here = `${PAGE}/applications/${app}`;
  const { supabase } = await requireUser(here);
  const { error } = await supabase.rpc("sponsor_withdraw", { p_app: app });
  if (error) redirect(`${here}?err=${sponsorErrorKey(error.message)}`);
  revalidatePath(here);
  redirect(`${here}?done=withdrawn`);
}
