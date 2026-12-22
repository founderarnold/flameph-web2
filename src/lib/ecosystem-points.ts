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

/**
 * Points for everyday FLAME PH activity (database update 0061, owner-approved amounts, 21 Dec 2026). Triggers in the
 * database add them when the member acts; undoing the action takes them back. The numbers must match
 * ecosystem_point_award() in 0061. "total" says what the member gets in all where an existing 15-point milestone already
 * gives part of it (first business in the directory, MarketplacePH store, first MarketplacePH product).
 */
export const FLAME_POINTS: Record<string, { points: number; total?: number; label: string; rule: string }> = {
  member_profile_complete: { points: 20, label: "Profile complete: name, mobile, city, business stage and photo", rule: "Once" },
  business_listed: { points: 30, label: "Business listed in the FLAME PH directory", rule: "Up to 3 businesses" },
  mph_store_opened: { points: 35, total: 50, label: "Storefront opened on MarketplacePH", rule: "Once" },
  mph_first_product: { points: 5, total: 20, label: "First product listed on MarketplacePH", rule: "Once" },
  friend_added: { points: 2, label: "New FLAME PH friend", rule: "Up to 5 a day" },
  follower_gained: { points: 1, label: "New follower", rule: "Up to 10 a day" },
  following: { points: 1, label: "Following someone", rule: "Up to 5 a day" },
  post_created: { points: 3, label: "Post", rule: "Up to 3 a day" },
  post_media: { points: 2, label: "Photo or video in your post (extra)", rule: "Up to 3 a day" },
  story_shared: { points: 2, label: "Post shown as a story on the other FLAME PH sites", rule: "Up to 3 a day" },
  group_buy_posted: { points: 10, label: "Group buy started", rule: "Up to 2 a week" },
  reaction_given: { points: 1, label: "Like or love on someone's post", rule: "Up to 5 a day" },
  comment_given: { points: 1, label: "Comment on someone's post", rule: "Up to 5 a day" },
  post_shared: { points: 2, label: "Sharing a post", rule: "Up to 5 a day" },
  reaction_received: { points: 1, label: "Likes, loves and shares your posts get", rule: "Up to 10 a day" },
};
/** Social activity stops at this many points a day; all FLAME PH activity at SITE_POINT_CAPS. */
export const SOCIAL_POINTS_DAY = 60;

/**
 * Plus extras unlocked by points earned in total (owner decision, 21 Dec 2026: the basic tools stay free for everyone;
 * points unlock extras on top). Spending points never locks an extra again. live: false until the tool itself offers the
 * extras (each tool reads the unlock from FLAME PH); members see "opens soon" until then, and keep the unlock.
 */
export const POINT_UNLOCKS = [
  { key: "calculators_plus", min: 100, name: "Calculators Plus", tool: "Business calculators", extras: "Save your results to your account, compare 3 side by side and share one", live: true },
  { key: "minisite_plus", min: 300, name: "Mini website Plus", tool: "Mini website", extras: "The Basic plan free for 30 days at a time: no FLAME PH badge, a sales funnel section, more benefits and FAQs, more AI rewrites and a premium address. It renews while you earn 50 points a month", live: true },
  { key: "pos_plus", min: 750, name: "POS Plus", tool: "FLAME POS", extras: "Branch comparison, best and slow sellers, a month of sales as a spreadsheet, daily sales summary and your logo on receipts", live: true },
] as const;
export type UnlockKey = (typeof POINT_UNLOCKS)[number]["key"];

/** Which Plus extras a member has, by points earned in total, and how far each locked one is. */
export function pointUnlocks(earned: number) {
  const e = Math.max(0, Math.floor(Number(earned) || 0));
  return POINT_UNLOCKS.map((u) => ({ key: u.key, name: u.name, min: u.min, unlocked: e >= u.min, toGo: Math.max(0, u.min - e), live: u.live as boolean }));
}

/**
 * Mini website Plus is a 30-day pass (owner, 21 Dec 2026): the Basic plan of the mini website builder, free, for members
 * with 300 points earned in total. Each pass lasts 30 days and renews while the member stays active: at least 50 points
 * earned in the last 30 days. A member who stops earning keeps the pass until it ends, and can always pay for Basic.
 */
export const MINISITE_PASS = { min: 300, days: 30, activeMin: 50 };

/** Whether a member qualifies for a new or renewed 30-day pass now. */
export function minisitePass(earned: number, last30: number) {
  const e = Math.max(0, Math.floor(Number(earned) || 0)), r = Math.max(0, Math.floor(Number(last30) || 0));
  const unlocked = e >= MINISITE_PASS.min;
  return { unlocked, active: unlocked && r >= MINISITE_PASS.activeMin, last30: r, toUnlock: Math.max(0, MINISITE_PASS.min - e), toRenew: Math.max(0, MINISITE_PASS.activeMin - r) };
}

/** Levels go by points earned in total (spending points never lowers a level). Precious metal and gem names (owner,
 *  21 Dec 2026), so members see at a glance how valuable their level is. Bronze added as the first of six levels (owner,
 *  22 Dec 2026): every new member, and every member with no points yet, starts at Bronze. Silver now starts at 50 so the
 *  first few actions move a member up; Gold and above keep their numbers, so no member moves down. Kept apart from paid
 *  membership tiers (Apprentice to Champion); trust badges are named by deals (records.ts), not by metals. */
export const POINT_LEVELS = [
  { name: "Bronze", min: 0 },
  { name: "Silver", min: 50 },
  { name: "Gold", min: 100 },
  { name: "Platinum", min: 300 },
  { name: "Diamond", min: 750 },
  { name: "Black Diamond", min: 1500 },
];

/** Colours of each level's gem (the icon on Rewards, the business card and the digital ID). */
export const LEVEL_GEMS: Record<string, { light: string; mid: string; dark: string }> = {
  Bronze: { light: "#f3c29a", mid: "#c77b3f", dark: "#7a431b" },
  Silver: { light: "#f4f6f9", mid: "#b9c0cb", dark: "#6b7381" },
  Gold: { light: "#fff1a8", mid: "#f2c230", dark: "#a8740a" },
  Platinum: { light: "#f1fbff", mid: "#b8dbe6", dark: "#5f8a99" },
  Diamond: { light: "#e6f6ff", mid: "#5ab8f0", dark: "#1d5fa8" },
  "Black Diamond": { light: "#9aa3b5", mid: "#2b3140", dark: "#07090e" },
};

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

/** How far a member is through their current level, 0-100 (100 at the top level). For the Home progress bar. */
export function levelPercent(earned: number) {
  const l = pointLevel(earned);
  if (l.nextMin == null) return 100;
  const e = Math.max(0, Math.floor(Number(earned) || 0));
  return Math.max(0, Math.min(100, Math.round(((e - l.min) / (l.nextMin - l.min)) * 100)));
}
