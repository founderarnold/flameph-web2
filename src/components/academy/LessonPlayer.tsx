"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useBootcampProgress } from "./BootcampProgress";

const CAPTIONS = [["fil", "Filipino"], ["en", "English"], ["off", "Off"]] as const;
type Lang = (typeof CAPTIONS)[number][0];
const WATCH = "flameph:watch-lesson-again";
/** Any "Watch again" button on the page: goes back up to the video and plays it from the start. */
export const watchAgain = () => window.dispatchEvent(new Event(WATCH));

/** The lesson video with captions a phone user can switch by one tap, then "done" and the next lesson. */
export function LessonPlayer({ slug, src, title, youtube, next }: { slug: string; src: string; title: string; youtube?: string; next: { href: string; label: string } }) {
  const box = useRef<HTMLDivElement>(null), video = useRef<HTMLVideoElement>(null);
  const [plays, setPlays] = useState(0);
  const [lang, setLang] = useState<Lang>("fil"), [broken, setBroken] = useState(false);
  const { done, mark } = useBootcampProgress();
  const isDone = done?.includes(slug) ?? false;
  useEffect(() => {
    for (const t of Array.from(video.current?.textTracks ?? [])) t.mode = t.language === lang ? "showing" : "disabled";
  }, [lang]);
  useEffect(() => {
    const again = () => {
      box.current?.scrollIntoView({ block: "start" });
      if (video.current) { video.current.currentTime = 0; void video.current.play().catch(() => { /* the phone wants a tap on the video itself */ }); }
      else setPlays((n) => n + 1);
    };
    window.addEventListener(WATCH, again);
    return () => window.removeEventListener(WATCH, again);
  }, []);
  return (
    <div ref={box} className="scroll-mt-32">
      {youtube ? (
        <>
          <div className="aspect-video w-full overflow-hidden rounded-2xl border border-line bg-bg-soft" data-lesson-video>
            <iframe key={plays} src={`https://www.youtube-nocookie.com/embed/${youtube}?rel=0&playsinline=1${plays ? "&autoplay=1" : ""}`} title={`Video: ${title}`} loading="lazy" className="size-full"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          </div>
          <p className="mt-2 text-sm text-muted">Video does not play? <a href={`https://www.youtube.com/watch?v=${youtube}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold text-primary underline">Watch it on YouTube</a></p>
        </>
      ) : <>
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
      </>}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <button type="button" aria-pressed={isDone} onClick={() => mark(slug, !isDone)} className={`btn min-h-12 ${isDone ? "btn-outline border-ok text-ok" : "btn-primary"}`}>{isDone ? "✓ Lesson done" : "Mark this lesson done"}</button>
        <button type="button" onClick={watchAgain} className="btn btn-outline min-h-12">Watch again</button>
        <Link href={next.href} className={`btn min-h-12 ${isDone ? "btn-flame" : "btn-outline"}`}>{next.label}</Link>
      </div>
    </div>
  );
}
