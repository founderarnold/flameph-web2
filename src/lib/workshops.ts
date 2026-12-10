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

export type PilotSettings = { enabled: boolean; review_threshold: number; manual_min: number; regions: string[]; program_name?: string };
export const DEFAULT_PILOT: PilotSettings = { enabled: false, review_threshold: 25, manual_min: 15, regions: PILOT_REGIONS.map((r) => r.code) };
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
