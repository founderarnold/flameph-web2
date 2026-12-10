import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import { pilotCity, PROGRAM_NAME } from "@/lib/workshops";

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

/** A seat freed up and the first person on the waitlist got it. */
export async function tellPromoted(userId: string, event: { title: string; slug: string | null }) {
  if (!canMessageMembers()) return;
  await notify(userId, "workshops", {
    title: "You have a seat now",
    body: `A seat opened up in ${event.title} and it is yours. If you can no longer come, please cancel so the next person gets it.`,
    url: event.slug ? `/workshops/${event.slug}` : "/account",
    email: { subject: `You have a seat: ${event.title}`, text: `A seat opened up in ${event.title} and it is now yours (you were first on the waitlist).\n\nIf you can no longer come, please cancel on the event page so the next person on the waitlist gets the seat.` },
  });
}
