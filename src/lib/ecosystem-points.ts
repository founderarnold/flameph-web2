// Rules for reward points from other FLAME PH sites (/api/ecosystem/point-events and /api/ecosystem/points, database
// update 0059). FLAME PH stays the only points balance: sites report what a member did, FLAME PH decides the points.
// Pure functions, no imports, so tests can run them directly. The numbers must match ecosystem_point_award() in 0059.

/** Sites allowed to send point events. Must match ecosystem_point_events_client_check in 0059. */
export const POINT_SOURCES = ["negosyodepot"];

/** Points per event, and the plain-words rule shown to members. */
export const SITE_POINTS: Record<string, { points: number; label: string; rule: string; sendable: boolean }> = {
  first_listing_approved: { points: 30, label: "First listing approved", rule: "Once", sendable: true },
  profile_complete: { points: 15, label: "Business profile 100% complete", rule: "Once", sendable: true },
  quote_answered_fast: { points: 5, label: "Quote request answered within 48 hours", rule: "Up to 10 a month", sendable: true },
  deal_confirmed: { points: 20, label: "Deal confirmed by both sides", rule: "Each deal", sendable: true },
  deal_review: { points: 10, label: "Review after a completed deal", rule: "Each deal", sendable: true },
  referral_first_listing: { points: 50, label: "A friend you invited got their first listing approved", rule: "Once per friend", sendable: false },
};
/** Caps per member and site, Philippine time. */
export const SITE_POINT_CAPS = { day: 100, month: 400 };

/** Levels go by points earned in total (spending points never lowers a level). Precious metal and gem names (owner,
 *  21 Dec 2026), so members see at a glance how valuable their level is. Kept apart from paid membership tiers
 *  (Apprentice to Champion); trust badges are named by deals (records.ts), not by metals. */
export const POINT_LEVELS = [
  { name: "Silver", min: 0 },
  { name: "Gold", min: 100 },
  { name: "Platinum", min: 300 },
  { name: "Diamond", min: 750 },
  { name: "Black Diamond", min: 1500 },
];

/** The sites that share one FLAME PH points balance. Same list and words on every site. */
export const ECOSYSTEM_SITES = [
  { name: "FLAME PH", url: "https://www.flameph.org" },
  { name: "NegosyoDepot", url: "https://www.negosyodepot.com" },
  { name: "MarketplacePH", url: "https://www.marketplaceph.com" },
  { name: "Manager's Pizza", url: "https://www.managerspizza.com" },
];

export function pointLevel(earned: number) {
  const e = Math.max(0, Math.floor(Number(earned) || 0));
  const i = POINT_LEVELS.reduce((at, l, k) => (e >= l.min ? k : at), 0);
  const next = POINT_LEVELS[i + 1] ?? null;
  return { name: POINT_LEVELS[i].name, step: i + 1, of: POINT_LEVELS.length, next: next?.name ?? null, toNext: next ? next.min - e : 0, min: POINT_LEVELS[i].min, nextMin: next?.min ?? null };
}

export type PointResult = "added" | "duplicate" | "capped" | "voided" | "already" | "missing" | "invalid" | "off" | "unknown_member" | "skipped" | "failed";
export type CleanPointEvent =
  | { ok: true; key: string; sub: string; type: string; source: string; void: false }
  | { ok: true; key: string; sub: string; type: null; source: null; void: true }
  | { ok: false; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^[A-Za-z0-9:_-]{8,100}$/;
const SOURCE = /^[A-Za-z0-9:_-]{1,100}$/;

/** One event from a site: { key, sub, type, source } to earn, or { key, sub, void: true } to take it back. */
export function cleanPointEvent(raw: unknown): CleanPointEvent {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "shape" };
  const e = raw as Record<string, unknown>;
  const key = typeof e.key === "string" ? e.key : "";
  // "invite:" keys belong to FLAME PH's own invite bonus.
  if (!KEY.test(key) || key.startsWith("invite:")) return { ok: false, reason: "key" };
  const sub = typeof e.sub === "string" ? e.sub : "";
  if (!UUID.test(sub)) return { ok: false, reason: "sub" };
  if (e.void === true) return { ok: true, key, sub, type: null, source: null, void: true };
  const type = typeof e.type === "string" ? e.type : "";
  if (!SITE_POINTS[type]?.sendable) return { ok: false, reason: "type" };
  const source = typeof e.source === "string" ? e.source : "";
  if (!SOURCE.test(source)) return { ok: false, reason: "source" };
  return { ok: true, key, sub, type, source, void: false };
}
