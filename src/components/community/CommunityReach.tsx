import Link from "next/link";
import { KINDS, METRICS, PLATFORMS, fmtCount, manila, type Kind, type Metric, type Platform, type PublicCommunity, type ReachSummary } from "@/lib/communities";
import { CommunityCard } from "./CommunityCard";
import { WEEKS_NEEDED, type ReachWeek } from "@/lib/reach-history";

// Community Reach, Phase 2 (owner GO 17 Dec 2026): the public total on the homepage, /impact and member Home, and the
// "Join Our Growing FLAME PH Communities" cards. Every number comes from community_reach_summary() (0054); the pages
// only show these blocks once at least one approved community has a count (reachIsShown).

const plural = (n: number, one: string, many: string) => `${fmtCount(n)} ${n === 1 ? one : many}`;

/** The honest small print: shown next to every total. */
export function ReachNote({ r, className = "" }: { r: ReachSummary; className?: string }) {
  return (
    <p className={`text-sm ${className}`}>
      Counted by FLAME PH admins from each community&apos;s own page{r.latest_verified_at ? <>, last checked {manila(r.latest_verified_at, false)}</> : null}.
      {" "}One person can be in more than one community, so this is total reach, not unique people.
      {r.older_in_total > 0 && <> Includes {plural(r.older_in_total, "count", "counts")} older than {r.fresh_days} days.</>}
    </p>
  );
}

function Breakdown({ r }: { r: ReachSummary }) {
  return (
    <>
      {fmtCount(r.registered_members)} registered members on FLAMEPH.org + {r.approximate ? "about " : ""}{fmtCount(r.social_total)} members and
      followers in {plural(r.communities_in_total, "official community", "official communities")}
    </>
  );
}

/** Big total. tone "dark" sits on the blue homepage strip; "light" is a card on /impact. */
export function ReachBanner({ r, tone, joinHref }: { r: ReachSummary; tone: "dark" | "light"; joinHref: string }) {
  const dark = tone === "dark";
  return (
    <div className={dark ? "rounded-2xl bg-white/10 p-5 sm:p-6" : "card border-primary/30 bg-primary-soft p-5 sm:p-6"} data-reach="banner">
      <h3 className={`text-sm font-bold uppercase tracking-wider ${dark ? "text-gold" : "text-flame-strong"}`}>FLAME PH community reach</h3>
      <p className={`mt-1 font-display text-4xl font-extrabold sm:text-5xl ${dark ? "" : "text-primary"}`}>
        {r.approximate && <span className="text-2xl sm:text-3xl">about </span>}{fmtCount(r.reach_total)}
        <span className={`ml-2 text-lg font-bold ${dark ? "text-white/85" : "text-muted"}`}>people reached</span>
      </p>
      <p className={`mt-2 ${dark ? "text-white/90" : ""}`}><Breakdown r={r} />.</p>
      <ReachNote r={r} className={`mt-2 ${dark ? "text-white/75" : "text-muted"}`} />
      <Link href={joinHref} className={`mt-3 inline-flex min-h-11 items-center font-semibold underline ${dark ? "text-gold" : "text-primary"}`}>
        Join our communities →
      </Link>
    </div>
  );
}

