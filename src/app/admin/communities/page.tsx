import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { loadReachSummary } from "@/lib/communities-server";
import { FRESHNESS, METRICS, PLATFORMS, STATUSES, communityError, communityErrorKey, fmtCount, freshnessOf, kindLabel, manila, type AdminCommunity, type CommunityStatus } from "@/lib/communities";
import { setCommunityStatus, showAllCounted } from "./actions";
import { ClickReport } from "./ClickReport";

export const metadata = { title: "Social media communities", robots: { index: false } };

// Admin > Social media communities & impact statistics (Community Reach Phase 1, 0054). The registry of official FLAME PH
// groups, pages and channels, the one total, and what needs a fresh count. Nothing here is public yet: Phase 2 shows
// the approved ones on the homepage, /impact and member Home.

const DONE: Record<string, string> = {
  active: "Community made Active. It shows publicly only once it is also approved for public display (Phase 2 pages).",
  archived: "Community archived. It left the total and public display. Its count history is kept.",
  draft: "Community moved back to Draft (hidden).",
  shown: "Done. Those communities are now shown on the website and counted in the total. The homepage and Impact page update within a minute.",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ done?: string; err?: string; show?: string; n?: string; clicks?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin"]);
  const [{ data, error }, summary] = await Promise.all([ctx.supabase.rpc("community_admin_list"), loadReachSummary()]);
  const all = (data ?? []) as AdminCommunity[];
  const fresh = summary?.fresh_days ?? 14, stale = summary?.stale_days ?? 45;
  const show = (["active", "draft", "archived"] as CommunityStatus[]).includes(sp.show as CommunityStatus) ? (sp.show as CommunityStatus) : null;
  const groups = (show ? [show] : (["active", "draft", "archived"] as CommunityStatus[])).map((st) => ({ st, list: all.filter((c) => c.status === st) }));
  const counted_hidden = all.filter((c) => c.status === "active" && c.count != null && !c.public_ok);
  // Still named by their web address (the starting list): the website shows the name, so it should be the real one.
  const unnamed = counted_hidden.filter((c) => c.url.replace(/\/+$/, "").toLowerCase().endsWith("/" + c.name.toLowerCase()));
  const needs = all.filter((c) => c.status === "active" && freshnessOf(c.verified_at, fresh, stale) !== "current");
  const waiting = all.reduce((n, c) => n + (Number(c.pending_counts) || 0), 0);

  const tiles: [string, string | number, string?][] = summary ? [
    ["Total FLAME PH community reach", `${summary.approximate ? "about " : ""}${fmtCount(summary.reach_total)}`, "Members + every counted, approved, included community"],
    ["Registered FLAMEPH.org members", fmtCount(summary.registered_members), "Same number as the homepage card"],
    ["Social media total in the reach", fmtCount(summary.social_total), `${summary.communities_in_total} communities counted`],
    ["Communities in the list", summary.communities_total, `${summary.communities_active} active · ${summary.communities_draft} drafts`],
    ["Approved for public display", summary.communities_public, `${summary.communities_featured} featured`],
    ["Awaiting first count", summary.awaiting_first_count, "Active, but no count yet (left out of the total)"],
    ["Need a fresh count", summary.needs_update, `Older than ${fresh} days`],
  ] : [];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-primary">Social media communities &amp; impact statistics</h1>
      <p className="max-w-3xl text-muted">The official FLAME PH groups, pages and channels, their verified member, follower and subscriber counts, and the <strong>Total FLAME PH Community Reach</strong>. Counts are checked by hand on each platform (Facebook doesn&apos;t let websites read group sizes). Every save is recorded in the audit log, and old counts are never erased.</p>
      {sp.done && DONE[sp.done] && <Notice tone="ok">{DONE[sp.done]}</Notice>}
      {sp.err && <Notice tone="danger">{communityError(sp.err)}</Notice>}
      {error && <Notice tone="danger">{communityError(communityErrorKey(error.message))}</Notice>}
      {waiting > 0 && (
        <Notice tone="warn"><strong>{waiting} {waiting === 1 ? "count" : "counts"} from chapter leaders {waiting === 1 ? "is" : "are"} waiting for your approval.</strong> {waiting === 1 ? "It doesn't" : "They don't"} change the total until approved. <Link href="/admin/communities/review" className="font-semibold underline">Review now</Link></Notice>
      )}
      {counted_hidden.length > 0 && (
        <section aria-labelledby="h-hidden" className="card space-y-2 border-warn bg-warn-soft p-4">
          <h2 id="h-hidden" className="text-lg font-bold">Why the website total hasn&apos;t changed</h2>
          <p>{counted_hidden.length} {counted_hidden.length === 1 ? "community has a count but is" : "communities have counts but are"} not yet <strong>approved for public display</strong>. Only approved communities are added to the total and shown on the homepage and Impact page.</p>
          {unnamed.length > 0 && <p className="text-sm">{unnamed.length} of them still use the web address as the name (for example “{unnamed[0].name}”). The website shows that name, so you may want to type the real name first (open the community, then Edit).</p>}
          <div className="flex flex-wrap gap-2">
            <form action={showAllCounted}><button className="btn btn-primary btn-sm min-h-11">Show all {counted_hidden.length} counted on the website</button></form>
            <Link href="/admin/communities/update" className="btn btn-outline btn-sm min-h-11">Choose one by one</Link>
          </div>
        </section>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/communities/new" className="btn btn-primary btn-sm min-h-11">+ Add a community</Link>
        <Link href="/admin/communities/update" className="btn btn-outline btn-sm min-h-11">Update counts (one screen)</Link>
        <Link href="/admin/communities/review" className="btn btn-outline btn-sm min-h-11">Waiting for approval{waiting > 0 ? ` (${waiting})` : ""}</Link>
      </div>

      {summary && (
        <section aria-labelledby="h-sum" className="space-y-3">
          <h2 id="h-sum" className="sr-only">Overview</h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map(([label, value, hint], i) => (
              <div key={label} className={`card p-4 ${i === 0 ? "col-span-2 border-primary bg-primary-soft" : ""}`}>
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-1 font-display text-2xl font-extrabold text-primary sm:text-3xl">{value}</dd>
                {hint && <p className="text-xs text-muted">{hint}</p>}
              </div>
            ))}
          </dl>
          {summary.older_in_total > 0 && <Notice tone="info">{summary.older_in_total} count(s) in the total are older than {fresh} days. They stay in the total (owner decision); the public pages will say some counts are older.</Notice>}
          {summary.by_platform.length > 0 && (
            <div className="card p-4">
              <h3 className="font-bold">By platform (counted communities only)</h3>
              <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                {summary.by_platform.map((b) => (
                  <li key={`${b.platform}-${b.kind}-${b.metric}`} className="flex justify-between gap-2 border-b border-line py-1">
                    <span>{PLATFORMS[b.platform]?.label ?? b.platform}{b.kind ? ` ${b.kind}s` : ""} {METRICS[b.metric]} <span className="text-muted">({b.communities})</span></span>
                    <b>{fmtCount(b.total)}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      {!summary && !error && <Notice tone="warn">The total couldn&apos;t be worked out just now. No number is shown rather than a wrong one.</Notice>}

      {needs.length > 0 && (
        <section aria-labelledby="h-needs" className="card space-y-2 border-warn p-4">
          <h2 id="h-needs" className="font-bold">Needs a fresh count ({needs.length})</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {needs.map((c) => <li key={c.id}><Link href={`/admin/communities/${c.id}#count`} className="chip min-h-11">{c.name} · {FRESHNESS[freshnessOf(c.verified_at, fresh, stale)].label}</Link></li>)}
          </ul>
        </section>
      )}

      <ClickReport supabase={ctx.supabase} days={sp.clicks === "30" ? 30 : 7} />

      <nav aria-label="Show" className="flex flex-wrap gap-2">
        <Link href="/admin/communities" aria-current={!show ? "page" : undefined} className={`chip min-h-11 ${!show ? "bg-primary text-primary-fg" : ""}`}>All</Link>
        {(["active", "draft", "archived"] as CommunityStatus[]).map((k) => (
          <Link key={k} href={`/admin/communities?show=${k}`} aria-current={show === k ? "page" : undefined} className={`chip min-h-11 ${show === k ? "bg-primary text-primary-fg" : ""}`}>{STATUSES[k]} ({all.filter((c) => c.status === k).length})</Link>
        ))}
      </nav>

      {groups.map(({ st, list }) => (st === "archived" && !show && list.length === 0) ? null : (
        <section key={st} aria-labelledby={`h-${st}`} className="space-y-2">
          <h2 id={`h-${st}`} className="text-xl font-extrabold">{STATUSES[st]} <span className="text-base font-semibold text-muted">({list.length})</span></h2>
          {list.length === 0 ? <p className="card p-4 text-muted">None.</p> : (
            <ul className="grid gap-2">
              {list.map((c) => {
                const f = freshnessOf(c.verified_at, fresh, stale);
                const change = c.count != null && c.previous_count != null ? c.count - c.previous_count : null;
                return (
                  <li key={c.id} className="card flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <Link href={`/admin/communities/${c.id}`} className="break-words font-bold text-primary underline">{c.name}</Link>
                      <p className="text-xs text-muted">{kindLabel(c)} · <span className="break-all">{c.url.replace(/^https:\/\/(www\.)?/, "")}</span></p>
                      <p className="mt-1 flex flex-wrap gap-1 text-xs">
                        {c.public_ok ? <span className="rounded-full bg-ok-soft px-2 py-0.5 font-semibold text-ok">Approved for public</span> : <span className="rounded-full bg-bg-soft px-2 py-0.5 text-muted">Not public</span>}
                        {!c.in_total && <span className="rounded-full bg-bg-soft px-2 py-0.5 text-muted">Not in total</span>}
                        {c.featured && <span className="rounded-full bg-gold/20 px-2 py-0.5 font-semibold text-flame-strong">Featured</span>}
                        {c.chapter_name && <span className="rounded-full bg-bg-soft px-2 py-0.5 text-muted">Chapter: {c.chapter_name}</span>}
                        {Number(c.pending_counts) > 0 && <Link href="/admin/communities/review" className="rounded-full bg-warn-soft px-2 py-0.5 font-semibold text-warn underline">{c.pending_counts} waiting for approval</Link>}
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${FRESHNESS[f].tone}`}>{FRESHNESS[f].label}</span>
                      </p>
                    </div>
                    <div className="text-left sm:w-44 sm:text-right">
                      <p className="font-display text-xl font-extrabold">{c.count != null ? `${c.approximate ? "~" : ""}${fmtCount(c.count)}` : "—"} <span className="text-xs font-semibold text-muted">{METRICS[c.metric]}</span></p>
                      {change != null && change !== 0 && <p className={`text-xs font-semibold ${change > 0 ? "text-ok" : "text-danger"}`}>{change > 0 ? "▲" : "▼"} {fmtCount(Math.abs(change))} since last check</p>}
                      <p className="text-xs text-muted">{c.verified_at ? `Checked ${manila(c.verified_at, false)}` : "No count yet"}</p>
                    </div>
                    <div className="flex flex-wrap gap-2 sm:w-48 sm:justify-end">
                      <Link href={`/admin/communities/${c.id}`} className="btn btn-outline btn-sm min-h-11">Open</Link>
                      {st !== "active" && (
                        <form action={setCommunityStatus}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="active" /><input type="hidden" name="back" value="/admin/communities" />
                          <button className="btn btn-primary btn-sm min-h-11">{st === "archived" ? "Restore" : "Make active"}</button></form>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

