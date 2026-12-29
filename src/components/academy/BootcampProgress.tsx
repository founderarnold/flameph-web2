"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { finishBootcamp } from "@/app/academy/real-estate-bootcamp/actions";
import { PROGRESS_KEY, SLUGS, lessonPath, nextLesson, readProgress } from "@/lib/real-estate-bootcamp";

const CHANGED = "flameph:bootcamp-progress";
const load = () => { try { return readProgress(localStorage.getItem(PROGRESS_KEY)); } catch { return []; } };

/** Watched lessons, kept on this device. `done` is null until the page has read them. */
export function useBootcampProgress() {
  const [done, setDone] = useState<string[] | null>(null);
  useEffect(() => {
    const read = () => setDone(load());
    read();
    window.addEventListener(CHANGED, read); window.addEventListener("storage", read);
    return () => { window.removeEventListener(CHANGED, read); window.removeEventListener("storage", read); };
  }, []);
  const mark = useCallback((slug: string, on: boolean) => {
    const now = load().filter((s) => s !== slug);
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(on ? [...now, slug] : now)); } catch { /* private window: works until the page closes */ }
    setDone(readProgress(JSON.stringify(on ? [...now, slug] : now)));
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return { done, mark };
}

function FinishButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="btn btn-primary min-h-12 w-full sm:w-auto">{pending ? "Saving…" : "Save as finished in my account"}</button>;
}

/** The bar and the one next step: start, continue, or save the finished bootcamp. */
export function BootcampNextStep({ finished }: { finished: boolean }) {
  const { done } = useBootcampProgress();
  const n = done?.length ?? 0, next = nextLesson(done ?? []);
  if (finished) return <p role="status" className="card border-2 border-ok p-4 font-bold text-ok">✓ You finished the bootcamp. It is saved in your account. You can watch any lesson again.</p>;
  return (
    <div className="card p-4 sm:p-5" data-bootcamp-next>
      <p className="font-bold">{n} of {SLUGS.length} lessons done</p>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={n} aria-valuemin={0} aria-valuemax={SLUGS.length} aria-label="Lessons done">
        <div className="h-full rounded-full bg-ok" style={{ width: `${(n / SLUGS.length) * 100}%` }} />
      </div>
      <div className="mt-4">
        {next ? <Link href={lessonPath(next)} className="btn btn-flame min-h-12 w-full sm:w-auto">{n ? `Continue: Lesson ${SLUGS.indexOf(next) + 1}` : "Start Lesson 1"}</Link>
          : <form action={finishBootcamp}><FinishButton /></form>}
      </div>
      <p className="mt-2 text-sm text-muted">{next ? "Your lessons are remembered on this phone or computer." : "You watched all the lessons. Sign in if asked, so your account remembers it."}</p>
    </div>
  );
}

/** The green mark on a lesson card. */
export function LessonMark({ slug, finished }: { slug: string; finished: boolean }) {
  const { done } = useBootcampProgress();
  return finished || done?.includes(slug) ? <span className="rounded-full bg-ok-soft px-2.5 py-0.5 text-sm font-bold text-ok">✓ Done</span> : null;
}

/** What a lesson card offers: the first watch, or watching it again. */
export function WatchLabel({ slug, finished }: { slug: string; finished: boolean }) {
  const { done } = useBootcampProgress();
  return <span className="font-bold text-primary underline">{finished || done?.includes(slug) ? "Watch again" : "Watch"}</span>;
}
