// Workshop Pilot Phase 8 (migration 0052): what each sponsor / ad number counts, and the small rules the website uses
// before it asks the database to count anything. No server-only imports here (used by the tests).
//
// Privacy: the database keeps NUMBERS ONLY (one row per campaign, placement and Manila day). To stop the same person
// being counted twice in a day, the website's server makes a one-way code from the visitor's internet address and
// browser name, the card, the place, the kind and the day, mixed with a server secret. The address and browser name are
// never stored; the code itself is deleted after 2 days and cannot be turned back into an address. No cookie is set.

/** What each number means. Shown next to every report, in the same words. */
export const METRIC_DEFINITIONS = {
  views: "Views: a card was at least half on screen for at least 1 second. One person counts once per card, place and day.",
  clicks: "Clicks: someone pressed the card's button or link. One person counts once per card, place and day.",
  qr_scans: "Kiosk QR scans: someone opened the QR code printed at the sponsor's booth. One phone counts once per card and day.",
  click_rate: "Click rate: clicks divided by views.",
  scope: "Counted on FLAMEPH.org only (the homepage, event pages and chapter pages) while each place is switched on, and only while the card is approved and inside its dates. Search engines, link previews and other robots are not counted. Other websites and social media posts are not counted here: see the promotion checklist.",
  privacy: "Numbers only. No names, emails, phone numbers, attendee lists, internet addresses or device IDs are kept. No promise of reach or sales.",
} as const;

export type MetricKind = "view" | "click" | "qr_scan";
export const METRIC_KINDS: MetricKind[] = ["view", "click", "qr_scan"];

/** Pages that count views and clicks (the kiosk QR counts scans only, from /k/<campaign>). */
export const COUNTED_PLACEMENTS = ["home_sponsor_spotlight", "event_meet_sponsors", "chapter_locality", "events_list_block", "directory_slot"] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Robots, link previews and page checkers are never counted. */
const ROBOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|viber|skype|discord|embedly|headless|lighthouse|pagespeed|gtmetrix|curl|wget|python|node-fetch|axios|go-http|java\//i;
export const isRobot = (ua: string | null | undefined) => !ua || ua.length < 20 || ROBOT.test(ua);

/** A view or click message from the page. Anything else is ignored. */
export function readBeacon(v: unknown): { campaign: string; placement: string; kind: "view" | "click" } | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (!isUuid(r.c) || typeof r.p !== "string" || !(COUNTED_PLACEMENTS as readonly string[]).includes(r.p)) return null;
  if (r.k !== "view" && r.k !== "click") return null;
  return { campaign: r.c.toLowerCase(), placement: r.p, kind: r.k };
}

/** The Manila day ("2026-12-14"), the same day the database uses. */
export const manilaDay = (d = new Date()) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10);

/** The text that is hashed (with the server secret) into the duplicate-guard code. */
export const fingerprintInput = (who: string, campaign: string, placement: string, kind: MetricKind, day: string) =>
  [who, campaign, placement, kind, day].join("|");

/** Only same-site pages may send counts. */
export function sameSite(origin: string | null, host: string | null, fetchSite: string | null) {
  if (fetchSite && fetchSite !== "same-origin") return false;
  if (!origin) return fetchSite === "same-origin";
  try { return !!host && new URL(origin).host === host; } catch { return false; }
}

/** One line of the admin report (ad_report_totals). */
export type TotalRow = { campaign_id: string; kind: string; label: string; status: string; headline: string; business_name: string; placement: string;
  views: number; clicks: number; qr_scans: number; days: number; first_day: string; last_day: string };

export type MetricRow = { placement: string; day?: string; views: number; clicks: number; qr_scans: number };

/** Add up rows by placement, plus a grand total. */
export function totalsByPlacement(rows: MetricRow[]) {
  const by = new Map<string, { placement: string; views: number; clicks: number; qr_scans: number }>();
  const all = { placement: "all", views: 0, clicks: 0, qr_scans: 0 };
  for (const r of rows) {
    const t = by.get(r.placement) ?? { placement: r.placement, views: 0, clicks: 0, qr_scans: 0 };
    t.views += Number(r.views) || 0; t.clicks += Number(r.clicks) || 0; t.qr_scans += Number(r.qr_scans) || 0;
    by.set(r.placement, t);
    all.views += Number(r.views) || 0; all.clicks += Number(r.clicks) || 0; all.qr_scans += Number(r.qr_scans) || 0;
  }
  return { rows: [...by.values()].sort((a, b) => a.placement.localeCompare(b.placement)), all };
}

/** "3.2%" or "–" when there are no views. */
export const clickRate = (clicks: number, views: number) => (views > 0 ? `${(Math.round((clicks / views) * 1000) / 10).toFixed(1)}%` : "–");

/** A report date range from the address bar: default the last 30 Manila days; at most 400 days. */
export function reportRange(from?: string, to?: string, today = manilaDay()) {
  const ok = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  const end = ok(to) ?? today;
  const start = ok(from) ?? new Date(Date.parse(end) - 29 * 86400_000).toISOString().slice(0, 10);
  if (start > end) return { from: end, to: end };
  if ((Date.parse(end) - Date.parse(start)) / 86400_000 > 400) return { from: new Date(Date.parse(end) - 400 * 86400_000).toISOString().slice(0, 10), to: end };
  return { from: start, to: end };
}

/** One CSV cell. Text that a spreadsheet could run as a formula is made plain text. */
export function csvCell(v: unknown) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
