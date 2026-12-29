// Real estate referral tracking (0084): the partner's link, the counting rule and the words for each result.
// Plain rules only, so the browser, the server and the tests share them. No pay or commission is recorded.

// Two kinds of links (owner, 29 Dec 2026):
//   ?ref=12345678        accredited with Mapiles Realty: the same agent code as in their mapiles.ai link
//   ?by=FP-10023-5678    FLAME PH affiliate marketer: their member code, then the last 4 digits of the Mapiles agent the
//                        property (or, on other pages, the invitation) comes from. The whole code stays in our records.
//   ?by=FP-10023         a partner whose Mapiles code is not recorded yet (also the links shared before 29 Dec 2026)

/** The partner's part of a link, cleaned. Apps sometimes add a dot, a bracket or a space after a link; those are dropped. */
export function referrerCode(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s.match(/^FP-\d{1,10}(?:-\d{4})?(?![\w-])/i)?.[0].toUpperCase() ?? s.match(/^\d{6,12}(?!\w)/)?.[0] ?? null;
}
/** Reads it from an address or a page's search values: `ref` first, then `by`. */
export const referrerIn = (q: { ref?: unknown; by?: unknown }): string | null => referrerCode(q.ref) ?? referrerCode(q.by);
/** "FP-10023-5678" to its parts. A Mapiles code has only `agent`. */
export function readTag(tag: string): { member: string | null; agent: string | null; digits: string | null } {
  const m = tag.match(/^(FP-\d+)(?:-(\d{4}))?$/);
  return m ? { member: m[1], agent: null, digits: m[2] ?? null } : { member: null, agent: tag, digits: null };
}

/**
 * What goes in a partner's own links. `source` is the Mapiles agent of the property being shared, when it is known.
 * An affiliate marketer without any Mapiles agent recorded has no link yet: the origin must always be in it.
 */
export function partnerTag(role: { kind: "accredited" | "affiliate"; code: string | null } | null, member?: string | null, source?: string | null): string | null {
  const m = typeof member === "string" && /^FP-\d{1,10}$/i.test(member) ? member.toUpperCase() : null;
  if (role?.kind === "accredited" && role.code) return role.code;
  if (role?.kind !== "affiliate") return m;
  const from = source ?? role.code;
  return m && from ? `${m}-${from.slice(-4)}` : null;
}

/** Adds the partner's part to a real estate address, before any #part. Other pages are left alone. */
export function withReferrer(path: string, code?: string | null): string {
  const tag = referrerCode(code);
  if (!tag || !/^\/real-estate-for-msmes([/?#]|$)/.test(path)) return path;
  const [front, hash] = path.split("#");
  return `${front}${front.includes("?") ? "&" : "?"}${readTag(tag).agent ? "ref" : "by"}=${tag}${hash ? `#${hash}` : ""}`;
}

/** How long a phone remembers whose link was opened, and how long a first introduction counts (the same as in 0084). */
export const LINK_DAYS = 30;
export const COUNT_DAYS = 180;

/** "Ana R." from a full name. */
export function shortName(full?: string | null): string {
  const w = (full ?? "").trim().split(/\s+/).filter(Boolean);
  return w.length === 0 ? "A partner" : w.length === 1 ? w[0].slice(0, 30) : `${w[0].slice(0, 30)} ${[...w[w.length - 1]][0].toUpperCase()}.`;
}
export const firstName = (full?: string | null) => (full ?? "").trim().split(/\s+/)[0]?.slice(0, 30) || "Someone";

export type Referrer = { code: string; name: string; title: string };
export type SavedReferrer = Referrer & { at: number };
/** What the phone saved, when it is whole and not older than 30 days. */
export function readSaved(raw: string | null, now = Date.now()): SavedReferrer | null {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<SavedReferrer> | null;
    if (!v || !referrerCode(v.code) || typeof v.name !== "string" || !v.name || typeof v.at !== "number" || now - v.at > LINK_DAYS * 864e5) return null;
    return { code: referrerCode(v.code)!, name: v.name, title: typeof v.title === "string" ? v.title : "", at: v.at };
  } catch { return null; }
}

export type ReferralResult = "counted" | "earlier" | "removed";
export type ReferralSource = "link" | "form" | "chat";
export const SOURCE_TEXT: Record<ReferralSource, string> = { link: "Used your link", form: "You sent the form", chat: "Asked in chat from your link" };
export const RESULT_TEXT: Record<ReferralResult, { text: string; why: string }> = {
  counted: { text: "Recorded to you", why: "" },
  earlier: { text: "Introduced earlier", why: `This person already asked us, or came through someone else, in the ${COUNT_DAYS} days before. The first introduction counts.` },
  removed: { text: "Not recorded to you", why: "Our team checked this one." },
};

/** Progress for the partner: status words only. Never the person's number, budget or messages. */
export const PROGRESS: Record<string, string> = {
  new: "Received", reviewing: "With a specialist", contacted: "A specialist has reached out", matching: "In progress", site_visit: "In progress", closed: "Closed",
};
export const ASK_MAX = 500;
