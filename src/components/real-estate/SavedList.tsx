"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { PROPERTIES_PATH } from "@/lib/properties";
import { COMPARE_MAX, SAVED_PATH, compareHref } from "@/lib/property-saved";
import { toggleSaved, useSaved } from "./useSaved";

/** The properties saved on this device. Tick two or three to see them side by side. `live`: the cards, made by the server. */
export function SavedList({ live, asked }: { asked: string[] | null; live: { code: string; title: string; card: ReactNode }[] }) {
  const saved = useSaved();
  const [picked, setPicked] = useState<string[]>([]);
  const router = useRouter();
  const need = Boolean(saved?.length && !saved.every((c) => asked?.includes(c)));
  useEffect(() => { if (need && saved) router.replace(`${SAVED_PATH}?p=${saved.join(",")}`, { scroll: false }); }, [need, saved, router]);
  if (!saved || need) return <p className="text-muted" role="status">Loading your saved properties…</p>;
  const list = saved.flatMap((c) => live.find((p) => p.code === c) ?? []), gone = saved.filter((c) => !live.some((p) => p.code === c));
  const chosen = picked.filter((c) => list.some((p) => p.code === c)), full = chosen.length >= COMPARE_MAX;
  return (
    <>
      {gone.length > 0 && (
        <div className="mb-5 rounded-2xl bg-warn-soft p-4" data-saved-gone><p><b>{gone.join(", ")}</b> {gone.length === 1 ? "is" : "are"} no longer available.</p>
          <button type="button" onClick={() => gone.forEach(toggleSaved)} className="min-h-11 font-bold text-primary underline">Remove from my list</button></div>
      )}
      {list.length === 0 ? (
        <div className="card mx-auto max-w-2xl p-6 text-center" data-no-saved><h2 className="text-2xl font-extrabold text-primary">Nothing saved yet</h2>
          <p className="mt-2 text-muted">Tap the heart on a property to keep it here.</p><Link href={PROPERTIES_PATH} className="btn btn-primary mt-4 min-h-12 w-full sm:w-auto">See the properties</Link></div>
      ) : (
        <>
          {list.length > 1 && <p className="mb-3">Tick 2 or {COMPARE_MAX} properties to see them side by side.</p>}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p) => (
              <li key={p.code} className="flex flex-col"><div className="flex-1">{p.card}</div>
                {list.length > 1 && <label className="flex min-h-12 items-center gap-3 px-1 font-semibold"><input type="checkbox" className="h-6 w-6" checked={chosen.includes(p.code)} disabled={full && !chosen.includes(p.code)} data-compare={p.code}
                  onChange={(e) => setPicked(e.target.checked ? [...chosen, p.code] : chosen.filter((c) => c !== p.code))} />Compare<span className="sr-only"> {p.title}</span></label>}</li>
            ))}
          </ul>
          {chosen.length > 1 && <div className="sticky bottom-[var(--bottom-bar)] z-20 -mx-4 mt-4 border-t border-line bg-bg/95 px-4 py-2 backdrop-blur sm:mx-0"><Link href={compareHref(chosen)} className="btn btn-primary min-h-12 w-full sm:w-auto" data-compare-go>Compare {chosen.length} properties</Link></div>}
        </>
      )}
      <p className="mt-6 text-sm text-muted">Your list is kept only on this device. It is cleared if you clear your browser, and FLAME PH cannot see it.</p>
    </>
  );
}