/** Subtotals per platform (Facebook groups and pages apart), for /impact. */
export function ReachByPlatform({ r }: { r: ReachSummary }) {
  if (!r.by_platform?.length) return null;
  return (
    <div className="card overflow-x-auto p-0">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Community reach by platform</caption>
        <thead className="bg-bg-soft text-muted">
          <tr><th scope="col" className="p-3">Platform</th><th scope="col" className="p-3 text-right">Communities</th><th scope="col" className="p-3 text-right">Reach</th></tr>
        </thead>
        <tbody>
          {r.by_platform.map((p) => {
            const label = `${PLATFORMS[p.platform as Platform]?.label ?? "Other"}${p.kind ? ` ${(KINDS[p.kind as Kind] ?? p.kind).toLowerCase()}s` : ""}`;
            return (
              <tr key={`${p.platform}-${p.kind ?? ""}-${p.metric}`} className="border-t border-line">
                <th scope="row" className="p-3 font-semibold">{label}</th>
                <td className="p-3 text-right">{fmtCount(p.communities)}</td>
                <td className="p-3 text-right font-bold">{fmtCount(p.total)} <span className="font-normal text-muted">{METRICS[p.metric as Metric] ?? p.metric}</span></td>
              </tr>
            );
          })}
          <tr className="border-t border-line">
            <th scope="row" className="p-3 font-semibold">Registered members on FLAMEPH.org</th>
            <td className="p-3 text-right">—</td>
            <td className="p-3 text-right font-bold">{fmtCount(r.registered_members)}</td>
          </tr>
          <tr className="border-t-2 border-line bg-bg-soft">
            <th scope="row" className="p-3 font-extrabold">Total reach</th>
            <td className="p-3 text-right">{fmtCount(r.communities_in_total)}</td>
            <td className="p-3 text-right font-extrabold text-primary">{r.approximate ? "about " : ""}{fmtCount(r.reach_total)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** "Join Our Growing FLAME PH Communities" cards. max limits the homepage list; moreHref links to the full list. */
export function CommunityGrid({ items, max, moreHref, place, changes = {} }: { items: PublicCommunity[]; max?: number; moreHref?: string; place: "home" | "impact"; changes?: Record<string, number> }) {
  if (!items.length) return null;
  const shown = max ? items.slice(0, max) : items;
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((c) => <li key={c.id} className="min-w-0"><CommunityCard c={c} audience="public" track={{ id: c.id, place }} change={changes[c.id]} /></li>)}
      </ul>
      {moreHref && items.length > shown.length && (
        <Link href={moreHref} className="mt-4 inline-flex min-h-11 items-center font-semibold text-primary underline">
          See all {fmtCount(items.length)} communities →
        </Link>
      )}
    </>
  );
}

const weekLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-PH", { timeZone: "UTC", dateStyle: "medium" });

/** Phase 4: total community reach week by week (groups and pages only), shown once the counts cover WEEKS_NEEDED weeks. */
export function ReachGrowth({ weeks }: { weeks: ReachWeek[] }) {
  // Start once at least half of today's communities had a first count, so the early weeks (when only a few had been
  // entered) don't look like growth.
  const now = weeks[weeks.length - 1]?.communities ?? 0;
  const from = weeks.findIndex((w) => w.communities > 0 && w.communities * 2 >= now);
  const counted = from < 0 ? [] : weeks.slice(from);
  if (counted.length < WEEKS_NEEDED) {
    return (
      <p className="card p-4 text-sm text-muted" data-reach="growth-soon">
        The weekly growth chart appears once our community counts cover {WEEKS_NEEDED} weeks ({fmtCount(counted.length)} so far). Admins re-check each community regularly.
      </p>
    );
  }
  const shown = counted.slice(-26);
  const max = Math.max(1, ...shown.map((w) => w.total));
  const last = shown[shown.length - 1];
  const prev = shown[shown.length - 2];
  const first = shown[0];
  const change = last.total - prev.total;
  return (
    <figure className="card p-4" data-reach="growth">
      <p className="text-sm text-muted">
        <b>{change >= 0 ? "+" : "−"}{fmtCount(Math.abs(change))}</b> since last week ·{" "}
        <b>{last.total >= first.total ? "+" : "−"}{fmtCount(Math.abs(last.total - first.total))}</b> since the week of {weekLabel(first.week)}
      </p>
      <svg viewBox={`0 0 ${Math.max(shown.length * 28, 280)} 180`} role="img" aria-label="Weekly total community reach in our groups and pages" className="mt-2 h-48 w-full" preserveAspectRatio="none">
        {shown.map((w, i) => {
          const h = (w.total / max) * 150;
          return <rect key={w.week} x={i * 28 + 4} y={160 - h} width="20" height={Math.max(h, 1)} rx="3" fill="var(--flame-strong)"><title>{`Week of ${weekLabel(w.week)}: ${fmtCount(w.total)} members and followers in ${w.communities} communities`}</title></rect>;
        })}
        <line x1="0" y1="160.5" x2="100%" y2="160.5" stroke="var(--border)" />
      </svg>
      <figcaption className="text-sm text-muted">Members and followers in our official groups and pages at the end of each week, using the latest count saved that week. A community counts from the week it was first counted. Hover or tap a bar for details.</figcaption>
    </figure>
  );
}
