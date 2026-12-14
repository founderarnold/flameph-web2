"use server";
import { after } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { PROGRAM_KEY, WORKSHOP_ERRORS, pilotCity } from "@/lib/workshops";
import { canMessageMembers, runSeatJobs, sendWorkshopNotice } from "@/lib/workshops-server";
import { sponsorAreaNotice } from "@/lib/sponsor-notices";

// Admin > Workshop demand (0045). Admins and chapter leaders. The database checks who may act on which city (a chapter
// leader: their own chapter's cities), the 15 / 25 numbers and "once a week"; these call it with the coordinator's
// own sign-in, never the server key, then deliver any notice that is due.

const s = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const errKey = (m: string) => Object.keys(WORKSHOP_ERRORS).find((k) => m.includes(k)) ?? "bad_input";
const manila = (date: string, time: string) => (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? new Date(`${date}T${time}:00+08:00`).toISOString() : null);
const whenText = (iso: string, end: string | null) => {
  const d = new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "full", timeStyle: "short" });
  return end ? `${d} to ${new Date(end).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", timeStyle: "short" })}` : d;
};

/** Send a notice by hand to everyone signed up in a city (from 15 verified sign-ups, once a week). */
export async function notifyCity(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const city = s(fd.get("city"), 10);
  if (!pilotCity(city)) redirect("/admin/workshops?err=bad_input");
  // A preview copy of the site never messages real members (and does not use up the city's weekly notice).
  if (!canMessageMembers()) redirect(`/admin/workshops?err=preview_copy&city=${city}#city-${city}`);
  const { data, error } = await ctx.supabase.rpc("workshop_notify_manual", { p_city: city, p_program: PROGRAM_KEY });
  if (error || !data) redirect(`/admin/workshops?err=${errKey(error?.message ?? "")}&city=${city}#city-${city}`);
  // If a session is already open there, the notice points to it; otherwise it says a workshop is being planned.
  const { data: next } = await ctx.db.from("events").select("slug, title, starts_at, ends_at, venue")
    .eq("program_key", PROGRAM_KEY).eq("city_code", city).eq("status", "scheduled").eq("published", true)
    .gte("starts_at", new Date().toISOString()).order("starts_at").limit(1).maybeSingle();
  const notice = Number(data);
  after(() => sendWorkshopNotice(notice, next ? "session" : "manual", city,
    next ? { slug: next.slug, title: next.title, when: whenText(next.starts_at, next.ends_at), venue: next.venue ?? "" } : null));
  await ctx.audit("workshop_notify_manual", "workshop_notices", String(notice), { city_code: city });
  revalidatePath("/admin/workshops");
  redirect(`/admin/workshops?sent=${city}#city-${city}`);
}

/** Open a session in a city: date, AM / PM / whole day, venue and seats. Published at once with registration open. */
export async function openSession(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const city = s(fd.get("city"), 10);
  const date = s(fd.get("date"), 10);
  const starts = manila(date, s(fd.get("start"), 5));
  const ends = manila(date, s(fd.get("end"), 5));
  const capacity = Number(s(fd.get("capacity"), 6));
  if (!pilotCity(city) || !starts) redirect(`/admin/workshops?err=bad_input&city=${city}#city-${city}`);
  const { data, error } = await ctx.supabase.rpc("workshop_open_session", {
    p_city: city, p_starts: starts, p_ends: ends, p_session: s(fd.get("session"), 10), p_venue: s(fd.get("venue")),
    p_capacity: Number.isInteger(capacity) ? capacity : null, p_title: s(fd.get("title"), 160), p_description: s(fd.get("description"), 4000) || null,
    p_notify: fd.get("notify") === "on" && canMessageMembers(), p_program: PROGRAM_KEY,
  });
  if (error || !data) redirect(`/admin/workshops?err=${errKey(error?.message ?? "")}&city=${city}#city-${city}`);
  const res = data as { event_id: string; notice: number | null };
  const { data: ev } = await ctx.db.from("events").select("slug, title, starts_at, ends_at, venue").eq("id", res.event_id).single();
  if (res.notice && ev) {
    const notice = res.notice;
    after(() => sendWorkshopNotice(notice, "session", city, { slug: ev.slug, title: ev.title, when: whenText(ev.starts_at, ev.ends_at), venue: ev.venue ?? "" }));
  }
  // Phase 5: sponsors who asked "notify me when an event opens in my area" for this city (test-only until switched on).
  if (ev) { const evId = res.event_id, staff = ctx.user.id; after(() => sponsorAreaNotice(city, { id: evId, title: ev.title, when: whenText(ev.starts_at, ev.ends_at) }, staff)); }
  revalidateTag("content");
  revalidatePath("/workshops");
  revalidatePath("/admin/workshops");
  redirect(`/admin/workshops?opened=${encodeURIComponent(ev?.slug ?? "")}&notified=${res.notice ? 1 : 0}&city=${city}#city-${city}`);
}

/**
 * Change a session (Phase 4, 0048): date and times, AM / PM / whole day, venue, seats. The database checks the
 * coordinator's area, records the change once (new schedule version) and offers any new seats to the waitlist;
 * then everyone holding a seat, offer or waitlist place is told, and reminders follow the new date.
 */
export async function updateSession(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const id = s(fd.get("event"), 40);
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/workshops?err=bad_input");
  const cancel = fd.get("cancel") === "yes";
  const date = s(fd.get("date"), 10);
  const capacity = Number(s(fd.get("capacity"), 6));
  const { error } = await ctx.supabase.rpc("workshop_update_session", {
    p_event: id, p_starts: cancel ? null : manila(date, s(fd.get("start"), 5)), p_ends: cancel ? null : manila(date, s(fd.get("end"), 5)),
    p_session: cancel ? null : s(fd.get("session"), 10), p_venue: cancel ? null : s(fd.get("venue")),
    p_capacity: cancel ? null : Number.isInteger(capacity) ? capacity : null, p_cancel: cancel,
  });
  if (error) redirect(`/admin/workshops/sessions/${id}?err=${errKey(error.message)}`);
  after(() => runSeatJobs());
  revalidateTag("content");
  revalidatePath("/workshops");
  revalidatePath("/admin/workshops");
  redirect(`/admin/workshops/sessions/${id}?${cancel ? "cancelled" : "updated"}=1`);
}
