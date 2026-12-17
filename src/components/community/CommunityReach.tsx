import Link from "next/link";
import { KINDS, METRICS, PLATFORMS, fmtCount, manila, type Kind, type Metric, type Platform, type PublicCommunity, type ReachSummary } from "@/lib/communities";
import { CommunityCard } from "./CommunityCard";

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
export function CommunityGrid({ items, max, moreHref, place }: { items: PublicCommunity[]; max?: number; moreHref?: string; place: "home" | "impact" }) {
  if (!items.length) return null;
  const shown = max ? items.slice(0, max) : items;
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((c) => <li key={c.id} className="min-w-0"><CommunityCard c={c} audience="public" track={{ id: c.id, place }} /></li>)}
      </ul>
      {moreHref && items.length > shown.length && (
        <Link href={moreHref} className="mt-4 inline-flex min-h-11 items-center font-semibold text-primary underline">
          See all {fmtCount(items.length)} communities →
        </Link>
      )}
    </>
  );
}

/** One compact line for signed-in member Home. */
export function ReachStrip({ r }: { r: ReachSummary }) {
  return (
    <section aria-labelledby="reach-strip-h" className="card flex flex-wrap items-center justify-between gap-3 p-4" data-reach="strip">
      <div className="min-w-0">
        <h2 id="reach-strip-h" className="text-sm font-bold uppercase tracking-wide text-flame-strong">FLAME PH community reach</h2>
        <p className="font-display text-2xl font-extrabold text-primary">{r.approximate ? "about " : ""}{fmtCount(r.reach_total)} <span className="text-base font-bold text-muted">people</span></p>
        <p className="text-sm text-muted"><Breakdown r={r} /></p>
      </div>
      <Link href="/impact#communities" className="btn btn-primary min-h-11 shrink-0">Join our communities</Link>
    </section>
  );
}
