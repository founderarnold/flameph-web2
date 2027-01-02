// Rules for chats on the other FLAME PH sites shown in flameph.org/messages (/api/ecosystem/chat-threads, database
// update 0067). Pure functions, no imports, so tests can run them directly.

export const CHAT_SOURCES = ["marketplaceph", "managerspizza", "negosyodepot", "wecare"] as const;
export type ChatSource = (typeof CHAT_SOURCES)[number];

export const SOURCE_NAMES: Record<ChatSource, string> = {
  marketplaceph: "MarketplacePH",
  managerspizza: "Manager's Pizza",
  negosyodepot: "NegosyoDepot",
  wecare: "FLAME PH WeCare",
};

export const SOURCE_URLS: Record<ChatSource, string> = {
  marketplaceph: "https://www.marketplaceph.com",
  managerspizza: "https://www.managerspizza.com",
  negosyodepot: "https://www.negosyodepot.com",
  wecare: "https://wecare.flameph.org",
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/**
 * The only chat pages each site may link to, and the chat kinds it may send. A row can never point anywhere else, so a
 * site (or anyone who got hold of its key) can't use the inbox to send members to a look-alike page.
 */
export const CHAT_PATHS: Record<ChatSource, RegExp> = {
  marketplaceph: new RegExp(`^/(messages|jobs/messages)/${UUID}$`),
  managerspizza: new RegExp(`^/messages/${UUID}$`),
  negosyodepot: new RegExp(`^/#/inbox/(franchise_lead|deal_room|supplier_request|requirement_quote|service_consult)/${UUID}$`),
  wecare: /^\/$/, // only its home page: an address here must never say anything about a person's care
};
export const CHAT_KINDS: Record<ChatSource, string[]> = {
  marketplaceph: ["shop", "job"],
  managerspizza: ["order", "branch"],
  negosyodepot: ["franchise_lead", "deal_room", "supplier_request", "requirement_quote", "service_consult"],
  wecare: ["care"],
};

export const KIND_LABELS: Record<string, string> = {
  shop: "Shop chat", job: "Job chat", order: "Order chat", branch: "Branch chat", franchise_lead: "Franchise inquiry", deal_room: "Deal room",
  supplier_request: "Supplier request", requirement_quote: "Quote", service_consult: "Consult", care: "Care chat",
};

export const isChatSource = (v: unknown): v is ChatSource => typeof v === "string" && (CHAT_SOURCES as readonly string[]).includes(v);

export type ThreadResult = "saved" | "unchanged" | "invalid" | "off" | "unknown_member" | "skipped" | "failed";
export type CleanThread =
  | { ok: true; sub: string; ref: string; kind: string; title: string; other: string | null; path: string; business: boolean; unread: number; add: boolean; last_at: string }
  | { ok: false; reason: string };

const SUB = new RegExp(`^${UUID}$`, "i");
const REF = /^[A-Za-z0-9:_-]{8,100}$/;
// Titles and names are plain words: no web addresses, no e-mail addresses, no markup. Never message text.
const LINKY = /(https?:|www\.|\.(com|org|net|ph|io|co)\b|@|<|>)/i;

/** One line of plain text: control characters removed, spaces squeezed, cut to `max`. */
export function plain(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/**
 * Checks one chat update from a site. `now` is the time on FLAME PH: a change dated more than 5 minutes ahead is refused
 * (a wrong clock would keep a chat at the top of the list for ever).
 */
export function cleanThread(source: ChatSource, raw: unknown, now = Date.now()): CleanThread {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "shape" };
  const t = raw as Record<string, unknown>;
  const sub = typeof t.sub === "string" ? t.sub : "";
  if (!SUB.test(sub)) return { ok: false, reason: "sub" };
  const ref = typeof t.ref === "string" ? t.ref : "";
  if (!REF.test(ref)) return { ok: false, reason: "ref" };
  const kind = typeof t.kind === "string" ? t.kind : "";
  if (!CHAT_KINDS[source].includes(kind)) return { ok: false, reason: "kind" };
  const title = plain(t.title, 100);
  if (!title) return { ok: false, reason: "title" };
  const other = plain(t.other, 80);
  if (LINKY.test(title) || (other && LINKY.test(other))) return { ok: false, reason: "link_in_text" };
  const path = typeof t.path === "string" ? t.path : "";
  if (path.length > 120 || !CHAT_PATHS[source].test(path)) return { ok: false, reason: "path" };
  const unread = typeof t.unread === "number" && Number.isInteger(t.unread) && t.unread >= 0 ? Math.min(t.unread, 999) : -1;
  if (unread < 0) return { ok: false, reason: "unread" };
  const when = typeof t.last_at === "string" ? Date.parse(t.last_at) : NaN;
  if (!Number.isFinite(when) || when > now + 5 * 60_000 || when < Date.UTC(2024, 0, 1)) return { ok: false, reason: "last_at" };
  // `add`: "this many more" instead of "this many in all", for a site that tells FLAME PH about each new message as it
  // happens but can't count the other member's unread messages itself (NegosyoDepot). At most 20 at a time.
  const add = t.add === true;
  if (add && (unread < 1 || unread > 20)) return { ok: false, reason: "unread" };
  return { ok: true, sub, ref, kind, title, other, path, business: t.business === true, unread, add, last_at: new Date(when).toISOString() };
}

/**
 * Where tapping a chat goes: the site's own "sign in with FLAME PH" start page, which comes back to the chat signed in.
 * Only listed sites and listed chat pages; anything else answers null (the row is not shown as a link).
 */
export function openHref(source: string, path: string): string | null {
  if (!isChatSource(source) || !CHAT_PATHS[source].test(path)) return null;
  const mode = source === "negosyodepot" ? "mode=login&" : "";
  return `${SOURCE_URLS[source]}/auth/flame/start?${mode}next=${encodeURIComponent(path)}`;
}

/** List filters at the top of /messages (?f=). */
export const FILTERS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "business", label: "Business" },
  { key: "flameph", label: "FLAME PH" },
  { key: "marketplaceph", label: "MarketplacePH" },
  { key: "negosyodepot", label: "NegosyoDepot" },
  { key: "managerspizza", label: "Manager's Pizza" },
] as const;
export type FilterKey = (typeof FILTERS)[number]["key"];
export const cleanFilter = (v: string | undefined | null): FilterKey => (FILTERS.some((f) => f.key === v) ? (v as FilterKey) : "all");

/** How much older a site's exact count may be than the saved time and still lower the unread number (see lowersUnread). */
export const LATE_READ_MS = 15 * 60 * 1000;

/**
 * An exact count from a site (not an "add") that is older than the saved time: take it only when it lowers the unread
 * number and is at most 15 minutes older. A read can never raise the number this way, and an old count from long
 * before the newest message can't clear it.
 */
export function lowersUnread(savedUnread: number, incomingUnread: number, savedAt: number, incomingAt: number): boolean {
  return incomingUnread < (Number(savedUnread) || 0) && savedAt - incomingAt <= LATE_READ_MS && savedAt >= incomingAt;
}
