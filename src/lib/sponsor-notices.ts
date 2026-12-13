import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notify, type Note } from "@/lib/notify";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { canMessageMembers } from "@/lib/workshops-server";
import { pilotCity } from "@/lib/workshops";
import { applyHref, statusLabel } from "@/lib/sponsors";

// Sponsor notices (Workshop Pilot Phase 5). TEST-ONLY until the owner turns on the "notices" switch in Admin > Settings:
//   * preview copies and local runs never message anyone (same rule as the workshop notices, canMessageMembers());
//   * on the live site with the switch OFF, the real sponsor is NOT told; instead the staff member who pressed the
//     button gets a "[TEST]" copy in their own Inbox, so the wording can be checked safely;
//   * with the switch ON, the sponsor (or the coordinators) get it through the usual notify(): Inbox, push, email,
//     following each person's own "Workshops and events" choices.
// Never throws. Returns what happened, so the admin screen can say so.

export type NoticeMode = "preview" | "test" | "sent" | "skipped";

async function liveNotices(): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;
  const { data } = await admin.from("settings").select("value").eq("key", "sponsor_pilot").maybeSingle();
  return sponsorFlags(data?.value).notices;
}

async function deliver(to: string[], note: Note, actorId: string | null, who: string): Promise<NoticeMode> {
  try {
    if (!canMessageMembers()) { console.info(`[sponsors] preview copy: notice "${note.title}" for ${to.length} person(s) not sent`); return "preview"; }
    if (await liveNotices()) { for (const id of to) await notify(id, "workshops", note); return to.length ? "sent" : "skipped"; }
    if (!actorId) return "skipped";
    await notify(actorId, "workshops", {
      title: `[TEST] ${note.title}`.slice(0, 140),
      body: `Test only, not sent to ${who}. ${note.body ?? ""}`.slice(0, 300),
      url: note.url, inApp: true,
    });
    return "test";
  } catch { return "skipped"; }
}

type App = { id: string; applicant_id: string; business_name: string; event_title: string | null; city_code: string | null };

async function loadApp(appId: string): Promise<App | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin.from("sponsor_applications")
    .select("id, applicant_id, city_code, businesses(name), events(title, city_code)").eq("id", appId).maybeSingle();
  if (!data) return null;
  const r = data as unknown as { id: string; applicant_id: string; city_code: string | null; businesses: { name: string } | null; events: { title: string; city_code: string | null } | null };
  return { id: r.id, applicant_id: r.applicant_id, business_name: r.businesses?.name ?? "your business", event_title: r.events?.title ?? null, city_code: r.city_code ?? r.events?.city_code ?? null };
}

const what = (a: App) => a.event_title ?? `events in ${pilotCity(a.city_code)?.label ?? "your area"}`;
const page = (id: string) => `/get-involved/sponsor-event/applications/${id}`;

/** Tell the sponsor their application moved (under review, offer sent, confirmed, delivered, declined, cancelled). */
export async function sponsorStatusNotice(appId: string, status: string, actorId: string | null, extra?: string): Promise<NoticeMode> {
  const a = await loadApp(appId);
  if (!a) return "skipped";
  const title = status === "offer_sent" ? `Sponsor offer for ${what(a)}` : `Sponsorship ${statusLabel(status).toLowerCase()}: ${what(a)}`;
  const body = {
    under_review: "A FLAME PH coordinator is reviewing your sponsor application.",
    offer_sent: "Read the exact contribution, placements and terms, then accept or decline the offer.",
    confirmed: `The FLAME PH team gave final approval to your sponsorship.${extra ? ` ${extra}` : ""}`,
    delivered: "Your sponsorship was delivered. Thank you for supporting local entrepreneurs.",
    declined: "Your sponsor application was not approved this time. You can apply for another event.",
    cancelled: "Your sponsorship was cancelled. The cancellation terms in your accepted offer apply.",
  }[status] ?? `Status: ${statusLabel(status)}.`;
  return deliver([a.applicant_id], {
    title, body, url: page(a.id),
    email: { subject: title, text: `${body}\n\nBusiness: ${a.business_name}\nFor: ${what(a)}\n\nNo payment is made on the FLAME PH website.` },
  }, actorId, a.business_name);
}

/** The sponsor accepted an offer: tell the coordinators of that city (and admins) that final approval is waiting. */
export async function sponsorAcceptedNotice(appId: string): Promise<NoticeMode> {
  const a = await loadApp(appId);
  const admin = createAdminClient();
  if (!a || !admin || !a.city_code) return "skipped";
  const { data } = await admin.rpc("workshop_city_coordinators", { p_city: a.city_code });
  const ids = ((data ?? []) as unknown[]).map((v) => (typeof v === "string" ? v : String((v as Record<string, unknown>)?.workshop_city_coordinators ?? ""))).filter(Boolean);
  return deliver(ids, {
    title: `${a.business_name} accepted a sponsor offer`,
    body: `For ${what(a)}. Final team approval is waiting in Admin > Sponsors.`,
    url: `/admin/sponsors/${a.id}`,
    email: { subject: `Sponsor offer accepted: ${a.business_name}`, text: `${a.business_name} accepted the sponsor offer for ${what(a)}.\n\nAn admin gives final approval in Admin > Sponsors; any kiosk is given at that moment.` },
  }, null, "the coordinators");
}

/** A session opened in a city: tell the sponsors who asked "notify me when an event opens in my area". */
export async function sponsorAreaNotice(cityCode: string, event: { id: string; title: string; when: string }, actorId: string | null): Promise<NoticeMode> {
  const admin = createAdminClient();
  if (!admin) return "skipped";
  try {
    const { data } = await admin.rpc("sponsor_area_watchers", { p_city: cityCode });
    const rows = (data ?? []) as { applicant_id: string; business_name: string }[];
    if (rows.length === 0) return "skipped";
    const place = pilotCity(cityCode)?.label ?? "your area";
    return deliver([...new Set(rows.map((r) => r.applicant_id))], {
      title: `An event opened in ${place}`,
      body: `${event.title}, ${event.when}. You asked to hear about events in ${place}: apply to sponsor it if you like.`,
      url: applyHref({ event: event.id }).replace("#apply", "") + "#apply",
      email: { subject: `Sponsor opportunity in ${place}`, text: `You asked FLAME PH to tell you when an event opens in ${place}.\n\n${event.title}\n${event.when}\n\nApplying is free and holds no kiosk or ad slot.` },
    }, actorId, `${rows.length} sponsor(s)`);
  } catch { return "skipped"; }
}
