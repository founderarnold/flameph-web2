import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { METRICS, STATUSES, communityError, communityErrorKey, fmtCount, kindLabel, manila, type AreaCommunity } from "@/lib/communities";
import { areaChapters } from "./chapters";
import { recordAreaCounts } from "./actions";

export const metadata = { title: "My area's communities", robots: { index: false } };

// Community Reach Phase 6 (0056; owner decisions 18 Dec 2026): chapter leaders manage their own chapter's groups and pages.
// They type new counts here (they wait for an admin's approval before the website total changes) and add hidden drafts.

export default async function Page({ searchParams }: { searchParams: Promise<{ done?: string; err?: string; n?: string; bad?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const [{ data, error }, chapters] = await Promise.all([ctx.supabase.rpc("community_area_list"), areaChapters(ctx)]);
  const list = (data ?? []) as AreaCommunity[];
  const byChapter = [...new Set(list.map((c) => c.chapter_name))].map((name) => ({ name, items: list.filter((c) => c.chapter_name === name) }));
  const n = Number(sp.n) || 0;
  const noChapter = !ctx.isAdmin && ctx.chapterIds.length === 0;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-primary">My area&apos;s communities</h1>
      <p className="max-w-3xl text-muted">The official groups and pages of {chapters.length === 1 ? <strong>{chapters[0].name}</strong> : "your chapter"}. Open each one (↗), read its number of members or followers, and type it in the box. Your counts go to an admin for approval first, then they&apos;re added to the <strong>Total FLAME PH Community Reach</strong> on the website.</p>
      {ctx.isAdmin && <Notice tone="info">You&apos;re an admin, so you see every community that has a chapter, and your counts are approved at once. Chapter leaders see only their own chapter here. To set a community&apos;s chapter, open it in <Link href="/admin/communities" className="underline">Social media communities</Link>.</Notice>}
      {sp.done === "counted" && <Notice tone="ok">Sent {n || "your"} {n === 1 ? "count" : "counts"} for approval. Thank you! An admin will check {n === 1 ? "it" : "them"} soon; the website total changes once approved.</Notice>}
      {sp.done === "counted_admin" && <Notice tone="ok">Saved {n || "the"} {n === 1 ? "count" : "counts"} (approved at once because you&apos;re an admin).</Notice>}
      {sp.err && <Notice tone="danger">{communityError(sp.err)}</Notice>}
      {error && <Notice tone="danger">{communityError(communityErrorKey(error.message))}</Notice>}
      {noChapter && <Notice tone="warn">Your account doesn&apos;t have a chapter yet. Please ask an admin to set your chapter in Admin &gt; Members.</Notice>}

      {chapters.length > 0 && <p><Link href="/admin/communities/area/new" className="btn btn-primary btn-sm min-h-11">+ Add a community for my area</Link></p>}

      {!error && list.length === 0 && !noChapter && <p className="card p-4 text-muted">No communities for your chapter yet. Add one with the button above, or ask an admin to link an existing group or page to your chapter.</p>}

      {list.length > 0 && (
        <form action={recordAreaCounts} className="space-y-4">
          {byChapter.map(({ name, items }) => (
            <section key={name} aria-label={name} className="space-y-2">
              {byChapter.length > 1 && <h2 className="text-lg font-extrabold">{name}</h2>}
              <ul className="grid gap-2">
                {items.map((c) => (
                  <li key={c.id} id={`c-${c.id}`} data-area={c.id} className={`card grid scroll-mt-24 gap-2 p-3 sm:grid-cols-[1fr_auto] sm:items-center ${sp.bad === c.id ? "border-danger" : ""}`}>
                    <input type="hidden" name="id" value={c.id} />
                    <div className="min-w-0">
                      <p className="font-bold"><Link href={`/admin/communities/area/${c.id}`} className="break-words underline">{c.name}</Link>{" "}
                        {c.status === "draft" ? <span className="chip text-xs">{STATUSES.draft}</span> : c.public_ok ? <span className="chip bg-ok-soft text-xs text-ok">On the website</span> : <span className="chip text-xs">Not on the website yet</span>}</p>
                      <p className="text-xs text-muted">{kindLabel(c)} · <a href={c.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">open ↗</a></p>
                      <p className="mt-1 text-xs text-muted">In the total: <b className="text-fg">{c.count != null ? `${c.approximate ? "~" : ""}${fmtCount(c.count)}` : "no count yet"}</b>{c.verified_at ? ` · ${manila(c.verified_at, false)}` : ""}</p>
                      {c.pending_count != null && <p className="mt-1 text-xs font-semibold text-warn">Waiting for approval: {fmtCount(c.pending_count)} (sent {manila(c.pending_at, false)})</p>}
                      {c.last_rejected_at && (!c.verified_at || c.last_rejected_at > c.verified_at) && <p className="mt-1 text-xs font-semibold text-danger">Your last count wasn&apos;t approved. <Link href={`/admin/communities/area/${c.id}#history`} className="underline">See why</Link></p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="text-sm font-semibold">New {METRICS[c.metric]}
                        <input name={`count_${c.id}`} inputMode="numeric" pattern="[0-9, ]{1,13}" autoComplete="off" aria-invalid={sp.bad === c.id || undefined} className="input mt-1 block w-40 font-display text-lg" /></label>
                      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name={`approx_${c.id}`} className="h-5 w-5" />Approximate</label>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className="sticky bottom-20 z-10 lg:bottom-4"><button className="btn btn-primary min-h-11 w-full shadow-lg sm:w-auto">{ctx.isAdmin ? "Save counts" : "Send counts for approval"}</button></div>
          <p className="text-xs text-muted">To attach a screenshot as proof, open the community and use &ldquo;Enter today&apos;s count&rdquo; there.</p>
        </form>
      )}
    </div>
  );
}
