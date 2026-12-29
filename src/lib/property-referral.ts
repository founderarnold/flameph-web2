// Real estate referral tracking (0084): the partner's link, the counting rule and the words for each result.
// Plain rules only, so the browser, the server and the tests share them. No pay or commission is recorded.

/** A partner's member code in a link: ?by=FP-10023 */
export const referrerCode = (v: unknown): string | null => (typeof v === "string" && /^FP-\d{1,10}$/i.test(v.trim()) ? v.trim().toUpperCase() : null);

/** Adds the partner's code to a real estate address, before any #part. Other pages are left alone. */
export function withReferrer(path: string, code?: string | null): string {
  const by = referrerCode(code);
  if (!by || !/^\/real-estate-for-msmes([/?#]|$)/.test(path)) return path;
  const [front, hash] = path.split("#");
  return `${front}${front.includes("?") ? "&" : "?"}by=${by}${hash ? `#${hash}` : ""}`;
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
    return { code: v.code!, name: v.name, title: typeof v.title === "string" ? v.title : "", at: v.at };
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
