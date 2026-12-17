// Community Reach, Phase 4 growth chart: total community reach week by week, worked out from the saved count history
// (social_community_counts is append-only, so every past count is still there). Pure, so the tests can run it.

export type CountRow = { community_id: string; count: number; observed_at: string };
export type ReachWeek = { week: string; total: number; communities: number };

/** Each community's change between its last two saved counts ("up or down since last check"). Missing = only one count. */
export function changesSinceLastCheck(rows: CountRow[]): Record<string, number> {
  const last = new Map<string, number[]>();
  for (const r of [...rows].sort((a, b) => Date.parse(a.observed_at) - Date.parse(b.observed_at))) {
    const l = last.get(r.community_id) ?? [];
    l.push(r.count);
    if (l.length > 2) l.shift();
    last.set(r.community_id, l);
  }
  const out: Record<string, number> = {};
  for (const [id, l] of last) if (l.length === 2) out[id] = l[1] - l[0];
  return out;
}

/** The chart shows once the counts cover this many different weeks; before that a short note says when it will appear. */
export const WEEKS_NEEDED = 4;

const DAY = 86400000;
const MANILA = 8 * 3600000;

/** Monday of the week (Manila time) that holds this moment, as YYYY-MM-DD: the same weeks as the member growth chart. */
export function weekOf(iso: string): string {
  const t = Date.parse(iso) + MANILA;
  const d = new Date(t);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - back * DAY).toISOString().slice(0, 10);
}

/**
 * For each week from the first count to `now`: the sum of each community's latest count saved up to the end of that
 * week. Only the communities passed in `ids` (the ones in today's total) are used, so the last bar matches the total.
 */
export function reachByWeek(rows: CountRow[], ids: Set<string>, now = Date.now()): ReachWeek[] {
  const mine = rows.filter((r) => ids.has(r.community_id) && Number.isFinite(Date.parse(r.observed_at))).sort((a, b) => Date.parse(a.observed_at) - Date.parse(b.observed_at)); // stable: same-time rows keep the database order (id)
  if (!mine.length) return [];
  const out: ReachWeek[] = [];
  const latest = new Map<string, number>();
  let i = 0;
  const last = weekOf(new Date(now).toISOString());
  for (let w = weekOf(mine[0].observed_at); w <= last; w = new Date(Date.parse(w) + 7 * DAY).toISOString().slice(0, 10)) {
    const end = Date.parse(w) + 7 * DAY - MANILA; // next Monday 00:00 Manila, in UTC
    while (i < mine.length && Date.parse(mine[i].observed_at) < end) { latest.set(mine[i].community_id, mine[i].count); i++; }
    let total = 0;
    for (const v of latest.values()) total += v;
    out.push({ week: w, total, communities: latest.size });
  }
  return out;
}
