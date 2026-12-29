// The numbers on Admin > Real estate > Results (29 Dec 2026). Plain rules only, no imports, so tests can run them.

export const PERIODS = { "7": "Last 7 days", "30": "Last 30 days", "90": "Last 90 days", all: "All time" } as const;
export type Period = keyof typeof PERIODS;
export const periodOf = (v: unknown): Period => (typeof v === "string" && Object.hasOwn(PERIODS, v) ? (v as Period) : "30");

export type Dated = { at: string };
export type Tally = { now: number; before: number | null };
/** Day of a saved time, in Manila. */
export const manilaDay = (iso: string) => new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

/** First day of the period (today counts as one day), or "" for all time. */
const firstDay = (period: Period, today: string) => (period === "all" ? "" : addDays(today, 1 - Number(period)));

/** How many in the period, and in the same number of days before it. `keep`: records older than this many days are deleted, so there is nothing fair to compare with. */
export function tally(rows: Dated[], period: Period, today: string, keep = Infinity): Tally {
  const from = firstDay(period, today), days = rows.map((r) => manilaDay(r.at)), now = days.filter((d) => d >= from).length;
  if (period === "all" || Number(period) * 2 > keep) return { now, before: null };
  const start = addDays(from, -Number(period));
  return { now, before: days.filter((d) => d >= start && d < from).length };
}
export function changeText(t: Tally, period: Period): string | null {
  if (t.before === null) return null;
  const by = t.now - t.before, than = `the ${period} days before`;
  return by === 0 ? `Same as ${than}` : `${Math.abs(by).toLocaleString("en-PH")} ${by > 0 ? "more" : "fewer"} than ${than}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export type Month<K extends string> = { key: string; label: string; counts: Record<K, number | null> };
/** The last six months, newest first. `keep`: a month that ended longer ago than that shows no number, because its records are deleted. */
export function byMonth<K extends string>(lists: Record<K, Dated[] | null>, today: string, keep: Partial<Record<K, number>> = {}): Month<K>[] {
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7)) - 1;
  const keys = Object.keys(lists) as K[], months = Object.fromEntries(keys.map((k) => [k, lists[k]?.map((r) => manilaDay(r.at).slice(0, 7)) ?? null])) as Record<K, string[] | null>;
  return Array.from({ length: 6 }, (_, i) => {
    const first = new Date(Date.UTC(year, month - i, 1)).toISOString().slice(0, 10), key = first.slice(0, 7);
    const counts = Object.fromEntries(keys.map((k) => [k, !months[k] || first < addDays(today, -(keep[k] ?? 1e5)) ? null : months[k].filter((m) => m === key).length])) as Record<K, number | null>;
    return { key, label: `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`, counts };
  });
}

export type Act = Dated & { by: string };
export type Activity = { id: string; referrals: number; viewings: number; last: string };
/** Who introduced someone or was asked to show a property in the period (most first), and the approved partners who did not. */
export function partnerActivity(approved: string[], referrals: Act[], viewings: Act[], period: Period, today: string): { active: Activity[]; quiet: string[] } {
  const from = firstDay(period, today), all = new Map<string, Activity>();
  for (const [kind, rows] of [["referrals", referrals], ["viewings", viewings]] as const) for (const r of rows) {
    const day = manilaDay(r.at);
    if (day < from) continue;
    const a = all.get(r.by) ?? { id: r.by, referrals: 0, viewings: 0, last: day };
    a[kind]++; if (day > a.last) a.last = day;
    all.set(r.by, a);
  }
  const active = [...all.values()].sort((a, b) => b.referrals + b.viewings - a.referrals - a.viewings || b.last.localeCompare(a.last) || a.id.localeCompare(b.id));
  return { active, quiet: [...new Set(approved)].filter((id) => !all.has(id)) };
}
