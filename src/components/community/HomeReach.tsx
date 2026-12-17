import Link from "next/link";
import { getCountChanges, getReach, reachIsShown } from "@/lib/communities-server";
import { getStats } from "@/lib/stats";
import { POINTS } from "@/lib/growth";
import { KINDS, METRICS, PLATFORMS, SCOPES, ctaOf, fmtCount, kindLabel, type Kind, type Metric, type Platform, type PublicCommunity, type ReachSummary } from "@/lib/communities";
import { areaOf } from "@/lib/community-directory";
import { JoinLink } from "./JoinLink";
import { ChangeNote } from "./CommunityCard";
import { ReachNote } from "./CommunityReach";

// Member Home "FLAME PH Community Reach" (owner 17 Dec 2026: "richer and better looking… highlight the total number and
// give some more interesting facts or breakdown"). Same numbers as the homepage and /impact (community_reach_summary),
// laid out as: the big total, a bar showing where the reach comes from, four quick facts, the biggest communities with
// a Join button each, and two next steps (see all communities, invite a friend). Shown only once a community is counted.

const SEGMENT = ["#8ec5ff", "#ffffff", "#c7d2fe", "#fde68a", "#a7f3d0"];
const FLAMEPH_SEGMENT = "#f5b31a";

type Segment = { key: string; label: string; total: number; color: string; note: string };

export function segments(r: ReachSummary): Segment[] {
  const social = [...(r.by_platform ?? [])].sort((a, b) => b.total - a.total).map((p, i) => ({
    key: `${p.platform}-${p.kind ?? ""}-${p.metric}`,
    label: `${PLATFORMS[p.platform as Platform]?.label ?? "Other"}${p.kind ? ` ${(KINDS[p.kind as Kind] ?? p.kind).toLowerCase()}s` : ""}`,
    total: p.total,
    color: SEGMENT[i % SEGMENT.length],
    note: `${fmtCount(p.communities)} ${p.communities === 1 ? "community" : "communities"}`,
  }));
  return [...social, { key: "flameph", label: "FLAMEPH.org", total: r.registered_members, color: FLAMEPH_SEGMENT, note: "registered members" }];
}

const pct = (n: number, of: number) => (of > 0 ? (n / of) * 100 : 0);
const pctLabel = (n: number, of: number) => {
  const v = pct(n, of);
  return v > 0 && v < 1 ? "under 1%" : `${Math.round(v)}%`;
};

/** The biggest counted communities, largest first. */
export function biggest(list: PublicCommunity[], n = 3) {
  return list.filter((c) => c.in_total && c.count != null).sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, n);
}

