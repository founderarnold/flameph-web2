"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { isFresh, SITES, updateDay, whatsNewList, type UpdateSite, type WhatsNew as Note } from "@/lib/whats-new";

const FILTERS: (UpdateSite)[] = ["all", "flameph", "marketplaceph", "negosyodepot", "managerspizza"];
const SHORT: Record<UpdateSite, string> = { all: "All", flameph: "FLAMEPH.org", marketplaceph: "MarketplacePH", negosyodepot: "NegosyoDepot", managerspizza: "Manager's Pizza" };

/**
 * "What's new in FLAME PH" (owner, 22 Dec 2026), inside the Ecosystem Updates on the signed-in Home: one note at a time
 * about a new feature, version or change on the FLAME PH web apps, newest first, flipped with Next and Back like the
 * Negosyo Smarts tips. A site filter shows that site's notes plus the notes for every site. Works without JavaScript as
 * a plain card (the newest).
 */
export function WhatsNew({ notes, now }: { notes?: Note[]; now?: number }) {
  const all = useMemo(() => whatsNewList(notes), [notes]);
  const [site, setSite] = useState<UpdateSite>("all");
  const list = useMemo(() => (site === "all" ? all : all.filter((u) => u.site === site || u.site === "all")), [all, site]);
  const [pos, setPos] = useState(0);
  if (!list.length) return null;
  const i = ((pos % list.length) + list.length) % list.length;
  const u = list[i];
  const s = SITES[u.site];
  const fresh = isFresh(u.date, now);
  const freshCount = all.filter((x) => isFresh(x.date, now)).length;

  return (
    <div data-home-row="eco-new" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="home-eco-new-h" className="text-base font-extrabold">What&apos;s new in FLAME PH</h3>
        {freshCount > 0 && <span className="shrink-0 rounded-full bg-flame-strong px-2.5 py-0.5 text-xs font-bold text-white">{freshCount} new</span>}
      </div>
      <p className="-mt-2 text-sm text-muted">New features, versions and changes across the FLAME PH web apps</p>
      <div role="tablist" aria-label="Which site" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {FILTERS.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={site === f} onClick={() => { setSite(f); setPos(0); }}
            className={`min-h-12 shrink-0 rounded-full border px-4 text-sm font-semibold ${site === f ? "border-primary bg-primary text-white" : "border-line bg-card hover:border-primary"}`}>
            {SHORT[f]}
          </button>
        ))}
      </div>

      <article key={u.id} aria-live="polite" aria-labelledby="home-eco-new-h" data-update={u.id} className="relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-primary-soft via-card to-flame-soft p-4 shadow-sm sm:p-5">
        <p className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-primary">
          <span><span aria-hidden>{s.icon} </span>{s.label}{fresh && <span className="ml-2 rounded-full bg-flame-strong px-2 py-0.5 text-[11px] normal-case tracking-normal text-white">New</span>}</span>
          <span className="font-semibold normal-case tracking-normal text-muted">{updateDay(u.date)} · {i + 1} of {list.length}</span>
        </p>
        <h4 className="mt-2 text-lg font-extrabold leading-snug">{u.title}</h4>
        <p className="mt-2 text-[15px] leading-relaxed">{u.body}</p>
        {u.tryIt && <p className="mt-3 rounded-xl bg-card/80 p-3 text-sm"><strong>Try it:</strong> {u.tryIt}</p>}
        {u.external
          ? <a href={u.href} target="_blank" rel="noopener" className="mt-3 inline-flex min-h-12 items-center text-sm font-bold text-primary underline">{u.cta} ↗</a>
          : <Link href={u.href} prefetch={false} className="mt-3 inline-flex min-h-12 items-center text-sm font-bold text-primary underline">{u.cta} →</Link>}
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => setPos(i - 1)} className="btn btn-outline min-h-12 flex-1 text-sm" aria-label="Previous update">← Back</button>
          <button type="button" onClick={() => setPos(i + 1)} className="btn btn-primary min-h-12 flex-1 text-sm" aria-label="Next update">Next →</button>
        </div>
      </article>
    </div>
  );
}
