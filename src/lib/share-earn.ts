// Share and earn (database update 0063, FLAME Earn plan v3.0, owner approved 22 Dec 2026). Pure functions and words, no
// imports, so tests can run them directly. The numbers must match share_* in 0063.
//
// Rules members see before they share:
//   * one points balance: rewards go to the same FLAME PH points, they start "reserved" and are not usable until approved;
//   * a visit counts once per person per campaign per week, only when the person is signed in to FLAME PH;
//   * no points for your own business, yourself, or the same phone or computer as the sharer or sponsor;
//   * sale points (MarketplacePH only) wait until the order is completed and 14 days pass with no dispute or refund
//     (MarketplacePH lets a buyer open a dispute up to 14 days after confirming receipt);
//   * up to 5 different campaigns a day across all four websites (same link again doesn't count twice).
// Points only: no peso values anywhere until the owner approves a redemption basis (owner, 22 Dec 2026).

export const SHARE_SITES = ["flameph", "marketplaceph", "negosyodepot", "managerspizza"] as const;
export type ShareSite = (typeof SHARE_SITES)[number];
export const SITE_NAMES: Record<ShareSite, string> = {
  flameph: "FLAME PH", marketplaceph: "MarketplacePH", negosyodepot: "NegosyoDepot", managerspizza: "Manager's Pizza",
};
const SITE_HOSTS: Record<ShareSite, RegExp> = {
  flameph: /^https:\/\/(www\.)?flameph\.org\//,
  marketplaceph: /^https:\/\/(www\.)?marketplaceph\.com\//,
  negosyodepot: /^https:\/\/(www\.)?negosyodepot\.com\//,
  managerspizza: /^https:\/\/(www\.)?managerspizza\.com\//,
};
export const isShareSite = (v: unknown): v is ShareSite => typeof v === "string" && (SHARE_SITES as readonly string[]).includes(v);

/** Same defaults as the settings row in 0063. An admin changes them in Admin > Share and earn. */
export const SHARE_DEFAULTS = {
  on: false,
  allowance: { starter: 1000, micro: 2500, neo: 5000, pro: 15000, champion: 30000 } as Record<string, number>,
  daily_campaigns: 5, visit_hold_days: 2, sale_hold_days: 14,
};
export const PAYING_TIERS = ["starter", "micro", "neo", "pro", "champion"] as const;
export const VISIT_POINTS_MAX = 5;
export const SALE_POINTS_MAX = 100;
export const ALLOCATION_MIN = 10;

export type ShareConf = typeof SHARE_DEFAULTS;
export function shareConf(raw: unknown): ShareConf {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const int = (v: unknown, d: number, lo: number, hi: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : d);
  const al = (r.allowance && typeof r.allowance === "object" ? r.allowance : {}) as Record<string, unknown>;
  return {
    on: r.on === true,
    allowance: Object.fromEntries(PAYING_TIERS.map((t) => [t, int(al[t], SHARE_DEFAULTS.allowance[t], 0, 1_000_000)])),
    daily_campaigns: int(r.daily_campaigns, 5, 1, 50),
    visit_hold_days: int(r.visit_hold_days, 2, 0, 30),
    sale_hold_days: int(r.sale_hold_days, 14, 0, 60),
  };
}

/** Thousands separators, and never a broken card: 1,234,567 stays one line (tabular numbers in the UI). */
export const pts = (n: number) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-PH");

/** "29 Dec" in Philippine time (built by hand, so every phone and server shows the same thing). */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortDate = (iso: string | null | undefined) => {
  const t = Date.parse(String(iso ?? ""));
  if (!Number.isFinite(t)) return "";
  const ph = new Date(t + 8 * 3600_000);
  return `${ph.getUTCDate()} ${MONTHS[ph.getUTCMonth()]}`;
};

export type CampaignInput = { business_id: string; site: ShareSite; title: string; blurb: string; dest_url: string; visit_points: number; sale_points: number; allocation: number };
export type CampaignProblem = "business" | "site" | "title" | "blurb" | "url" | "visit" | "sale" | "reward" | "allocation";

