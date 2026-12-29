// Automatic Mapiles properties (owner, 29 Dec 2026): flameph.org follows the list on mapiles.ai every day. Plain rules,
// no imports, so the tests run them. Reading the pages and saving are in mapiles-sync-server.ts.

/** Every property address in mapiles.ai's own site map, once each. */
export function siteMapLinks(xml: string): string[] {
  const out = new Set<string>();
  for (const [, slug] of xml.matchAll(/<loc>\s*https:\/\/(?:www\.)?mapiles\.ai\/properties\/([a-z0-9][a-z0-9-]{1,200})\/?\s*<\/loc>/gi)) if (slug.toLowerCase() !== "brokerage") out.add(`https://mapiles.ai/properties/${slug.toLowerCase()}`);
  return [...out];
}

const KINDS: [RegExp, string][] = [[/town/i, "Townhouse"], [/house/i, "House and lot"], [/condo/i, "Condominium"], [/apartment/i, "Apartment"], [/raw|farm|agri/i, "Raw land"], [/^(residential )?lot/i, "Lot"], [/commercial/i, "Commercial"]];
/** Mapiles' own word for the property, for the "Kind of property" filter. */
export const mapilesKind = (type?: string) => KINDS.find(([re]) => re.test(type ?? ""))?.[1] ?? null;

// ---- The switch (settings row "mapiles_auto") -------------------------------------------------------------------

export type Sums = { added: number; changed: number; same: number; closed: number; failed: number; live: number; waiting: number };
export const NO_SUMS: Sums = { added: 0, changed: 0, same: 0, closed: 0, failed: 0, live: 0, waiting: 0 };
export type Auto = {
  on: boolean; on_by: string; on_date: string;
  /** The Mapiles agent code these properties carry, so buyers and shares are credited. */
  agent: string;
  /** Developers whose License to Sell Mapiles confirmed. Pre-selling homes of the others wait. */
  developers: string[];
  last: (Sums & { at: string; total: number }) | null;
  /** The run that is busy now, so two never save at the same time. */
  run: (Sums & { id: string; until: number }) | null;
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const sums = (o: Record<string, unknown>): Sums => ({ added: num(o.added), changed: num(o.changed), same: num(o.same), closed: num(o.closed), failed: num(o.failed), live: num(o.live), waiting: num(o.waiting) });
export function readAuto(v: unknown): Auto {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, s = (x: unknown, n = 160) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  const last = o.last as Record<string, unknown> | null | undefined, run = o.run as Record<string, unknown> | null | undefined;
  return {
    on: o.on === true, on_by: s(o.on_by), on_date: s(o.on_date, 10), agent: /^\d{6,12}$/.test(s(o.agent)) ? s(o.agent) : "",
    developers: Array.isArray(o.developers) ? [...new Set(o.developers.map((d) => s(d, 120)).filter(Boolean))].slice(0, 500) : [],
    last: last && typeof last === "object" ? { ...sums(last), at: s(last.at, 40), total: num(last.total) } : null,
    run: run && typeof run === "object" && s(run.id) ? { ...sums(run), id: s(run.id, 60), until: num(run.until) } : null,
  };
}
/** Another run is still busy. */
export const busy = (a: Auto, id: string, now = Date.now()) => Boolean(a.run && a.run.id !== id && a.run.until > now);

// ---- What to do with one property --------------------------------------------------------------------------------

/** What is saved about a followed property, next to the facts visitors read. */
export type Known = { id: string; status: "draft" | "live" | "closed" | "hidden"; price: number | string | null; facts: Record<string, string>; updated_by: string | null };
export type Found = { price: number | null; hash: string; status: "live" | "draft"; row: Record<string, unknown> };
export type Plan = { act: "add" | "change" | "same" | "close" | "none"; patch?: Record<string, unknown> };

/** A property of a developer that is not confirmed yet, or a page with something to check, waits as a draft. */
export const statusFor = (d: { presell: boolean; check: boolean }, developer: string, confirmed: string[]): "live" | "draft" =>
  (d.check || (d.presell && !confirmed.includes(developer || NO_DEVELOPER)) ? "draft" : "live");
export const NO_DEVELOPER = "No developer named";

/**
 * `found`: what mapiles.ai says now. "gone": sold there, or no longer on it. A property someone on the team edited, posted
 * or hid keeps that person's words and choice; only a price change at Mapiles and "no longer available" still follow.
 */
export function planFor(known: Known | null, found: Found | "gone", today: string): Plan {
  if (!known) return found === "gone" ? { act: "none" } : { act: "add" };
  const own = known.updated_by !== null || !known.facts.source_hash;
  if (found === "gone") {
    if (known.status === "live") return { act: "close", patch: { status: "closed", facts: { ...known.facts, auto_closed: "1" } } };
    if (known.status === "draft" && !own) return { act: "close", patch: { status: "hidden", facts: { ...known.facts, auto_closed: "1" } } };
    return { act: "none" };
  }
  if (!own) {
    if (known.facts.source_hash === found.hash && known.status === found.status) return { act: "same" };
    // A listing its own agent sent in keeps that agent's code.
    if (!known.facts.ref_by) return { act: "change", patch: found.row };
    return { act: "change", patch: { ...found.row, facts: { ...(found.row.facts as Record<string, string>), source_ref: known.facts.source_ref, ref_by: known.facts.ref_by } } };
  }
  if (known.status !== "live" && !known.facts.auto_closed) return { act: "none" };
  const { auto_closed: closed, ...facts } = known.facts;
  const price = found.price === null ? "" : String(found.price), before = facts.source_price;
  const next = { ...facts, source_hash: found.hash, source_price: price };
  const moved = before !== undefined && before !== price && price !== "";
  const agrees = moved || Number(known.price ?? 0) === Number(price || 0);
  if (!moved && !closed && before !== undefined) return agrees ? { act: "same" } : { act: "none" };
  return { act: "change", patch: { facts: next, ...(closed ? { status: "live" } : {}), ...(moved ? { price: found.price, price_on: today } : {}), ...(agrees ? { checked_on: today } : {}) } };
}

/** mapiles.ai answers with an empty page when it has a problem. Then nothing is taken down. */
export const looksDown = (read: number, empty: number) => read >= 10 && empty / read > 0.3;
