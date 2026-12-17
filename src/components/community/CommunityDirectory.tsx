"use client";
import { useMemo, useState, type ReactNode } from "react";
import { fmtCount } from "@/lib/communities";
import { FILTER_FROM, SORTS, areaOf, pick, typeKey, typeLabel, type DirectoryItem as Item, type Sort } from "@/lib/community-directory";

// Community Reach, Phase 4 (owner GO 17 Dec 2026): search, filters and sorting for the full community list on /impact.
// The cards themselves are drawn on the server (CommunityCard) and passed in by id; this part only chooses which ones to
// show and in what order, in the browser, so nothing extra is loaded. Below FILTER_FROM communities the plain list is shown.

export function CommunityDirectory({ items, cards }: { items: Item[]; cards: Record<string, ReactNode> }) {
  const [text, setText] = useState("");
  const [type, setType] = useState("");
  const [area, setArea] = useState("");
  const [sort, setSort] = useState<Sort>("featured");
  const types = useMemo(() => {
    const m = new Map<string, { label: string; n: number }>();
    for (const c of items) { const k = typeKey(c); m.set(k, { label: typeLabel(c), n: (m.get(k)?.n ?? 0) + 1 }); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [items]);
  const areas = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of items) m.set(areaOf(c), (m.get(areaOf(c)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items]);
  const shown = useMemo(() => pick(items, { text, type, area, sort }), [items, text, type, area, sort]);
  const grid = (list: Item[]) => (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((c) => <li key={c.id} className="min-w-0">{cards[c.id]}</li>)}
    </ul>
  );
  if (items.length < FILTER_FROM) return grid(items);
  const busy = Boolean(text || type || area || sort !== "featured");
  const field = "min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm";
  return (
    <div data-community-directory>
      <form role="search" aria-label="Find a community" className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()}>
        <label className="text-sm font-semibold">Search
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, topic or place" className={`mt-1 ${field}`} />
        </label>
        <label className="text-sm font-semibold">Type
          <select value={type} onChange={(e) => setType(e.target.value)} className={`mt-1 ${field}`}>
            <option value="">All types ({fmtCount(items.length)})</option>
            {types.map(([k, v]) => <option key={k} value={k}>{v.label} ({fmtCount(v.n)})</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Area
          <select value={area} onChange={(e) => setArea(e.target.value)} className={`mt-1 ${field}`}>
            <option value="">All areas</option>
            {areas.map(([a, n]) => <option key={a} value={a}>{a} ({fmtCount(n)})</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`mt-1 ${field}`}>
            {(Object.keys(SORTS) as Sort[]).map((k) => <option key={k} value={k}>{SORTS[k]}</option>)}
          </select>
        </label>
      </form>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-muted">
        <p role="status" aria-live="polite">Showing {fmtCount(shown.length)} of {fmtCount(items.length)} communities</p>
        {busy && <button type="button" className="min-h-11 font-semibold text-primary underline" onClick={() => { setText(""); setType(""); setArea(""); setSort("featured"); }}>Clear search and filters</button>}
      </div>
      {shown.length ? grid(shown) : <p className="card p-5 text-muted">No community matches. Try another word, or clear the filters.</p>}
    </div>
  );
}
