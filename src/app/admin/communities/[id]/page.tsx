import Link from "next/link";
import { notFound } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { CommunityCard } from "@/components/community/CommunityCard";
import { loadReachSummary } from "@/lib/communities-server";
import { METRICS, REVIEW, STATUSES, communityError, fmtCount, freshnessOf, manila, type AdminCommunity, type ReviewStatus } from "@/lib/communities";
import { CommunityForm } from "../CommunityForm";
import { recordCount, setCommunityStatus } from "../actions";

export const metadata = { title: "Community", robots: { index: false } };

const DONE: Record<string, string> = {
  added: "Community added as a hidden Draft. Next: enter today's count below, then make it Active.",
  saved: "Changes saved.",
  counted: "New count saved. The old one is kept in the history below, and the total is updated.",
  active: "Community is Active.", archived: "Community archived. Its history is kept.", draft: "Moved back to Draft (hidden).",
};

type Hist = { id: number; count: number; change: number | null; approximate: boolean; observed_at: string; verified_at: string; method: string; evidence_path: string | null; note: string | null; entered_by_name: string | null;
  /** 0056: approved / pending / rejected (missing before 0056 is applied = approved). */
  review_status?: ReviewStatus; reviewed_by_name?: string | null; review_note?: string | null };
const METHOD: Record<string, string> = { manual_check: "Checked on the platform", screenshot: "Screenshot attached", platform_insights: "Platform insights", other: "Other" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; err?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await adminContext(["super_admin", "admin"]);
  const [{ data: list }, { data: hist }, summary, { data: chapters }] = await Promise.all([
    ctx.supabase.rpc("community_admin_list"), ctx.supabase.rpc("community_history", { p_id: id }), loadReachSummary(),
    ctx.db.from("chapters").select("id, name").order("name"),
  ]);
  const c = ((list ?? []) as AdminCommunity[]).find((x) => x.id === id);
  if (!c) notFound();
  const history = (hist ?? []) as Hist[];
  const evidence = new Map(await Promise.all(history.filter((h) => h.evidence_path).map(async (h) =>
    [h.id, (await ctx.db.storage.from("private-docs").createSignedUrl(h.evidence_path!, 600)).data?.signedUrl ?? null] as const)));
  const fresh = summary?.fresh_days ?? 14, stale = summary?.stale_days ?? 45;
  const here = `/admin/communities/${c.id}`;
  const nowManila = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 16);

  return (
    <div className="space-y-5">
      <p><Link href="/admin/communities" className="font-semibold text-primary underline">← Social media communities</Link></p>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="break-words text-2xl font-extrabold text-primary">{c.name}</h1>
        <span className="chip">{STATUSES[c.status]}</span>
        {c.public_ok ? <span className="chip bg-ok-soft text-ok">Approved for public</span> : <span className="chip">Not public</span>}
      </div>
      {sp.done && DONE[sp.done] && <Notice tone="ok">{DONE[sp.done]}</Notice>}
      {sp.err && <Notice tone="danger">{communityError(sp.err)}</Notice>}
      {c.admin_note && <Notice tone="info">Admin note: {c.admin_note}</Notice>}
      {c.chapter_name && <p className="text-sm text-muted">Chapter: <b className="text-fg">{c.chapter_name}</b>. Its chapter leaders can enter counts; you approve them.</p>}
      {(c.pending_counts ?? 0) > 0 && <Notice tone="warn">{c.pending_counts} count(s) from a chapter leader {c.pending_counts === 1 ? "is" : "are"} waiting for approval. <Link href="/admin/communities/review" className="font-semibold underline">Review now</Link></Notice>}

      <div className="flex flex-wrap gap-2">
        <a href={c.url} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm min-h-11">Open the community to check its count ↗</a>
        {c.status !== "active" && <StatusButton id={c.id} status="active" back={here}>{c.status === "archived" ? "Restore (make Active)" : "Make Active"}</StatusButton>}
        {c.status === "active" && <StatusButton id={c.id} status="draft" back={here} outline>Move back to Draft</StatusButton>}
        {c.status !== "archived" && <StatusButton id={c.id} status="archived" back={here} outline>Archive</StatusButton>}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <section id="count" aria-labelledby="h-count" className="card scroll-mt-24 space-y-3 p-4">
          <h2 id="h-count" className="text-xl font-extrabold">Enter today&apos;s count</h2>
          <p className="text-sm text-muted">1. Open the community (button above). 2. Read the number of {METRICS[c.metric]}. 3. Type it here. If the platform only shows a rounded figure (like 12K), type 12000 and tick Approximate.</p>
          <p className="text-sm">Current: <b>{c.count != null ? `${c.approximate ? "about " : ""}${fmtCount(c.count)}` : "no count yet"}</b>{c.verified_at ? `, checked ${manila(c.verified_at)}` : ""}</p>
          {c.status === "archived" ? <Notice tone="info">Restore this community first to enter a new count.</Notice> : (
            <form action={recordCount} className="space-y-3">
              <input type="hidden" name="id" value={c.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-semibold">Number of {METRICS[c.metric]}
                  <input name="count" required inputMode="numeric" pattern="[0-9, ]{1,13}" autoComplete="off" className="input mt-1 w-full font-display text-xl" placeholder="e.g. 12,345" /></label>
                <label className="block text-sm font-semibold">When you checked (Manila time)
                  <input name="observed_at" type="datetime-local" defaultValue={nowManila} className="input mt-1 w-full" /></label>
              </div>
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="approximate" className="h-5 w-5" /><span>Approximate (the platform shows a rounded figure)</span></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-semibold">How it was checked
                  <select name="method" defaultValue="manual_check" className="input mt-1 w-full">
                    <option value="manual_check">Checked on the platform</option><option value="platform_insights">Platform insights / admin tools</option><option value="other">Other</option>
                  </select></label>
                <label className="block text-sm font-semibold">Screenshot as proof (optional, kept private)
                  <input name="evidence" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full text-sm" /></label>
              </div>
              <label className="block text-sm font-semibold">Note (optional, never public)
                <input name="note" maxLength={500} className="input mt-1 w-full" placeholder="e.g. removed spam accounts" /></label>
              <button className="btn btn-primary min-h-11">Save count</button>
            </form>
          )}
        </section>

        <section aria-labelledby="h-preview" className="space-y-2">
          <h2 id="h-preview" className="font-bold">Card preview</h2>
          <p className="text-xs text-muted">How the card will look on the homepage and Impact page (Phase 2). The buttons work here too.</p>
          <CommunityCard c={{ ...c, freshness: freshnessOf(c.verified_at, fresh, stale) }} />
        </section>
      </div>

      <section aria-labelledby="h-hist" className="space-y-2">
        <h2 id="h-hist" className="text-xl font-extrabold">Count history ({history.length})</h2>
        <p className="text-sm text-muted">Every count ever saved. Counts can&apos;t be edited or deleted; a wrong one is fixed by saving a new count. Counts from chapter leaders show &ldquo;Waiting for approval&rdquo; until an admin decides.</p>
        {history.length === 0 ? <p className="card p-4 text-muted">No counts yet.</p> : (
          <ul className="grid gap-2">
            {history.map((h) => (
              <li key={h.id} className="card flex flex-wrap items-baseline gap-x-4 gap-y-1 p-3 text-sm">
                <b className={`font-display text-lg ${h.review_status === "rejected" ? "line-through opacity-60" : ""}`}>{h.approximate ? "~" : ""}{fmtCount(h.count)}</b>
                {h.review_status && h.review_status !== "approved" && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${REVIEW[h.review_status].tone}`}>{REVIEW[h.review_status].label}</span>}
                {h.change != null && h.change !== 0 && <span className={`font-semibold ${h.change > 0 ? "text-ok" : "text-danger"}`}>{h.change > 0 ? "▲" : "▼"} {fmtCount(Math.abs(h.change))}</span>}
                <span className="text-muted">Checked {manila(h.observed_at)} · saved {manila(h.verified_at)}{h.entered_by_name ? ` by ${h.entered_by_name}` : ""}</span>
                <span className="text-muted">{METHOD[h.method] ?? h.method}</span>
                {evidence.get(h.id) && <a href={evidence.get(h.id)!} target="_blank" rel="noopener" className="font-semibold text-primary underline">View screenshot</a>}
                {h.note && <span className="w-full text-muted">Note: {h.note}</span>}
                {h.review_status === "rejected" && <span className="w-full text-danger">Not approved{h.reviewed_by_name ? ` by ${h.reviewed_by_name}` : ""}{h.review_note ? `: ${h.review_note}` : ""}. It is not in the total.</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-edit" className="space-y-2">
        <h2 id="h-edit" className="text-xl font-extrabold">Edit details</h2>
        <CommunityForm c={c} chapters={chapters ?? []} />
      </section>
    </div>
  );
}

function StatusButton({ id, status, back, outline, children }: { id: string; status: string; back: string; outline?: boolean; children: React.ReactNode }) {
  return (
    <form action={setCommunityStatus}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} /><input type="hidden" name="back" value={back} />
      <button className={`btn btn-sm min-h-11 ${outline ? "btn-outline" : "btn-primary"}`}>{children}</button>
    </form>
  );
}
