import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { loadReachSummary } from "@/lib/communities-server";
import { FRESHNESS, METRICS, communityError, fmtCount, freshnessOf, kindLabel, manila, type AdminCommunity } from "@/lib/communities";
import { recordCounts } from "../actions";

export const metadata = { title: "Update community counts", robots: { index: false } };

// Quick update (owner's master prompt, section 14): every Active and Draft community on one screen, oldest check first.
// Type only the numbers you checked; blank boxes are skipped. All typed numbers are saved together, or none if one is wrong.

export default async function Page({ searchParams }: { searchParams: Promise<{ done?: string; err?: string; n?: string; bad?: string; s?: string; h?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin"]);
  const [{ data }, summary] = await Promise.all([ctx.supabase.rpc("community_admin_list"), loadReachSummary()]);
  const fresh = summary?.fresh_days ?? 14, stale = summary?.stale_days ?? 45;
  const list = ((data ?? []) as AdminCommunity[]).filter((c) => c.status !== "archived")
    .sort((a, b) => (a.status === b.status ? 0 : a.status === "active" ? -1 : 1) || (a.verified_at ?? "").localeCompare(b.verified_at ?? ""));
  const hidden = list.filter((c) => c.count != null && !c.public_ok).length;
  return (
    <div className="space-y-4">
      <p><Link href="/admin/communities" className="font-semibold text-primary underline">← Social media communities</Link></p>
      <h1 className="text-2xl font-extrabold text-primary">Update counts (one screen)</h1>
      <p className="max-w-3xl text-muted">Open each community (↗), read its number, and type it in the box. Leave a box empty to skip it. Tick <strong>Show on website</strong> for each community that should appear on the homepage and Impact page and count in the total. Press <strong>Save</strong> once at the end. If any number is wrong, nothing is saved and the box is pointed out.</p>
      {hidden > 0 && <Notice tone="warn">{hidden} {hidden === 1 ? "community has" : "communities have"} a count but {hidden === 1 ? "is" : "are"} not shown on the website, so {hidden === 1 ? "it is" : "they are"} not in the total. Tick <strong>Show on website</strong> below, then press Save.</Notice>}
      {sp.done === "counted" && <Notice tone="ok">Saved {Number(sp.n) || 0} new count(s){Number(sp.s) > 0 ? `, ${Number(sp.s)} now shown on the website` : ""}{Number(sp.h) > 0 ? `, ${Number(sp.h)} taken off the website` : ""}. Old counts are kept in each community&apos;s history. The homepage and Impact page update within a minute.</Notice>}
      {sp.err && <Notice tone="danger">{communityError(sp.err)}</Notice>}
      {list.length === 0 ? <p className="card p-4 text-muted">No communities yet. <Link href="/admin/communities/new" className="underline">Add one</Link>.</p> : (
        <form action={recordCounts} className="space-y-3">
          <ul className="grid gap-2">
            {list.map((c) => {
              const f = freshnessOf(c.verified_at, fresh, stale);
              return (
                <li key={c.id} id={`c-${c.id}`} className={`card grid scroll-mt-24 gap-2 p-3 sm:grid-cols-[1fr_auto] sm:items-center ${sp.bad === c.id ? "border-danger" : ""}`}>
                  <input type="hidden" name="id" value={c.id} />
                  <div className="min-w-0">
                    <p className="font-bold"><Link href={`/admin/communities/${c.id}`} className="break-words underline">{c.name}</Link> {c.status === "draft" && <span className="chip text-xs">Draft</span>}</p>
                    <p className="text-xs text-muted">{kindLabel(c)} · <a href={c.url} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-primary underline">open ↗</a></p>
                    <p className="mt-1 text-xs"><span className={`rounded-full px-2 py-0.5 font-semibold ${FRESHNESS[f].tone}`}>{FRESHNESS[f].label}</span> <span className="text-muted">Last: {c.count != null ? `${c.approximate ? "~" : ""}${fmtCount(c.count)}` : "—"}{c.verified_at ? ` · ${manila(c.verified_at, false)}` : ""}</span></p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="text-sm font-semibold">New {METRICS[c.metric]}
                      <input name={`count_${c.id}`} inputMode="numeric" pattern="[0-9, ]{1,13}" autoComplete="off" aria-invalid={sp.bad === c.id || undefined} className="input mt-1 block w-40 font-display text-lg" /></label>
                    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name={`approx_${c.id}`} className="h-5 w-5" />Approximate</label>
                    <input type="hidden" name={`was_public_${c.id}`} value={c.public_ok ? "1" : "0"} />
                    <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" name={`public_${c.id}`} defaultChecked={c.public_ok} className="h-5 w-5" />Show on website</label>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="sticky bottom-20 z-10 lg:bottom-4"><button className="btn btn-primary min-h-11 w-full shadow-lg sm:w-auto">Save</button></div>
        </form>
      )}
    </div>
  );
}
