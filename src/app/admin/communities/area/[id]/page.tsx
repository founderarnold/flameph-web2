import Link from "next/link";
import { notFound } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { CommunityCard } from "@/components/community/CommunityCard";
import { METRICS, REVIEW, STATUSES, communityError, fmtCount, freshnessOf, manila, type AreaCommunity, type ReviewStatus } from "@/lib/communities";
import { AreaForm } from "../AreaForm";
import { areaChapters } from "../chapters";
import { recordAreaCount } from "../actions";

export const metadata = { title: "My area's community", robots: { index: false } };

const DONE: Record<string, string> = {
  added: "Community added as a hidden draft. Next: enter today's count below. An admin will check it and show it on the website.",
  saved: "Changes saved.",
  counted: "Count sent for approval. Thank you! The website total changes once an admin approves it.",
  counted_admin: "Count saved (approved at once because you're an admin).",
};

type Hist = { id: number; count: number; change: number | null; approximate: boolean; observed_at: string; verified_at: string; note: string | null;
  entered_by_name: string | null; review_status: ReviewStatus; reviewed_by_name: string | null; review_note: string | null };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; err?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const [{ data: list }, { data: hist }, chapters] = await Promise.all([
    ctx.supabase.rpc("community_area_list"), ctx.supabase.rpc("community_history", { p_id: id }), areaChapters(ctx),
  ]);
  // Only communities in this person's area (the database decides); anything else is "not found".
  const c = ((list ?? []) as AreaCommunity[]).find((x) => x.id === id);
  if (!c) notFound();
  const history = (hist ?? []) as Hist[];
  const nowManila = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 16);

  return (
    <div className="space-y-5">
      <p><Link href="/admin/communities/area" className="font-semibold text-primary underline">← My area&apos;s communities</Link></p>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="break-words text-2xl font-extrabold text-primary">{c.name}</h1>
        <span className="chip">{STATUSES[c.status]}</span>
        {c.public_ok && c.status === "active" ? <span className="chip bg-ok-soft text-ok">On the website</span> : <span className="chip">Not on the website yet</span>}
      </div>
      <p className="text-sm text-muted">Chapter: <b className="text-fg">{c.chapter_name}</b></p>
      {sp.done && DONE[sp.done] && <Notice tone="ok">{DONE[sp.done]}</Notice>}
      {sp.err && <Notice tone="danger">{communityError(sp.err)}</Notice>}
      {c.pending_count != null && <Notice tone="warn">Waiting for approval: {fmtCount(c.pending_count)} {METRICS[c.metric]}, sent {manila(c.pending_at)}.</Notice>}

      <p><a href={c.url} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm min-h-11">Open the community to check its count ↗</a></p>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <section id="count" aria-labelledby="h-count" className="card scroll-mt-24 space-y-3 p-4">
          <h2 id="h-count" className="text-xl font-extrabold">Enter today&apos;s count</h2>
          <p className="text-sm text-muted">1. Open the community (button above). 2. Read the number of {METRICS[c.metric]}. 3. Type it here. A screenshot helps the admin approve it faster.</p>
          <p className="text-sm">In the total now: <b>{c.count != null ? `${c.approximate ? "about " : ""}${fmtCount(c.count)}` : "no count yet"}</b>{c.verified_at ? `, checked ${manila(c.verified_at)}` : ""}</p>
          <form action={recordAreaCount} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">Number of {METRICS[c.metric]}
                <input name="count" required inputMode="numeric" pattern="[0-9, ]{1,13}" autoComplete="off" className="input mt-1 w-full font-display text-xl" placeholder="e.g. 12,345" /></label>
              <label className="block text-sm font-semibold">When you checked (Manila time)
                <input name="observed_at" type="datetime-local" defaultValue={nowManila} className="input mt-1 w-full" /></label>
            </div>
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="approximate" className="h-5 w-5" /><span>Approximate (the platform shows a rounded figure like 12K)</span></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">How it was checked
                <select name="method" defaultValue="manual_check" className="input mt-1 w-full">
                  <option value="manual_check">Checked on the platform</option><option value="platform_insights">Platform insights / admin tools</option><option value="other">Other</option>
                </select></label>
              <label className="block text-sm font-semibold">Screenshot as proof (optional, kept private)
                <input name="evidence" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full text-sm" /></label>
            </div>
            <label className="block text-sm font-semibold">Note for the admin (optional)
              <input name="note" maxLength={500} className="input mt-1 w-full" /></label>
            <button className="btn btn-primary min-h-11">{ctx.isAdmin ? "Save count" : "Send for approval"}</button>
          </form>
        </section>

        <section aria-labelledby="h-preview" className="space-y-2">
          <h2 id="h-preview" className="font-bold">Card preview</h2>
          <p className="text-xs text-muted">How the card looks on the website once an admin shows it.</p>
          <CommunityCard c={{ ...c, freshness: freshnessOf(c.verified_at) }} />
        </section>
      </div>

      <section id="history" aria-labelledby="h-hist" className="scroll-mt-24 space-y-2">
        <h2 id="h-hist" className="text-xl font-extrabold">Count history ({history.length})</h2>
        {history.length === 0 ? <p className="card p-4 text-muted">No counts yet.</p> : (
          <ul className="grid gap-2">
            {history.map((h) => (
              <li key={h.id} className="card flex flex-wrap items-baseline gap-x-4 gap-y-1 p-3 text-sm">
                <b className={`font-display text-lg ${h.review_status === "rejected" ? "line-through opacity-60" : ""}`}>{h.approximate ? "~" : ""}{fmtCount(h.count)}</b>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${REVIEW[h.review_status]?.tone ?? ""}`}>{REVIEW[h.review_status]?.label ?? h.review_status}</span>
                {h.change != null && h.change !== 0 && <span className={`font-semibold ${h.change > 0 ? "text-ok" : "text-danger"}`}>{h.change > 0 ? "▲" : "▼"} {fmtCount(Math.abs(h.change))}</span>}
                <span className="text-muted">Checked {manila(h.observed_at)}{h.entered_by_name ? ` by ${h.entered_by_name}` : ""}</span>
                {h.review_status === "rejected" && <span className="w-full text-danger">Not approved{h.review_note ? `: ${h.review_note}` : ""}. Please check the number again and send a new count.</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-edit" className="space-y-2">
        <h2 id="h-edit" className="text-xl font-extrabold">Details</h2>
        {c.status === "draft"
          ? <AreaForm c={c} chapters={chapters.length ? chapters : [{ id: c.chapter_id, name: c.chapter_name }]} />
          : <p className="card p-4 text-sm text-muted">This community is Active, so its name, link and description are changed by an admin. Ask an admin if something needs fixing.</p>}
      </section>
    </div>
  );
}
