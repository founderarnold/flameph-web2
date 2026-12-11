// Workshop Pilot (migration 0045): "I want to attend", verified counts per city, sessions, seats and waitlist.
// Shared by the pages, the admin screen and the tests. No server-only imports here.
import { PH_PLACES, PH_PROVINCES } from "@/content/ph-psgc";
import { townLabel } from "@/lib/ph-towns";

/** The one program in the pilot. The database keeps the key; the name shows on pages and notices. */
export const PROGRAM_KEY = "sugpuin-ai";
export const PROGRAM_NAME = "Sugpuin ang Kahirapan Through Entrepreneurship and Artificial Intelligence Workshop";

/** Pilot regions (PSGC codes), the same defaults as the workshop_pilot setting in 0045. */
export const PILOT_REGIONS = [
  { code: "1300000000", label: "NCR (Metro Manila)" },
  { code: "0400000000", label: "CALABARZON (Region IV-A)" },
  { code: "0300000000", label: "Central Luzon (Region III)" },
] as const;

/**
 * offer_hours (0048): how long the next person on a waitlist has to confirm a freed seat (0 = give it at once).
 * qr_attendance: QR check-in is a later phase and stays off; nothing reads it as on yet.
 */
export type PilotSettings = { enabled: boolean; review_threshold: number; manual_min: number; regions: string[]; program_name?: string; offer_hours: number; qr_attendance: boolean };
export const DEFAULT_PILOT: PilotSettings = { enabled: false, review_threshold: 25, manual_min: 15, regions: PILOT_REGIONS.map((r) => r.code), offer_hours: 24, qr_attendance: false };
export const pilotSettings = (v: unknown): PilotSettings => ({ ...DEFAULT_PILOT, ...((v && typeof v === "object" ? v : {}) as Partial<PilotSettings>) });

const provinceName = new Map(PH_PROVINCES.map(([code, name]) => [code, name]));

export type PilotCity = { code: string; name: string; label: string; province: string; region: string };

/** Every city and municipality in the pilot regions, grouped by province (NCR = "Metro Manila"), A to Z. */
export const PILOT_CITIES: PilotCity[] = PH_PLACES
  .filter(([, , , region]) => PILOT_REGIONS.some((r) => r.code === region))
  .map(([code, name, prov, region]) => {
    const province = provinceName.get(prov) ?? "Metro Manila";
    return { code, name: townLabel(name), label: `${townLabel(name)}, ${province}`, province, region };
  })
  .sort((a, b) => a.province.localeCompare(b.province) || a.name.localeCompare(b.name));

export const pilotCity = (code: string | null | undefined) => PILOT_CITIES.find((c) => c.code === code) ?? null;

/** Provinces of one pilot region, A to Z. */
export const provincesInRegion = (region: string) => [...new Set(PILOT_CITIES.filter((c) => c.region === region).map((c) => c.province))].sort();

export const SESSION_PREFS = { am: "Morning (AM)", pm: "Afternoon (PM)", either: "Either is fine" } as const;
export type SessionPref = keyof typeof SESSION_PREFS;
export const SESSION_LABEL: Record<string, string> = { am: "Morning (AM)", pm: "Afternoon (PM)", whole_day: "Whole day" };

/** Database refusals in plain words. */
export const WORKSHOP_ERRORS: Record<string, string> = {
  not_signed_in: "Please sign up or log in first.",
  not_verified: "Please confirm your email address first. We sent you a link when you signed up; you can ask for a new one in Account.",
  pilot_off: "Sign-ups for this workshop are not open yet.",
  outside_pilot: "This pilot covers NCR, CALABARZON and Central Luzon only for now.",
  bad_input: "Please check the details and try again.",
  bad_date: "Please choose a date from today up to one year ahead, or leave it empty.",
  too_many_cities: "You can sign up for up to 3 cities or towns. Remove one first.",
  below_minimum: "A notice can be sent once the city has enough verified sign-ups.",
  sent_recently: "A notice was already sent for this city in the last 7 days.",
  not_allowed: "This city is outside your chapter.",
  not_found: "This event is not open for registration.",
  closed: "Registration for this event is closed.",
  preview_copy: "This is a preview copy of the site, so no notice was sent. Notices go out only from www.flameph.org.",
  already_seated: "You already have a seat (or a seat offer) in another session of this workshop in the same city. Cancel that one first if you want this one instead.",
  offer_expired: "Sorry, the time to confirm this seat has passed, so it went to the next person in line. You can join the waitlist again.",
  no_offer: "There is no seat offer waiting for you in this session.",
  below_taken: "Seats cannot go below the number already given or offered. Ask people to cancel first, or keep the number.",
};
export const workshopError = (message: string | undefined | null) => {
  const key = Object.keys(WORKSHOP_ERRORS).find((k) => message?.includes(k));
  return key ? WORKSHOP_ERRORS[key] : "Something went wrong. Please try again.";
};

