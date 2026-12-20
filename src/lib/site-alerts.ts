// Rules for alerts another FLAME PH site adds to a member's Inbox (/api/ecosystem/site-alerts, database update 0058).
// Pure functions, no imports, so tests can run them directly.

/** Sites allowed to send alerts. Must match member_notifications_source_check in 0058. */
export const SITE_ALERT_SOURCES = ["negosyodepot"];

export type AlertResult = "added" | "duplicate" | "invalid" | "off" | "unknown_member" | "skipped" | "limited" | "failed";
export type CleanAlert =
  | { ok: true; sub: string; from: string | null; ref: string; title: string; text: string | null; path: string }
  | { ok: false; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[A-Za-z0-9:_-]{8,100}$/;
// Plain words only: no web addresses, no e-mail addresses, no markup. Alerts say what happened, never the message.
const LINKY = /(https?:|www\.|\.(com|org|net|ph|io|co)\b|@|<|>)/i;

/** One line of plain text: control characters removed, spaces squeezed, cut to `max`. */
export function plain(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

export function cleanAlert(raw: unknown): CleanAlert {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "shape" };
  const a = raw as Record<string, unknown>;
  const sub = typeof a.sub === "string" ? a.sub : "";
  if (!UUID.test(sub)) return { ok: false, reason: "sub" };
  const from = typeof a.from === "string" && UUID.test(a.from) ? a.from : null;
  const ref = typeof a.ref === "string" ? a.ref : "";
  if (!REF.test(ref)) return { ok: false, reason: "ref" };
  const title = plain(a.title, 100);
  if (!title || title.length < 3) return { ok: false, reason: "title" };
  const text = plain(a.text, 160);
  if (LINKY.test(title) || (text && LINKY.test(text))) return { ok: false, reason: "link_in_text" };
  const path = typeof a.path === "string" ? a.path : "";
  if (!path || path.length > 80) return { ok: false, reason: "path" };
  return { ok: true, sub, from, ref, title, text, path };
}
