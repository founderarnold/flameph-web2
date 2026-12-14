"use client";
import { useMemo, useState } from "react";
import { BIZ_TIPS, TIP_KINDS, tipOfTheDay, type TipKind } from "@/lib/biz-tips";

const FILTERS: (TipKind | "all")[] = ["all", "tip", "trivia", "lesson", "practice", "ph"];
const SHORT: Record<TipKind | "all", string> = { all: "All", tip: "Tips", trivia: "Trivia", lesson: "Global brands", practice: "Best practices", ph: "PH rules" };

/**
 * Negosyo Smarts on the signed-in Home: one card at a time from tips, trivia (tap to see the answer), lessons from global
 * brands, best practices and PH business rules. Starts on today's card; Next and Back flip through. Works without
 * JavaScript as a plain card (today's), and every card says where the idea comes from.
 */
export function BizTips({ start }: { start?: number }) {
  const [kind, setKind] = useState<TipKind | "all">("all");
  const list = useMemo(() => (kind === "all" ? BIZ_TIPS : BIZ_TIPS.filter((t) => t.kind === kind)), [kind]);
  const [pos, setPos] = useState(() => start ?? tipOfTheDay());
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const i = ((pos % list.length) + list.length) % list.length;
  const t = list[i];
  const k = TIP_KINDS[t.kind];
  const open = t.kind !== "trivia" || revealed.has(t.id);
  const go = (d: number) => setPos(i + d);

  return (
    <section aria-labelledby="home-tips-h" data-home="tips" className="space-y-3">
      <div>
        <h2 id="home-tips-h" className="text-lg font-bold">Negosyo Smarts</h2>
        <p className="text-sm text-muted">Tips, trivia, lessons from top global brands and best practices</p>
      </div>
      <div role="tablist" aria-label="Kind of card" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {FILTERS.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={kind === f} onClick={() => { setKind(f); setPos(0); }}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${kind === f ? "border-flame-strong bg-flame-strong text-white" : "border-line bg-card hover:border-flame-strong"}`}>
            {SHORT[f]}
          </button>
        ))}
      </div>

      <article key={t.id} aria-live="polite" className="relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-flame-soft via-card to-primary-soft p-4 shadow-sm sm:p-5">
        <span aria-hidden className="pointer-events-none absolute -right-6 -top-6 text-8xl opacity-10">{k.icon}</span>
        <p className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-flame-strong">
          <span><span aria-hidden>{k.icon} </span>{k.label}</span>
          <span className="font-semibold normal-case tracking-normal text-muted">{i + 1} of {list.length}</span>
        </p>
        <h3 className="mt-2 text-lg font-extrabold leading-snug">{t.title}</h3>
        {t.question && <p className="mt-2 font-semibold">{t.question}</p>}
        {open ? (
          <>
            <p className="mt-2 text-[15px] leading-relaxed">{t.body}</p>
            {t.tryThis && <p className="mt-3 rounded-xl bg-card/80 p-3 text-sm"><strong>Try this week:</strong> {t.tryThis}</p>}
            <p className="mt-3 text-xs text-muted">
              Source: {t.sourceUrl ? <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{t.source}</a> : t.source}
            </p>
          </>
        ) : (
          <button type="button" onClick={() => setRevealed((s) => new Set(s).add(t.id))} className="btn btn-flame mt-3 min-h-11 px-4 text-sm">
            Show the answer
          </button>
        )}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => go(-1)} className="btn btn-outline min-h-11 flex-1 text-sm" aria-label="Previous card">← Back</button>
          <button type="button" onClick={() => go(1)} className="btn btn-primary min-h-11 flex-1 text-sm" aria-label="Next card">Next →</button>
        </div>
      </article>
    </section>
  );
}