/** "Imus City, Cavite · 32 signed up for updates". Not a seat count. */
export const countLine = (label: string, n: number) => `${label} · ${n} signed up for updates`;

/** Where a visitor goes to sign up, coming back to the same event with registration ready to finish. */
export function signUpToRegister(path: string, eventId: string) {
  const back = `${path}${path.includes("?") ? "&" : "?"}register=${eventId}#event-${eventId}`;
  return { join: `/join?next=${encodeURIComponent(back)}`, login: `/login?next=${encodeURIComponent(back)}` };
}

/** One row of the public count (workshop_counts in 0045). Cities with no verified sign-ups have no row. */
export type CityCount = { city_code: string; signups: number };

/** The public number for one city: 0 when nobody (verified) has signed up there yet. */
export const cityCount = (counts: CityCount[], code: string) => counts.find((c) => c.city_code === code)?.signups ?? 0;

/** Verified sign-ups per pilot region, every region listed, 0 included. */
export const regionTotals = (counts: CityCount[]) => PILOT_REGIONS.map((r) => ({
  ...r,
  signups: counts.reduce((n, c) => n + (pilotCity(c.city_code)?.region === r.code ? c.signups : 0), 0),
}));

// ---------------------------------------------------------------------------------------------------------------------
// Phase 4 (0048): coordinator totals, seat offers, calendar details. Pure helpers (tested in tests/workshop-phase4.test.mjs).
// ---------------------------------------------------------------------------------------------------------------------

/** One row of the coordinator view (workshop_demand in 0048). */
export type DemandRow = {
  city_code: string; city: string; province: string | null; region_code: string; signups: number; am: number; pm: number; either: number;
  confirmed: number; offered: number; waitlisted: number; needing_seat: number; upcoming_sessions: number; flagged: boolean;
  last_notice_kind: string | null; last_notice_at: string | null; auto_sent: boolean;
};

/** Totals for everything a coordinator can see, kept separate (a member may sign up in up to 3 cities). */
export function demandTotals(rows: Pick<DemandRow, "signups" | "am" | "pm" | "either" | "confirmed" | "offered" | "waitlisted" | "needing_seat" | "flagged">[]) {
  const t = { cities: rows.length, signups: 0, am: 0, pm: 0, either: 0, confirmed: 0, offered: 0, waitlisted: 0, needing_seat: 0, flagged: 0 };
  for (const r of rows) {
    t.signups += r.signups; t.am += r.am; t.pm += r.pm; t.either += r.either; t.confirmed += r.confirmed;
    t.offered += r.offered ?? 0; t.waitlisted += r.waitlisted; t.needing_seat += r.needing_seat; t.flagged += r.flagged ? 1 : 0;
  }
  return t;
}

/** "Your scope" line for the coordinator view (workshop_my_scope in 0048). */
export type ScopeRow = { level: "national" | "region" | "province" | "city" | "none"; label: string };
export function scopeLine(rows: ScopeRow[]) {
  if (rows.some((r) => r.level === "national")) return "National: every pilot city";
  const named = rows.filter((r) => r.level !== "none");
  if (named.length === 0) return "No area yet: an admin sets your chapter's city, province or region";
  const word = { region: "Region", province: "Province", city: "City / town" } as Record<string, string>;
  return named.map((r) => `${word[r.level]}: ${r.label}`).join(" · ");
}

/** Seats still free: capacity minus confirmed seats and offers waiting for an answer (offers hold a seat). */
export const seatsLeft = (capacity: number | null, c: { confirmed: number; offered?: number } | undefined) =>
  capacity == null || !c ? null : Math.max(capacity - c.confirmed - (c.offered ?? 0), 0);

const manilaTime = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", ...opts });
/** "Saturday, 9 January 2027 at 9:00 AM to 12:00 PM" in Philippine time. Used on the page, in notices and reminders. */
export function sessionWhen(starts: string, ends: string | null) {
  const d = manilaTime(starts, { dateStyle: "full", timeStyle: "short" });
  return ends ? `${d} to ${manilaTime(ends, { timeStyle: "short" })}` : d;
}

