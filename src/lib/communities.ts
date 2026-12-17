// FLAME PH Community Reach (0054): official groups, pages, channels and accounts on social media, and the one total.
// Shared by the admin pages (Phase 1) and, in Phase 2, the homepage, /impact and member Home. The database checks
// every rule again (supabase/migrations/0054_social_communities.sql); the checks here give friendly messages first.

export const PLATFORMS = {
  facebook: { label: "Facebook", hosts: /^(.+\.)?(facebook\.com|fb\.com|fb\.me)$/i, kinds: ["group", "page"] },
  youtube: { label: "YouTube", hosts: /^(.+\.)?(youtube\.com|youtu\.be)$/i, kinds: ["channel"] },
  tiktok: { label: "TikTok", hosts: /^(.+\.)?tiktok\.com$/i, kinds: ["account"] },
  instagram: { label: "Instagram", hosts: /^(.+\.)?instagram\.com$/i, kinds: ["account"] },
  linkedin: { label: "LinkedIn", hosts: /^(.+\.)?linkedin\.com$/i, kinds: ["page", "group"] },
  telegram: { label: "Telegram", hosts: /^(t\.me|telegram\.me|(.+\.)?telegram\.org)$/i, kinds: ["group", "channel"] },
  viber: { label: "Viber", hosts: /^(.+\.)?viber\.com$/i, kinds: ["community", "channel"] },
  whatsapp: { label: "WhatsApp", hosts: /^(.+\.)?(whatsapp\.com|wa\.me)$/i, kinds: ["community", "group", "channel"] },
  threads: { label: "Threads", hosts: /^(.+\.)?threads\.(net|com)$/i, kinds: ["account"] },
  x: { label: "X (Twitter)", hosts: /^(.+\.)?(x\.com|twitter\.com)$/i, kinds: ["account"] },
  discord: { label: "Discord", hosts: /^(.+\.)?(discord\.gg|discord\.com)$/i, kinds: ["server"] },
  other: { label: "Other platform", hosts: /.*/, kinds: ["group", "page", "channel", "account", "community", "server"] },
} as const;
export type Platform = keyof typeof PLATFORMS;
export const PLATFORM_KEYS = Object.keys(PLATFORMS) as Platform[];

export const KINDS = { group: "Group", page: "Page", channel: "Channel", account: "Account", community: "Community", server: "Server" } as const;
export type Kind = keyof typeof KINDS;

export const METRICS = { members: "members", followers: "followers", subscribers: "subscribers" } as const;
export type Metric = keyof typeof METRICS;

export const BRANDS = {
  flameph: "FLAMEPH.org", marketplaceph: "MarketplacePH.com", negosyodepot: "NegosyoDepot.com", managerspizza: "ManagersPizza.com",
  academy: "FLAME Academy", signature: "FLAME Signature Brands", fulfillment: "FLAME Micro-Fulfillment Network", chapters: "FLAME PH Chapter Network",
  other: "Other FLAME PH program",
} as const;
export type Brand = keyof typeof BRANDS;

export const SCOPES = { national: "Nationwide", regional: "Region", provincial: "Province", city: "City or municipality", overseas: "Overseas Filipinos" } as const;
export type Scope = keyof typeof SCOPES;

export const STATUSES = { draft: "Draft (hidden)", active: "Active", archived: "Archived" } as const;
export type CommunityStatus = keyof typeof STATUSES;

/** The metric that fits a platform and kind: Facebook groups have members, YouTube has subscribers, the rest followers. */
export function defaultMetric(platform: string, kind: string): Metric {
  if (platform === "youtube") return "subscribers";
  if (kind === "group" || kind === "community" || kind === "server") return "members";
  if (platform === "telegram" && kind === "channel") return "subscribers";
  return "followers";
}