/** Local areas (not nationwide or overseas) that have their own community, most communities first. */
export function localAreas(list: PublicCommunity[]) {
  const m = new Map<string, number>();
  for (const c of list) if (c.scope !== "national" && c.scope !== "overseas") m.set(areaOf(c), (m.get(areaOf(c)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([a]) => a).filter((a) => !Object.values(SCOPES).includes(a as never));
}

export async function HomeReach() {
  const [reach, stats, changes] = await Promise.all([getReach(), getStats(), getCountChanges()]);
  if (!reachIsShown(reach)) return null;
  return <ReachShowcase r={reach} newThisMonth={stats?.members_this_month ?? null} changes={changes} />;
}

export function ReachShowcase({ r, newThisMonth, changes = {} }: { r: ReachSummary; newThisMonth: number | null; changes?: Record<string, number> }) {
  const segs = segments(r);
  const sum = segs.reduce((s, x) => s + x.total, 0) || 1;
  const list = (r.communities ?? []).filter((c) => c.in_total);
  const top = biggest(list);
  const big = top[0];
  const areas = localAreas(list);
  const about = r.approximate ? "about " : "";
  return (
    <section aria-labelledby="home-reach-h" className="card overflow-hidden p-0" data-reach="showcase">
      <div className="bg-primary p-5 text-white sm:p-6">
        <h2 id="home-reach-h" className="text-sm font-bold uppercase tracking-wider text-gold">FLAME PH Community Reach</h2>
        <p className="mt-1 font-display text-4xl font-extrabold leading-tight sm:text-5xl">
          {r.approximate && <span className="text-2xl sm:text-3xl">about </span>}{fmtCount(r.reach_total)}
        </p>
        <p className="text-lg font-bold text-white/90">people reached across {fmtCount(r.communities_in_total)} official communities and FLAMEPH.org</p>
        <div className="mt-4" aria-hidden>
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-white/15">
            {segs.map((s) => <span key={s.key} style={{ width: `${pct(s.total, sum)}%`, minWidth: s.total > 0 ? 6 : 0, background: s.color }} />)}
          </div>
        </div>
        <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3" aria-label="Where the reach comes from">
          {segs.map((s) => (
            <li key={s.key} className="flex min-w-0 items-start gap-2">
              <span aria-hidden className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="min-w-0">
                <b>{s.label}</b>: {fmtCount(s.total)} <span className="text-white/75">· {pctLabel(s.total, sum)} · {s.note}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="p-5 sm:p-6">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl bg-primary-soft p-3">
            <dt className="text-xs font-semibold text-muted">Official communities</dt>
            <dd className="font-display text-2xl font-extrabold text-primary">{fmtCount(r.communities_in_total)}</dd>
            <dd className="text-xs text-muted">groups and pages run by FLAME PH</dd>
          </div>
          {big && (
            <div className="rounded-xl bg-primary-soft p-3">
              <dt className="text-xs font-semibold text-muted">Biggest community</dt>
              <dd className="font-display text-2xl font-extrabold text-primary">{big.approximate ? "about " : ""}{fmtCount(big.count)}</dd>
              <dd className="text-xs text-muted [overflow-wrap:anywhere]">{METRICS[big.metric as Metric] ?? big.metric} in {big.name}</dd>
            </div>
          )}
          <div className="rounded-xl bg-primary-soft p-3">
            <dt className="text-xs font-semibold text-muted">Local communities</dt>
            <dd className="font-display text-2xl font-extrabold text-primary">{areas.length ? fmtCount(areas.length) : "Nationwide"}</dd>
            <dd className="text-xs text-muted">{areas.length ? <>areas with their own group: {areas.slice(0, 3).join(", ")}{areas.length > 3 ? " and more" : ""}</> : "open to MSMEs all over the Philippines"}</dd>
          </div>
          <div className="rounded-xl bg-primary-soft p-3">
            <dt className="text-xs font-semibold text-muted">Registered on FLAMEPH.org</dt>
            <dd className="font-display text-2xl font-extrabold text-primary">{fmtCount(r.registered_members)}</dd>
            <dd className="text-xs text-muted">{newThisMonth ? <>+{fmtCount(newThisMonth)} joined this month</> : "members, including you"}</dd>
          </div>
        </dl>

        {top.length > 0 && (
          <div className="mt-5">
            <h3 className="font-bold">Our biggest communities</h3>
            <ol className="mt-2 divide-y divide-line">
              {top.map((c, i) => (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gold/25 font-extrabold text-flame-strong">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug [overflow-wrap:anywhere]">{c.name}</p>
                    <p className="text-sm text-muted">{kindLabel(c)} · {c.approximate ? "about " : ""}{fmtCount(c.count)} {METRICS[c.metric as Metric] ?? c.metric}</p>
                    {changes[c.id] ? <ChangeNote change={changes[c.id]} className="!mt-0" /> : null}
                  </div>
                  <div className="w-24 shrink-0 sm:w-36">
                    <JoinLink href={c.url} label={ctaOf(c)} aria={`${ctaOf(c)} ${c.name} on ${kindLabel(c)} (opens a new tab)`} track={{ id: c.id, place: "home" }} />
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="mt-4 rounded-xl border border-gold/60 bg-gold/10 p-4">
          <p className="font-semibold">Help the {about}{fmtCount(r.reach_total)} grow.</p>
          <p className="text-sm text-muted">Join our groups and pages, and invite fellow business owners to FLAMEPH.org. You earn {POINTS.referral} points for each friend who signs up and confirms their email.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/impact#communities" className="btn btn-primary min-h-11">See all {fmtCount(r.communities_in_total)} communities</Link>
            <Link href="/account/rewards" className="btn btn-outline min-h-11">Invite a friend (+{POINTS.referral} points)</Link>
          </div>
        </div>
        <ReachNote r={r} className="mt-3 text-muted" />
      </div>
    </section>
  );
}