export type CalendarEvent = {
  id: string; slug: string | null; title: string; starts_at: string; ends_at: string | null; venue: string | null; city: string | null;
  province: string | null; description: string | null; status: string; schedule_version?: number | null; updated_at?: string | null;
};
const SITE = "https://www.flameph.org";
const icsStamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (v: string) => v.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
/** Lines longer than 75 bytes are folded (RFC 5545). */
const bytes = (v: string) => new TextEncoder().encode(v).length;
const fold = (line: string) => {
  const out: string[] = []; let rest = line;
  while (bytes(rest) > 75) {
    let n = 75; while (bytes(rest.slice(0, n)) > 75) n--;
    out.push(rest.slice(0, n)); rest = " " + rest.slice(n);
  }
  out.push(rest);
  return out.join("\r\n");
};
const endOf = (e: CalendarEvent) => e.ends_at ?? new Date(new Date(e.starts_at).getTime() + 3 * 3600_000).toISOString();
export const eventPlace = (e: Pick<CalendarEvent, "venue" | "city" | "province">) => [e.venue, e.city, e.province].filter(Boolean).join(", ");

/**
 * Calendar file for one session. The same UID every time and SEQUENCE = the session's schedule version (raised by the
 * database on every reschedule), so a calendar that already has it updates the entry instead of adding a second one.
 * A cancelled session is sent as STATUS:CANCELLED.
 */
export function eventIcs(e: CalendarEvent) {
  const url = e.slug ? `${SITE}/workshops/${e.slug}` : `${SITE}/workshops`;
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FLAME PH//Workshops//EN", "CALSCALE:GREGORIAN",
    `METHOD:${e.status === "cancelled" ? "CANCEL" : "PUBLISH"}`,
    "BEGIN:VEVENT",
    `UID:event-${e.id}@flameph.org`,
    `SEQUENCE:${Math.max(0, e.schedule_version ?? 0)}`,
    `DTSTAMP:${icsStamp(e.updated_at ?? e.starts_at)}`,
    `DTSTART:${icsStamp(e.starts_at)}`,
    `DTEND:${icsStamp(endOf(e))}`,
    `SUMMARY:${icsText(e.title)}`,
    `LOCATION:${icsText(eventPlace(e))}`,
    `DESCRIPTION:${icsText(`${e.description ? `${e.description}\n\n` : ""}Details and your seat: ${url}`)}`,
    `URL:${url}`,
    `STATUS:${e.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(e.title)}`, "TRIGGER:-PT24H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** "Add to Google Calendar" link with the current details. */
export function googleCalendarUrl(e: CalendarEvent) {
  const u = new URL("https://calendar.google.com/calendar/render");
  u.searchParams.set("action", "TEMPLATE");
  u.searchParams.set("text", e.title);
  u.searchParams.set("dates", `${icsStamp(e.starts_at)}/${icsStamp(endOf(e))}`);
  u.searchParams.set("location", eventPlace(e));
  u.searchParams.set("details", `Details and your seat: ${e.slug ? `${SITE}/workshops/${e.slug}` : `${SITE}/workshops`}`);
  u.searchParams.set("ctz", "Asia/Manila");
  return u.toString();
}

/** What changed between two versions of a session, in plain words (for the change notice). */
export function changeSummary(before: Record<string, unknown>, after: Record<string, unknown>) {
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  const out: string[] = [];
  if (after.status === "cancelled") return ["This session has been cancelled."];
  if (s(before.starts_at) !== s(after.starts_at) || s(before.ends_at) !== s(after.ends_at)) out.push(`New date and time: ${sessionWhen(String(after.starts_at), s(after.ends_at))}`);
  if (s(before.session) !== s(after.session) && s(after.session)) out.push(`Session: ${SESSION_LABEL[String(after.session)] ?? after.session}`);
  const place = (v: Record<string, unknown>) => [v.venue, v.city, v.province].filter((x) => typeof x === "string" && x).join(", ");
  if (place(before) !== place(after)) out.push(`New venue: ${place(after)}`);
  if (s(before.online_url) !== s(after.online_url) && s(after.online_url)) out.push(`New online link: ${after.online_url}`);
  return out.length ? out : ["Some session details were updated."];
}