/** The main button: Join for groups and communities, Subscribe for YouTube, Follow for the rest. An admin may override. */
export function defaultCta(platform: string, kind: string): string {
  if (platform === "youtube") return "Subscribe";
  if (kind === "group" || kind === "community" || kind === "server") return "Join";
  if (platform === "telegram" && kind === "channel") return "Join";
  return "Follow";
}

export const ctaOf = (c: { platform: string; kind: string; cta_label?: string | null }) => c.cta_label?.trim() || defaultCta(c.platform, c.kind);
export const platformLabel = (c: { platform: string; platform_name?: string | null }) =>
  c.platform === "other" ? (c.platform_name?.trim() || "Other") : (PLATFORMS[c.platform as Platform]?.label ?? c.platform);
export const kindLabel = (c: { platform: string; platform_name?: string | null; kind: string }) =>
  `${platformLabel(c)} ${(KINDS[c.kind as Kind] ?? c.kind).toLowerCase()}`;

/** A safe https address for this platform, or an error message. Same rule as public.social_url_ok in the database. */
export function checkUrl(platform: string, raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const url = raw.trim();
  if (!url) return { ok: false, error: "Please paste the community's web address." };
  if (url.length > 500 || /[\s<>"']/.test(url)) return { ok: false, error: "That web address has spaces or odd characters. Copy it again from the browser bar." };
  let u: URL;
  try { u = new URL(url); } catch { return { ok: false, error: "That doesn't look like a web address. It should start with https://" }; }
  if (u.protocol !== "https:") return { ok: false, error: "The address must start with https:// (a secure link)." };
  if (u.username || u.password || u.port) return { ok: false, error: "That web address isn't allowed. Copy it again from the browser bar." };
  const p = PLATFORMS[platform as Platform];
  if (!p) return { ok: false, error: "Please choose the platform." };
  if (!p.hosts.test(u.hostname)) return { ok: false, error: `That isn't a ${p.label} address. Check the platform or the link.` };
  return { ok: true, url };
}

/** Same as public.social_url_key: what makes two addresses "the same community". */
export const urlKey = (url: string) =>
  url.replace(/^https?:\/\/(www\.|m\.|web\.|mobile\.)?/i, "").replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();

/** Counts typed like "12,345" or "12 345". Rounded figures ("12K") must be typed as numbers and ticked "approximate". */
export function parseCount(raw: string): number | null {
  const t = raw.replace(/[,\s]/g, "");
  if (!/^\d{1,9}$/.test(t)) return null;
  return Number(t);
}

export const fmtCount = (n: number | null | undefined) => (n == null ? "—" : new Intl.NumberFormat("en-PH").format(n));

export type Freshness = "current" | "update_recommended" | "stale" | "awaiting";
export const FRESHNESS: Record<Freshness, { label: string; tone: string }> = {
  current: { label: "Current", tone: "bg-ok-soft text-ok" },
  update_recommended: { label: "Update recommended", tone: "bg-warn-soft text-warn" },
  stale: { label: "Stale: please re-check", tone: "bg-danger-soft text-danger" },
  awaiting: { label: "Awaiting first count", tone: "bg-bg-soft text-muted" },
};

export function freshnessOf(verifiedAt: string | null | undefined, freshDays = 14, staleDays = 45, now = Date.now()): Freshness {
  if (!verifiedAt) return "awaiting";
  const days = (now - new Date(verifiedAt).getTime()) / 86_400_000;
  if (days <= freshDays) return "current";
  if (days <= staleDays) return "update_recommended";
  return "stale";
}

export const manila = (iso: string | null | undefined, withTime = true) =>
  iso ? new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", ...(withTime ? { timeStyle: "short" } : {}) }) : "—";

/** One community as the admin list returns it (community_admin_list). */
export type AdminCommunity = {
  id: string; name: string; platform: Platform; platform_name: string | null; kind: Kind; account_id: string | null; url: string;
  description: string | null; logo_path: string | null; brand: Brand | null; category: string | null; scope: Scope;
  region: string | null; province: string | null; city: string | null; metric: Metric; cta_label: string | null;
  status: CommunityStatus; public_ok: boolean; featured: boolean; show_home: boolean; show_impact: boolean; in_total: boolean;
  sort_order: number; admin_note: string | null; created_at: string; updated_at: string; archived_at: string | null;
  count: number | null; approximate: boolean | null; observed_at: string | null; verified_at: string | null;
  previous_count: number | null; counts_saved: number;
  /** Phase 6 (0056): the chapter (area) it belongs to, its cover picture and counts waiting for an admin's approval. */
  chapter_id: string | null; chapter_name: string | null; cover_path: string | null; pending_counts: number;
};

/** The public fields of one community, as community_reach_summary() returns them. */
export type PublicCommunity = {
  id: string; name: string; platform: Platform; platform_name: string | null; kind: Kind; url: string; description: string | null;
  logo_path: string | null; cover_path?: string | null; brand: Brand | null; category: string | null; scope: Scope; region: string | null; province: string | null;
  city: string | null; metric: Metric; cta_label: string | null; featured: boolean; show_home: boolean; show_impact: boolean;
  in_total: boolean; count: number | null; approximate: boolean | null; verified_at: string | null; freshness: Freshness; created_at: string;
};

export type ReachSummary = {
  registered_members: number; communities_total: number; communities_active: number; communities_public: number;
  communities_featured: number; communities_draft: number; communities_in_total: number; awaiting_first_count: number;
  needs_update: number; stale_in_total: number; older_in_total: number; approximate: boolean; social_total: number;
  reach_total: number; oldest_verified_at: string | null; latest_verified_at: string | null;
  by_platform: { platform: Platform; kind: Kind | null; metric: Metric; communities: number; total: number }[];
  communities: PublicCommunity[]; fresh_days: number; stale_days: number; generated_at: string;
};

const ERRORS: Record<string, string> = {
  not_allowed: "You don't have access to that. Chapter leaders manage only their own chapter's communities; showing a community on the website, featuring and archiving are for admins.",
  not_draft: "This community is already Active, so only an admin can change its details. You can still enter its new count.",
  bad_chapter: "Please choose the chapter this community belongs to.",
  already_decided: "Someone already approved or rejected that count. The list below is up to date.",
  bad_url: "That web address isn't allowed for this platform. It must start with https:// and be on the platform's own website.",
  duplicate_url: "This community is already in the list (same web address).",
  duplicate_account: "Another community already uses this platform account or group ID.",
  bad_count: "Please type a whole number from 0 up (no letters, no minus sign). For a rounded figure like 12K, type 12000 and tick Approximate.",
  future_date: "The date checked can't be in the future.",
  archived: "This community is archived. Restore it first to enter a new count.",
  not_found: "That community wasn't found. It may have been removed.",
  bad_input: "Something in the form wasn't filled in correctly. Please check and try again.",
  missing_db: "This part isn't switched on yet: its database change still needs the owner's GO.",
  upload: "The picture couldn't be uploaded. Use a JPG, PNG or WEBP under 4 MB.",
  nothing_selected: "Please tick at least one count first.",
  no_counts: "Nothing was sent. Please type at least one number.",
  name: "Please type the community's name (2 to 120 letters).",
  other_name: "For “Other platform”, please type the platform's name.",
  nothing: "Nothing was changed: no new counts were typed and no “Show on website” box was changed.",
  nothing_to_show: "Every counted community is already shown on the website.",
};
export const communityError = (k?: string | null) => (k ? ERRORS[k] ?? ERRORS.bad_input : null);
export function communityErrorKey(message: string): string {
  if (/function .*community_|relation .*social_communit|does not exist/i.test(message)) return "missing_db";
  const m = Object.keys(ERRORS).find((k) => message.includes(k));
  if (m) return m;
  if (/check constraint|violates/i.test(message)) return "bad_input";
  return "bad_input";
}

// Phase 3 (0055): Join / Copy Link presses. Numbers only, counted by the website's server (see community-clicks-server).
export const CLICK_PLACES = ["home", "impact"] as const;
export type ClickPlace = (typeof CLICK_PLACES)[number];
export type ClickKind = "join" | "copy";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A press message from the page ({i: community id, p: page, k: "join" | "copy"}). Anything else is ignored. */
export function readClick(v: unknown): { id: string; place: ClickPlace; kind: ClickKind } | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.i !== "string" || !UUID_RE.test(r.i)) return null;
  if (typeof r.p !== "string" || !(CLICK_PLACES as readonly string[]).includes(r.p)) return null;
  if (r.k !== "join" && r.k !== "copy") return null;
  return { id: r.i.toLowerCase(), place: r.p as ClickPlace, kind: r.k };
}
export type ClickRow = { community_id: string; name: string; platform: Platform; kind: Kind; joins: number; copies: number; home: number | null; impact: number | null };

