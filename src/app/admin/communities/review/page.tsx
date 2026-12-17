import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { METRICS, bigJump, communityError, communityErrorKey, countChange, fmtCount, kindLabel, manila, type PendingCount } from "@/lib/communities";
import { reviewCounts } from "../actions";

export const metadata = { title: "Community counts waiting for approval", robots: { index: false } };

// Phase 6 (0056, owner decision 18 Dec 2026): counts typed by chapter leaders wait here. They change the website total
// only once an admin approves them. Rejected counts stay in the community's history with the reason, never in the total.

const METHOD: Record<string, string> = { manual_check: "Checked on the platform", screenshot: "Screenshot attached", platform_insights: "Platform insights", other: "Other" };

export default async function Page({ searchParams }: { searchParams: Promise<{ done?: string; err?: string; n?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin"]);
  const { data, error } = await ctx.supabase.rpc("community_pending_counts");
  const rows = (data ?? []) as PendingCount[];
  const proof = new Map(await Promise.all(rows.filter((r) => r.evidence_path).map(async (r) =>
    [r.id, (await ctx.db.storage.from("private-docs").createSignedUrl(r.evidence_path!, 600)).data?.signedUrl ?? null] as const)));
  const n = Number(sp.n) || 0;

  return (
    <div className="space-y-4">
      <p><Link href="/admin/communities" className="font-semibold text-primary underline">← Social media communities</Link></p>
      <h1 className="text-2xl font-extrabold text-primary">Counts waiting for approval</h1>
      <p className="max-w-3xl text-muted">Chapter leaders type the counts for their own area. Each one waits here and goes into the <strong>Total FLAME PH Community Reach</strong> only when you approve it. Open the community to compare, then approve or reject. A rejected count stays in the community&apos;s history with your reason, but never counts.</p>
      {sp.done === "approved" && <Notice tone="ok">Approved {n} {n === 1 ? "count" : "counts"}. The homepage and Impact page update within a minute.</Notice>}
      {sp.done === "rejected" && <Notice tone="ok">Rejected {n} {n === 1 ? "count" : "counts"}. They stay in the history and are not in the total.</Notice>}
      {sp.err && <Notice tone="danger">{communityError(sp.err)}</Notice>}
      {error && <Notice tone="danger">{communityError(communityErrorKey(error.message))}</Notice>}

      {!error && rows.length === 0 ? <p className="card p-4 text-muted">Nothing is waiting. 🎉</p> : rows.length > 0 && (
        <form action={reviewCounts} className="space-y-3">
          {/* Pressing Enter in a reason box uses the first button of the form: this one, which changes nothing. */}
          <button name="act" value="noop" tabIndex={-1} aria-hidden="true" className="sr-only">Do nothing</button>
          <ul className="grid gap-2">
            {rows.map((r) => {
              const ch = countChange(r.count, r.current_count);
              const big = bigJump(r.count, r.current_count);
              return (
                <li key={r.id} data-pending={r.id} className={`card grid gap-3 p-3 sm:grid-cols-[auto_1fr_auto] sm:items-start ${big ? "border-warn" : ""}`}>
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold sm:pt-1">
                    <input type="checkbox" name="pick" value={r.id} className="h-5 w-5" /><span className="sm:sr-only">Select</span>
                  </label>
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold"><Link href={`/admin/communities/${r.community_id}`} className="break-words text-primary underline">{r.community_name}</Link></p>
                    <p className="text-xs text-muted">{kindLabel(r)}{r.chapter_name ? ` · Chapter: ${r.chapter_name}` : ""} · <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">open to check ↗</a></p>
                    <p className="font-display text-2xl font-extrabold">{r.approximate ? "~" : ""}{fmtCount(r.count)} <span className="text-sm font-semibold text-muted">{METRICS[r.metric]}</span></p>
                    <p className="text-sm">
                      Now in the total: <b>{r.current_count != null ? fmtCount(r.current_count) : "no count yet"}</b>
                      {ch && ch.diff !== 0 && <span className={`ml-2 font-semibold ${ch.diff > 0 ? "text-ok" : "text-danger"}`}>{ch.diff > 0 ? "▲" : "▼"} {fmtCount(Math.abs(ch.diff))}{ch.pct != null ? ` (${ch.diff > 0 ? "+" : ""}${ch.pct}%)` : ""}</span>}
                      {ch && ch.diff === 0 && <span className="ml-2 text-muted">no change</span>}
                    </p>
                    {big && <p className="text-sm font-semibold text-warn">Big jump. Please open the community and check before approving.</p>}
                    <p className="text-xs text-muted">Checked {manila(r.observed_at)} · sent {manila(r.created_at)}{r.entered_by_name ? ` by ${r.entered_by_name}` : ""} · {METHOD[r.method] ?? r.method}</p>
                    {proof.get(r.id) && <a href={proof.get(r.id)!} target="_blank" rel="noopener" className="text-sm font-semibold text-primary underline">View screenshot</a>}
                    {r.note && <p className="text-sm text-muted">Note: {r.note}</p>}
                    <label className="block text-xs font-semibold">Reason if you reject (optional, the leader sees it)
                      <input name={`note_${r.id}`} maxLength={300} className="input mt-1 w-full max-w-md" placeholder="e.g. the group shows 12,300 today" /></label>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:flex-col">
                    <button name="act" value={`approved:${r.id}`} className="btn btn-primary btn-sm min-h-11">Approve</button>
                    <button name="act" value={`rejected:${r.id}`} className="btn btn-outline btn-sm min-h-11">Reject</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="sticky bottom-20 z-10 flex flex-wrap gap-2 lg:bottom-4">
            <button name="act" value="approved" className="btn btn-primary min-h-11 shadow-lg">Approve ticked</button>
            <button name="act" value="rejected" className="btn btn-outline min-h-11 bg-white shadow-lg">Reject ticked</button>
          </div>
        </form>
      )}
    </div>
  );
}

