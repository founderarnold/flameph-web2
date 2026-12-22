import Link from "next/link";
import type { CompletionStep } from "@/lib/profile-completion";
import type { TaskRow } from "@/lib/home-progress";


function Row({ t }: { t: TaskRow }) {
  return (
    <li>
      <Link href={t.href} prefetch={false} data-task={t.key} data-done={t.done ? "1" : undefined}
        className="flex min-h-14 items-center gap-3 py-2.5 hover:bg-bg-soft focus-visible:outline-2 focus-visible:outline-primary">
        <span aria-hidden className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-extrabold ${t.done ? "bg-ok-soft text-ok" : "bg-flame-soft text-flame-strong"}`}>{t.done ? "✓" : "+"}</span>
        <span className="min-w-0 flex-1">
          <span className={`block font-semibold leading-snug ${t.done ? "text-muted line-through decoration-1" : ""}`}>{t.label}</span>
          <span className="block text-[13px] leading-snug text-muted">{t.help}{t.note ? ` · ${t.note}` : ""}</span>
        </span>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[13px] font-extrabold tabular-nums ${t.done ? "bg-ok-soft text-ok" : "bg-flame-soft text-flame-strong"}`}>
          {t.done ? "Done" : `+${t.points}`}<span className="sr-only"> points</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * "Level up" on the signed-in Home (owner, 22 Dec 2026): the setup steps the member skipped (with the profile meter that
 * used to sit lower down), then the actions that pay points, with today's count, so every visit shows what to do next.
 */
export function LevelUp({ next, left, doneToday, dailyCount, tasks, meter }: {
  next: string | null; left: number; doneToday: number; dailyCount: number; tasks: TaskRow[];
  meter: { percent: number; done: number; total: number; complete: boolean; next: CompletionStep[] };
}) {
  // Fewer rows while setup steps are showing, so the card stays short on phones.
  const shown = meter.complete ? 5 : 3;
  const first = tasks.slice(0, shown), rest = tasks.slice(shown);
  return (
    <section aria-labelledby="home-levelup-h" data-home="level-up" className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="home-levelup-h" className="text-lg font-extrabold">Level up{next ? ` to ${next}` : ""}</h2>
        {left > 0 && <span className="text-sm font-bold text-flame-strong" data-points-left>Up to +{left} points left today</span>}
      </div>
      <p className="text-sm text-muted">{doneToday} of {dailyCount} daily tasks done today. Every point counts on all four FLAME PH sites.</p>

      {!meter.complete && (
        <div className="mt-3 rounded-xl border border-warn/40 bg-warn-soft p-3" data-feed="completion">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="feed-meter" className="font-bold">Finish your setup</h3>
            <span className="text-sm font-semibold">{meter.percent}% · {meter.done} of {meter.total}</span>
          </div>
          <div role="progressbar" aria-label="Profile completion" aria-valuenow={meter.percent} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2 overflow-hidden rounded-full bg-white">
            <div className="h-full rounded-full bg-flame" style={{ width: `${Math.max(4, meter.percent)}%` }} />
          </div>
          <p className="mt-2 text-[13px] font-semibold">You skipped these. Finish them to reach {next ?? "the next level"} sooner:</p>
          <ul className="mt-1 divide-y divide-warn/25">
            {meter.next.slice(0, 3).map((x) => (
              <li key={x.key}>
                <Link href={x.href} prefetch={false} className="flex min-h-11 items-center justify-between gap-3 py-2">
                  <span className="min-w-0"><span className="block font-semibold leading-snug">{x.label}</span><span className="block text-[13px] leading-snug text-muted">{x.help}</span></span>
                  <span aria-hidden className="shrink-0 font-bold text-primary">→</span>
                </Link>
              </li>
            ))}
          </ul>
          {meter.next.length > 3 && <p className="mt-1 text-[13px] text-muted">{meter.next.length - 3} more after these.</p>}
        </div>
      )}

      <ul className="mt-2 divide-y divide-line" aria-label="Ways to earn points">
        {first.map((t) => <Row key={t.key} t={t} />)}
      </ul>
      {rest.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between border-t border-line pt-2 text-sm font-bold text-primary">
            <span><span className="group-open:hidden">See {rest.length} more ways to earn</span><span className="hidden group-open:inline">Fewer</span></span>
            <span aria-hidden className="transition group-open:rotate-180">⌄</span>
          </summary>
          <ul className="divide-y divide-line">{rest.map((t) => <Row key={t.key} t={t} />)}</ul>
        </details>
      )}
      <Link href="/account/rewards#points-tips" prefetch={false} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">How points and levels work</Link>
    </section>
  );
}
