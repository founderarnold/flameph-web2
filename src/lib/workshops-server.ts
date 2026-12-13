import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import { changeSummary, eventPlace, pilotCity, PROGRAM_NAME, sessionWhen, type CalendarEvent } from "@/lib/workshops";

// Sends the Workshop Pilot notices (0045). The database decides WHEN a notice may go (15 by hand, automatic past 25,
// once per session) and records it in workshop_notices; this file only delivers it, through the same notify() as the
// rest of the site: Inbox, phone push and email, each by the member's own "Workshops and events" choices.
// Recipients come from workshop_notice_recipients(), which only the server key can call.

type NoticeKind = "manual" | "auto" | "session";

/**
 * Real members are only ever told from the live site. Preview builds (every pull request) and local runs may share the
 * live database, so there the notice is recorded as usual but nobody is messaged (Phase 3 rule).
 */
export const canMessageMembers = (env: Record<string, string | undefined> = process.env) =>
  env.VERCEL_ENV ? env.VERCEL_ENV === "production" : env.NODE_ENV === "production" && env.WORKSHOP_SEND_LOCAL === "1";

const BATCH = 10;   // members told at a time, so one notice to a few hundred people stays gentle on email and push

async function deliver(userIds: string[], send: (id: string) => Promise<unknown>) {
  if (!canMessageMembers()) { console.info(`[workshops] preview build: ${userIds.length} notice(s) not sent`); return; }
  for (let i = 0; i < userIds.length; i += BATCH) await Promise.all(userIds.slice(i, i + BATCH).map(send));
}

/** Delivers one notice to the verified members signed up in that city. Never throws. Returns how many were told. */
export async function sendWorkshopNotice(noticeId: number, kind: NoticeKind, cityCode: string,
  session?: { slug: string; title: string; when: string; venue: string } | null): Promise<number> {
  const admin = createAdminClient();
  if (!admin || !canMessageMembers()) return 0;
  try {
    const { data } = await admin.rpc("workshop_notice_recipients", { p_notice: noticeId });
    const ids = ((data ?? []) as unknown[]).map((v) => (typeof v === "string" ? v : String((v as Record<string, unknown>)?.workshop_notice_recipients ?? ""))).filter(Boolean);
    const place = pilotCity(cityCode)?.label ?? "your area";
    const note = kind === "session" && session
      ? {
          title: `A workshop is open in ${place}`,
          body: `${session.when} at ${session.venue}. Seats are limited: confirm yours on the workshop page.`,
          url: `/workshops/${session.slug}`,
          email: {
            subject: `Workshop open in ${place}: confirm your seat`,
            text: `Good news! You signed up for updates about the ${PROGRAM_NAME} in ${place}.\n\nA session is now open:\n${session.title}\n${session.when}\n${session.venue}\n\nSeats are limited and go to those who confirm first. When the session is full you can join its waitlist.`,
          },
        }
      : {
          title: `${place}: enough sign-ups to plan a workshop`,
          body: "Your area has enough sign-ups, so our team is now planning a workshop. No seat is reserved yet; we will tell you when a session opens.",
          url: "/workshops#attend",
          email: {
            subject: `${place}: we are planning a workshop near you`,
            text: `You signed up for updates about the ${PROGRAM_NAME} in ${place}.\n\nYour area now has enough sign-ups, so the FLAME PH workshop team is planning a session there. No seat is reserved yet. We will send you another notice when the date and venue are set, so you can confirm a seat.\n\nInvite friends and fellow entrepreneurs in ${place} to sign up too.`,
          },
        };
    await deliver(ids, (id) => notify(id, "workshops", note));
    return ids.length;
  } catch {
    return 0;
  }
}

