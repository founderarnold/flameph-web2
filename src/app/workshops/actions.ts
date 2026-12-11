"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { PROGRAM_KEY, SESSION_PREFS, WORKSHOP_ERRORS, pilotCity } from "@/lib/workshops";
import { alertCoordinators, runSeatJobs, sendWorkshopNotice } from "@/lib/workshops-server";

// Workshop Pilot member actions (0045). Every rule (verified account, pilot cities, one row per city, seat limits,
// waitlist order) is enforced by the database; these only pass the member's choice on and send any notice that is due.

const s = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const back = (path: string, params: Record<string, string>, hash: string) => {
  const u = new URL(safeNext(path, "/workshops"), "https://x.invalid");
  for (const k of ["register", "seat", "ev", "err", "pos", "attend"]) u.searchParams.delete(k);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return `${u.pathname}${u.search}#${hash}`;
};

/** "I want to attend": save or change my city, AM / PM / Either, and optional date and venue wishes. */
export async function saveInterest(fd: FormData) {
  const { supabase } = await requireUser("/workshops#attend");
  const city = s(fd.get("city"), 10);
  const session = s(fd.get("session"), 10);
  const date = s(fd.get("date"), 10);
  if (!pilotCity(city) || !(session in SESSION_PREFS)) redirect(back("/workshops", { attend: "error", err: "bad_input" }, "attend"));
  const { data, error } = await supabase.rpc("workshop_interest_save", {
    p_city: city, p_session: session, p_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null, p_venue: s(fd.get("venue")) || null, p_program: PROGRAM_KEY,
  });
  if (error) redirect(back("/workshops", { attend: "error", err: errorKey(error.message) }, "attend"));
  const res = data as { count: number; auto_notice: number | null };
  if (res?.auto_notice) {
    // This sign-up took the city past the review number: tell everyone signed up there, and its coordinators.
    const notice = res.auto_notice, count = res.count;
    after(async () => { await sendWorkshopNotice(notice, "auto", city); await alertCoordinators(city, count); });
  }
  revalidatePath("/workshops");
  redirect(back("/workshops", { attend: "saved" }, "attend"));
}

export async function withdrawInterest(fd: FormData) {
  const { supabase } = await requireUser("/workshops#attend");
  const city = s(fd.get("city"), 10);
  if (pilotCity(city)) await supabase.rpc("workshop_interest_withdraw", { p_city: city, p_program: PROGRAM_KEY });
  revalidatePath("/workshops");
  redirect(back("/workshops", { attend: "removed" }, "attend"));
}

/** Register for an event: a confirmed seat, or a waitlist place when it is full. Visitors are sent to sign up first. */
export async function takeSeat(fd: FormData) {
  const eventId = uuid(s(fd.get("event"), 40));
  const path = safeNext(s(fd.get("path"), 300), "/workshops");
  if (!eventId) redirect(path);
  const { supabase } = await requireUser(`${path}${path.includes("?") ? "&" : "?"}register=${eventId}#event-${eventId}`);
  const { data, error } = await supabase.rpc("event_take_seat", { p_event: eventId });
  if (error) redirect(back(path, { ev: eventId, err: errorKey(error.message) }, `event-${eventId}`));
  const res = data as { status: string; position: number | null };
  after(() => runSeatJobs());   // taking a seat may have ended offers that ran out and moved them on
  revalidatePath(path.split("?")[0]);
  redirect(back(path, { ev: eventId, seat: res.status, ...(res.position ? { pos: String(res.position) } : {}) }, `event-${eventId}`));
}

export async function cancelSeat(fd: FormData) {
  const eventId = uuid(s(fd.get("event"), 40));
  const path = safeNext(s(fd.get("path"), 300), "/workshops");
  if (!eventId) redirect(path);
  const { supabase } = await requireUser(path);
  const { error } = await supabase.rpc("event_cancel_seat", { p_event: eventId });
  if (error) redirect(back(path, { ev: eventId, err: errorKey(error.message) }, `event-${eventId}`));
  // The freed seat is offered to the next eligible person on the waitlist (0048); tell them now.
  after(() => runSeatJobs());
  revalidatePath(path.split("?")[0]);
  redirect(back(path, { ev: eventId, seat: "cancelled" }, `event-${eventId}`));
}

/** Answer a seat offer: yes = confirmed seat; no = the offer moves to the next person in line (0048). */
export async function respondOffer(fd: FormData) {
  const eventId = uuid(s(fd.get("event"), 40));
  const path = safeNext(s(fd.get("path"), 300), "/workshops");
  if (!eventId) redirect(path);
  const accept = fd.get("answer") === "yes";
  const { supabase } = await requireUser(`${path}#event-${eventId}`);
  const { error } = await supabase.rpc("event_offer_respond", { p_event: eventId, p_accept: accept });
  if (error) {
    after(() => runSeatJobs());
    redirect(back(path, { ev: eventId, err: errorKey(error.message) }, `event-${eventId}`));
  }
  after(() => runSeatJobs());
  revalidatePath(path.split("?")[0]);
  redirect(back(path, { ev: eventId, seat: accept ? "confirmed" : "declined" }, `event-${eventId}`));
}

/** The database refusal as a short key for the page (shown in plain words from WORKSHOP_ERRORS). */
const errorKey = (m: string) => Object.keys(WORKSHOP_ERRORS).find((k) => m.includes(k)) ?? "bad_input";