/** Checks a sponsor's campaign form. The database checks it again (0063); this gives the member a clear message first. */
export function cleanCampaign(raw: Record<string, unknown>, left: number): { ok: true; value: CampaignInput } | { ok: false; problem: CampaignProblem } {
  const s = (k: string, max: number) => (typeof raw[k] === "string" ? (raw[k] as string).replace(/\s+/g, " ").trim().slice(0, max + 1) : "");
  const n = (k: string) => { const v = Number(raw[k]); return Number.isFinite(v) ? Math.round(v) : NaN; };
  const business_id = s("business_id", 36);
  if (!/^[0-9a-f-]{36}$/i.test(business_id)) return { ok: false, problem: "business" };
  const site = s("site", 20);
  if (!isShareSite(site)) return { ok: false, problem: "site" };
  const title = s("title", 80);
  if (title.length < 4 || title.length > 80) return { ok: false, problem: "title" };
  const blurb = s("blurb", 200);
  if (blurb.length < 10 || blurb.length > 200) return { ok: false, problem: "blurb" };
  const dest_url = s("dest_url", 500);
  if (dest_url.length > 500 || /[\s"'<>]/.test(dest_url) || !SITE_HOSTS[site].test(dest_url)) return { ok: false, problem: "url" };
  const visit_points = n("visit_points") || 0;
  if (visit_points < 0 || visit_points > VISIT_POINTS_MAX) return { ok: false, problem: "visit" };
  const sale_points = site === "marketplaceph" ? n("sale_points") || 0 : 0;
  if (sale_points < 0 || sale_points > SALE_POINTS_MAX || (sale_points > 0 && sale_points <= visit_points)) return { ok: false, problem: "sale" };
  if (visit_points === 0 && sale_points === 0) return { ok: false, problem: "reward" };
  const allocation = n("allocation");
  if (!Number.isInteger(allocation) || allocation < ALLOCATION_MIN || allocation > left) return { ok: false, problem: "allocation" };
  return { ok: true, value: { business_id, site, title, blurb, dest_url, visit_points, sale_points, allocation } };
}

export const CAMPAIGN_PROBLEMS: Record<CampaignProblem | "off" | "unverified" | "not_your_business" | "no_allowance" | "over_allowance" | "invalid" | "failed", string> = {
  business: "Choose one of your published businesses.",
  site: "Choose the website where the offer is.",
  title: "Give the offer a short name (4 to 80 letters).",
  blurb: "Describe the offer in one or two honest sentences (10 to 200 letters).",
  url: "Paste the offer's link. It must start with https:// and be on the website you chose.",
  visit: `Points per verified visit: 0 to ${VISIT_POINTS_MAX}.`,
  sale: `Points per completed sale: up to ${SALE_POINTS_MAX}, and more than the visit points. Sales count on MarketplacePH only.`,
  reward: "Give points for a verified visit, a completed sale, or both.",
  allocation: `Set aside at least ${ALLOCATION_MIN} points, and no more than you have left this month.`,
  off: "Share and earn is not open yet.",
  unverified: "Please confirm your email first.",
  not_your_business: "That business isn't yours or isn't published in the directory yet.",
  no_allowance: "Share and earn campaigns come with paid memberships (Starter and up).",
  over_allowance: "That's more than you have left this month.",
  invalid: "Please check the form. Something isn't allowed.",
  failed: "That didn't go through. Please try again.",
};

/** Plain words for why a link can't be made, in Taglish for members. */
export const LINK_PROBLEMS: Record<string, string> = {
  off: "Hindi pa bukas ang Ibahagi at kumita.",
  inactive: "Tapos na o naka-pause ang alok na ito.",
  unverified: "I-confirm muna ang email mo para makapag-share at kumita.",
  own: "Sa iyo ang negosyong ito, kaya walang points dito. Puwede mo pa rin itong i-share.",
  pool_empty: "Ubos na ang points ng alok na ito ngayong buwan.",
  daily_limit: "Naabot mo na ang limit ng alok na puwedeng i-share ngayong araw. Bukas ulit!",
  failed: "Hindi natuloy. Subukan ulit.",
};

/** The honest share text: what it is, where, and that the sharer may earn points. Never an income claim.
 *  Without `link` the text has no link: the phone's share menu gets the link on its own, so it isn't sent twice. */
export function shareMessage(o: { title: string; business: string; blurb: string; site: ShareSite }, link?: string) {
  return `${o.title} ng ${o.business} sa ${SITE_NAMES[o.site]}. ${o.blurb}\n\nPaalala: Maaari akong makakuha ng FLAME PH points kapag binisita mo ito. Hindi ito pera.${link ? `\n${link}` : ""}`;
}

/** The same honest caption in Taglish and in English, for the share sheet (which adds the link itself). */
export function shareCaptions(o: { title: string; business: string; blurb: string; site: ShareSite }): { lang: "tl" | "en"; text: string }[] {
  return [
    { lang: "tl", text: shareMessage(o) },
    { lang: "en", text: `${o.title} by ${o.business} on ${SITE_NAMES[o.site]}. ${o.blurb}\n\nNote: I may earn FLAME PH points when you visit. Points are not money.` },
  ];
}

/** "Reserved" wording for a pending reward (coordinator UX, owner approved). */
export function pendingLine(e: { event_type: string; ready_at: string | null }) {
  const day = shortDate(e.ready_at);
  return e.event_type === "share_sale"
    ? `Nakareserba para sa iyo. Magagamit sa ${day} kung hindi ibinalik ang order.`
    : `Nakareserba para sa iyo. Magagamit sa ${day}.`;
}

export const EVENT_LABEL: Record<string, string> = { share_visit: "Verified na bisita", share_sale: "Nabili (completed order)" };
export const STATUS_LABEL: Record<string, string> = { pending: "Nakareserba", counted: "Bayad na, kumpirmado", voided: "Hindi natuloy" };

/** This calendar month in the Philippines, "2026-12": the same as share_period() in 0063. */
export const manilaMonth = (now = new Date()) => new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 7);

/** A link whose offer is over: ended or paused by the sponsor, or from an earlier month (campaigns run one month). */
export const offerEnded = (c: { status: string; period: string }, now = new Date()) => c.status !== "active" || c.period !== manilaMonth(now);

/** Week starts Monday, Philippine time (the "once per person per week" rule). */
export function manilaWeek(now = new Date()) {
  const ph = new Date(now.getTime() + 8 * 3600_000);
  const dow = (ph.getUTCDay() + 6) % 7;
  ph.setUTCDate(ph.getUTCDate() - dow);
  return ph.toISOString().slice(0, 10);
}

/** Where a share link sends a visitor. MarketplacePH gets the link code so a later completed order can be credited. */
export function destinationFor(dest: string, site: string, token: string) {
  if (site !== "marketplaceph") return dest;
  try {
    const u = new URL(dest);
    u.searchParams.set("fse", token);
    return u.toString();
  } catch {
    return dest;
  }
}

export const isToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9]{10}$/.test(v);
