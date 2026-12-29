"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import type { Question } from "@/lib/real-estate-bootcamp";
import { useBootcampProgress } from "./BootcampProgress";
import { watchAgain } from "./LessonPlayer";

/** Easy questions after a lesson. Nobody is blocked by the score: the right answers are explained, then try or watch again. */
export function LessonQuiz({ slug, items, next }: { slug: string; items: Question[]; next: { href: string; label: string } }) {
  const [picked, setPicked] = useState<(number | null)[]>(() => items.map(() => null));
  const [checked, setChecked] = useState(false), [missing, setMissing] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  const { mark } = useBootcampProgress();
  const score = items.filter((q, i) => picked[i] === q.answer).length;
  const show = () => { top.current?.focus({ preventScroll: true }); top.current?.scrollIntoView({ block: "start" }); };
  const check = () => {
    if (picked.includes(null)) { setMissing(true); return; }
    setMissing(false); setChecked(true); mark(slug, true); show();
  };
  const again = () => { setPicked(items.map(() => null)); setChecked(false); setMissing(false); show(); };
  return (
    <section aria-labelledby="quiz" className="card mt-6 p-4 sm:p-5" data-lesson-quiz>
      <h2 id="quiz" ref={top} tabIndex={-1} className="scroll-mt-32 text-xl font-extrabold text-primary outline-none">Check what you learned</h2>
      {checked
        ? <p role="status" className="mt-2 rounded-xl bg-ok-soft p-3 text-lg font-bold text-ok" data-score>You got {score} of {items.length} right. {score === items.length ? "Great job!" : "Good try! See the right answers below, then watch the video again if you like."}</p>
        : <p className="mt-1 text-muted">{items.length} easy questions. Pick one answer for each. You can try as many times as you like.</p>}
      <ol className="mt-4 space-y-6">
        {items.map((q, i) => (
          <li key={q.en}>
            <fieldset disabled={checked}>
              <legend className="font-bold">{i + 1}. {q.en}<span lang="fil" className="mt-0.5 block font-normal text-muted">{q.tl}</span></legend>
              <div className="mt-2 grid gap-2">
                {q.options.map((o, n) => {
                  const right = checked && n === q.answer, wrong = checked && n === picked[i] && !right;
                  return (
                    <label key={o} className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 ${right ? "border-ok bg-ok-soft font-bold text-ok" : wrong ? "border-warn bg-warn-soft text-warn" : picked[i] === n ? "border-primary bg-bg-soft" : "border-line"} ${checked ? "" : "cursor-pointer"}`}>
                      <input type="radio" name={`${slug}-${i}`} checked={picked[i] === n} onChange={() => setPicked((p) => p.map((v, k) => (k === i ? n : v)))} className="size-5 shrink-0 accent-[var(--color-primary)]" />
                      <span>{o}{right && " ✓ Right answer"}{wrong && " (your answer)"}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {checked && <p className="mt-2">{q.why}</p>}
          </li>
        ))}
      </ol>
      {missing && <p role="alert" className="mt-4 rounded-xl bg-warn-soft p-3 font-semibold text-warn">Please answer every question first. Still open: {items.flatMap((_, i) => (picked[i] === null ? [i + 1] : [])).join(", ")}</p>}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {checked ? <button type="button" onClick={again} className="btn btn-outline min-h-12">Try the questions again</button>
          : <button type="button" onClick={check} className="btn btn-primary min-h-12">Check my answers</button>}
        <button type="button" onClick={watchAgain} className="btn btn-outline min-h-12">Watch the video again</button>
        {checked && <Link href={next.href} className="btn btn-flame min-h-12">{next.label}</Link>}
      </div>
    </section>
  );
}
