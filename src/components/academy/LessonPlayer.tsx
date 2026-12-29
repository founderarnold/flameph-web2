"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useBootcampProgress } from "./BootcampProgress";

const CAPTIONS = [["fil", "Filipino"], ["en", "English"], ["off", "Off"]] as const;
type Lang = (typeof CAPTIONS)[number][0];

/** The lesson video with captions a phone user can switch by one tap, then "done" and the next lesson. */
export function LessonPlayer({ slug, src, title, next }: { slug: string; src: string; title: string; next: { href: string; label: string } }) {
  const video = useRef<HTMLVideoElement>(null);
  const [lang, setLang] = useState<Lang>("fil"), [broken, setBroken] = useState(false);
  const { done, mark } = useBootcampProgress();
  const isDone = done?.includes(slug) ?? false;
  useEffect(() => {
    for (const t of Array.from(video.current?.textTracks ?? [])) t.mode = t.language === lang ? "showing" : "disabled";
  }, [lang]);
  return (
    <div>
      <video ref={video} controls playsInline preload="metadata" poster={`${src}.webp`} aria-label={`Video: ${title}`} onEnded={() => mark(slug, true)} onError={() => setBroken(true)}
        className="aspect-video w-full rounded-2xl border border-line bg-bg-soft" data-lesson-video>
        <source src={`${src}.mp4`} type="video/mp4" onError={() => setBroken(true)} />
        <track kind="captions" srcLang="fil" label="Filipino" src={`${src}.fil.vtt`} default />
        <track kind="captions" srcLang="en" label="English" src={`${src}.en.vtt`} />
      </video>
      {broken && <p role="alert" className="mt-2 rounded-xl bg-warn-soft p-3 font-semibold text-warn">The video did not load. Check your connection and open this page again. You can also read the whole lesson below.</p>}
      <div role="group" aria-label="Captions" className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">Captions</span>
        {CAPTIONS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={lang === key} onClick={() => setLang(key)}
            className={`min-h-11 rounded-full border px-4 text-sm font-bold ${lang === key ? "border-primary bg-primary text-primary-fg" : "border-line text-primary"}`}>{label}</button>
        ))}
      </div>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <button type="button" aria-pressed={isDone} onClick={() => mark(slug, !isDone)} className={`btn min-h-12 ${isDone ? "btn-outline border-ok text-ok" : "btn-primary"}`}>{isDone ? "✓ Lesson done" : "Mark this lesson done"}</button>
        <Link href={next.href} className={`btn min-h-12 ${isDone ? "btn-flame" : "btn-outline"}`}>{next.label}</Link>
      </div>
    </div>
  );
}