/** "Current" and "stale" ages for community counts (setting community_reach, created by 0054). Admin > Settings. */
export function readFreshness(fd: { get(name: string): unknown }): { fresh_days: number; stale_days: number } | null {
  const fresh = Number(String(fd.get("fresh_days") ?? "").trim());
  const stale = Number(String(fd.get("stale_days") ?? "").trim());
  if (!Number.isInteger(fresh) || !Number.isInteger(stale) || fresh < 1 || stale > 365 || fresh >= stale) return null;
  return { fresh_days: fresh, stale_days: stale };
}


// Phase 6 (0056): chapter leaders manage their own area; their counts wait for an admin's approval; cover pictures.

/** One community as "My area's communities" shows it (community_area_list). */
export type AreaCommunity = {
  id: string; name: string; platform: Platform; platform_name: string | null; kind: Kind; account_id: string | null; url: string;
  description: string | null; category: string | null; scope: Scope; region: string | null; province: string | null; city: string | null;
  metric: Metric; status: CommunityStatus; public_ok: boolean; chapter_id: string; chapter_name: string; logo_path: string | null;
  cover_path: string | null; count: number | null; approximate: boolean | null; verified_at: string | null;
  pending_count: number | null; pending_at: string | null; last_rejected_at: string | null;
};

/** One count waiting for approval (community_pending_counts, admins only). */
export type PendingCount = {
  id: number; community_id: string; community_name: string; platform: Platform; kind: Kind; url: string; metric: Metric;
  chapter_name: string | null; count: number; current_count: number | null; approximate: boolean; observed_at: string; created_at: string;
  method: string; evidence_path: string | null; note: string | null; entered_by_name: string | null;
};

export type ReviewStatus = "approved" | "pending" | "rejected";
export const REVIEW: Record<ReviewStatus, { label: string; tone: string }> = {
  approved: { label: "Approved", tone: "bg-ok-soft text-ok" },
  pending: { label: "Waiting for approval", tone: "bg-warn-soft text-warn" },
  rejected: { label: "Not approved", tone: "bg-danger-soft text-danger" },
};

/** Cover pictures: a wide 3 : 1 banner, made smaller in the phone before upload (CoverInput), kept in the media bucket. */
export const COVER = { width: 1200, height: 400, folder: "communities/covers" } as const;

/** A change between an approved count and a new one, as a signed number and a percent (null when there is no old count). */
export function countChange(next: number, current: number | null | undefined): { diff: number; pct: number | null } | null {
  if (current == null) return null;
  return { diff: next - current, pct: current > 0 ? Math.round(((next - current) / current) * 1000) / 10 : null };
}

/** A jump this big (up or down by more than half, or more than 50,000) is worth a second look before approving. */
export const bigJump = (next: number, current: number | null | undefined) =>
  current != null && (Math.abs(next - current) > 50_000 || (current > 0 && Math.abs(next - current) / current > 0.5));
