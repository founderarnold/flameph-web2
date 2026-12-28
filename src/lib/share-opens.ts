// Counting how many people opened a member's share link (database update 0082). Plain rules only, no imports, so the
// browser and the tests can use them. Numbers only: nothing about the person who opened a link is kept.

export type OpenKind = "invite" | "offer";
export type OpenRef = { kind: OpenKind; ref: string };

/** The message from a page: which link was opened. Anything else is ignored. */
export function readOpen(v: unknown): OpenRef | null {
  if (!v || typeof v !== "object") return null;
  const { k, r } = v as Record<string, unknown>;
  if (typeof r !== "string") return null;
  if (k === "invite" && /^FP-\d{1,10}$/i.test(r)) return { kind: "invite", ref: r.toUpperCase() };
  if (k === "offer" && /^[A-Za-z0-9]{10}$/.test(r)) return { kind: "offer", ref: r };
  return null;
}

export type OpenTotal = { kind: string; ref: string; opens: number; week_opens: number };
/** One link's numbers. null when counting is not switched on yet (before 0082), so the page never shows a false zero. */
export function opensFor(totals: OpenTotal[] | null, kind: OpenKind, ref: string) {
  if (!totals) return null;
  const t = totals.find((x) => x.kind === kind && x.ref === ref);
  return { all: Number(t?.opens ?? 0), week: Number(t?.week_opens ?? 0) };
}