/** When a city passes the review number: tell its coordinators (admins and the chapter leaders whose chapter covers it). */
export async function alertCoordinators(cityCode: string, signups: number) {
  const admin = createAdminClient();
  if (!admin || !canMessageMembers()) return;
  try {
    const { data } = await admin.rpc("workshop_city_coordinators", { p_city: cityCode });
    const ids = ((data ?? []) as unknown[]).map((v) => (typeof v === "string" ? v : String((v as Record<string, unknown>)?.workshop_city_coordinators ?? ""))).filter(Boolean);
    const place = pilotCity(cityCode)?.label ?? cityCode;
    await deliver(ids, (id) => notify(id, "workshops", {
      title: `Review: ${place} has ${signups} workshop sign-ups`,
      body: "This city has reached the review number. Check the session preferences and open a session when a date and venue are ready.",
      url: `/admin/workshops?city=${cityCode}`,
      email: { subject: `Workshop demand review: ${place} (${signups} sign-ups)`, text: `${place} now has ${signups} verified sign-ups for the ${PROGRAM_NAME}.\n\nNothing is published automatically. Open Admin > Workshop demand to see AM / PM preferences and open a session when the date, venue and seats are confirmed.` },
    }));
  } catch { /* the city also shows as flagged in Admin > Workshop demand */ }
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase 4 (0048): seat offers, schedule changes and reminders. The database decides and records everything; these
// "claim" what is due (marking it handled in the same step, so two runs never send twice) and deliver it.
// On preview copies nothing is claimed, so nothing is lost: the live site sends it.
// ---------------------------------------------------------------------------------------------------------------------

type Ev = CalendarEvent & { type: string; session: string | null };
async function eventsById(admin: NonNullable<ReturnType<typeof createAdminClient>>, ids: string[]) {
  const map = new Map<string, Ev>();
  if (ids.length === 0) return map;
  const { data } = await admin.from("events").select("id, slug, title, type, starts_at, ends_at, venue, city, province, description, status, session, schedule_version, updated_at").in("id", [...new Set(ids)]);
  for (const e of (data ?? []) as Ev[]) map.set(e.id, e);
  return map;
}
const pageOf = (e: Ev | undefined) => (e?.slug && ["workshop", "training"].includes(e.type) ? `/workshops/${e.slug}` : "/account");
const until = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

/** Seat offers made, seats given from the waitlist, and offers that ran out. Returns how many were told. */
export async function deliverSeatNews(): Promise<number> {
  const admin = createAdminClient();
  if (!admin || !canMessageMembers()) return 0;
  try {
    const { data } = await admin.rpc("event_seat_news_claim", { p_limit: 200 });
    const rows = (data ?? []) as { event_id: string; user_id: string; status: string; offer_expires_at: string | null; ended_reason: string | null }[];
    const evs = await eventsById(admin, rows.map((r) => r.event_id));
    const notes = rows.map((r) => {
      const e = evs.get(r.event_id); const title = e?.title ?? "your event"; const url = pageOf(e);
      const when = e ? `${sessionWhen(e.starts_at, e.ends_at)}, ${eventPlace(e)}` : "";
      if (r.status === "offered" && r.offer_expires_at) return { id: r.user_id, note: {
        title: "A seat opened up for you",
        body: `${title}: please confirm by ${until(r.offer_expires_at)} or it goes to the next person in line.`,
        url,
        email: { subject: `Confirm your seat by ${until(r.offer_expires_at)}: ${title}`, text: `A seat opened up in ${title} and you are next in line.\n\n${when}\n\nPlease confirm (or decline) on the event page by ${until(r.offer_expires_at)} (Philippine time). If we do not hear from you by then, the seat goes to the next person on the waitlist.` },
      } };
      if (r.status === "confirmed") return { id: r.user_id, note: {
        title: "You have a seat now",
        body: `A seat opened up in ${title} and it is yours. If you can no longer come, please cancel so the next person gets it.`,
        url,
        email: { subject: `You have a seat: ${title}`, text: `A seat opened up in ${title} and it is now yours (you were next on the waitlist).\n\n${when}\n\nIf you can no longer come, please cancel on the event page so the next person on the waitlist gets the seat.` },
      } };
      if (r.ended_reason === "expired") return { id: r.user_id, note: {
        title: "Your seat offer has ended",
        body: `The time to confirm a seat in ${title} has passed, so it went to the next person. You can join the waitlist again.`,
        url,
        email: { subject: `Seat offer ended: ${title}`, text: `We offered you a seat in ${title}, but it was not confirmed in time, so it went to the next person on the waitlist.\n\nYou can join the waitlist again on the event page.` },
      } };
      return null;
    }).filter((x): x is NonNullable<typeof x> => x !== null);
    for (let i = 0; i < notes.length; i += BATCH) await Promise.all(notes.slice(i, i + BATCH).map((n) => notify(n.id, "workshops", n.note)));
    return notes.length;
  } catch { return 0; }
}

/** A session was moved or cancelled: tell everyone holding a seat, an offer or a waitlist place, with the new details. */
export async function deliverScheduleChanges(): Promise<number> {
  const admin = createAdminClient();
  if (!admin || !canMessageMembers()) return 0;
  let told = 0;
  try {
    const { data } = await admin.rpc("event_changes_claim", { p_limit: 50 });
    const changes = (data ?? []) as { id: number; event_id: string; kind: string; before: Record<string, unknown>; after: Record<string, unknown> }[];
    const evs = await eventsById(admin, changes.map((c) => c.event_id));
    for (const c of changes) {
      const e = evs.get(c.event_id);
      const { data: who } = await admin.rpc("event_change_recipients", { p_change: c.id });
      const ids = ((who ?? []) as unknown[]).map((v) => (typeof v === "string" ? v : String((v as Record<string, unknown>)?.event_change_recipients ?? ""))).filter(Boolean);
      const lines = changeSummary(c.before, c.after);
      const title = e?.title ?? "your event";
      const cancelled = c.kind === "cancelled";
      await deliver(ids, (id) => notify(id, "workshops", {
        title: cancelled ? `Cancelled: ${title}` : `Updated: ${title}`,
        body: lines.join(" "),
        url: pageOf(e),
        email: {
          subject: cancelled ? `Cancelled: ${title}` : `Schedule change: ${title}`,
          text: `${cancelled ? `We are sorry: ${title} has been cancelled. Watch the Workshops page for a new date.` : `${title} has changed:\n\n${lines.join("\n")}`}\n\n${cancelled ? "" : "Your seat or waitlist place stays the same. If you can no longer come, please cancel on the event page so the next person gets the seat. If you saved it to your calendar, open the event page and add it again: your calendar updates the same entry.\n\n"}Event page: https://www.flameph.org${pageOf(e)}`,
        },
      }));
      told += ids.length;
    }
  } catch { /* the change stays on the event page; the next run continues */ }
  return told;
}

/** The day-before reminder for confirmed seats, with the session's CURRENT details (re-sent after a reschedule). */
export async function sendReminders(): Promise<number> {
  const admin = createAdminClient();
  if (!admin || !canMessageMembers()) return 0;
  try {
    const { data } = await admin.rpc("event_reminders_claim", { p_limit: 500 });
    const rows = (data ?? []) as { event_id: string; user_id: string }[];
    const evs = await eventsById(admin, rows.map((r) => r.event_id));
    const due = rows.filter((r) => evs.get(r.event_id)?.status === "scheduled");
    for (let i = 0; i < due.length; i += BATCH) await Promise.all(due.slice(i, i + BATCH).map((r) => {
      const e = evs.get(r.event_id)!;
      return notify(r.user_id, "workshops", {
        title: `Reminder: ${e.title}`,
        body: `${sessionWhen(e.starts_at, e.ends_at)} at ${eventPlace(e)}.`,
        url: pageOf(e),
        email: { subject: `Reminder: ${e.title} is coming up`, text: `See you soon!\n\n${e.title}\n${sessionWhen(e.starts_at, e.ends_at)}\n${eventPlace(e)}\n\nIf you can no longer come, please cancel on the event page so someone on the waitlist gets your seat: https://www.flameph.org${pageOf(e)}` },
      });
    }));
    return due.length;
  } catch { return 0; }
}

/** Everything that may be due after a seat or session change (and hourly from /api/cron/workshops). */
export async function runSeatJobs() {
  const admin = createAdminClient();
  if (!admin) return { moved: 0, news: 0, changes: 0, reminders: 0 };
  const { data: moved } = await admin.rpc("event_expire_offers");
  const news = await deliverSeatNews();
  const changes = await deliverScheduleChanges();
  const reminders = await sendReminders();
  return { moved: Number(moved ?? 0), news, changes, reminders };
}
