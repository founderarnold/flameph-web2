import Link from "next/link";
import { notFound } from "next/navigation";
import { LessonPlayer } from "@/components/academy/LessonPlayer";
import { LessonQuiz } from "@/components/academy/LessonQuiz";
import { SignInFirst } from "@/components/SignInFirst";
import { getSession } from "@/lib/auth";
import { meta } from "@/lib/meta";
import { BOOTCAMP_PATH, LESSONS, MAPILES_SOURCE, RULES_CHECKED, SLUGS, lessonPath, media, minutes, questions } from "@/lib/real-estate-bootcamp";

type Props = { params: Promise<{ lesson: string }> };

export async function generateMetadata({ params }: Props) {
  const { lesson } = await params, l = LESSONS.find((x) => x.slug === lesson);
  return l ? meta(l.title, l.about, lessonPath(l.slug), "/real-estate/share/property-career.jpg") : {};
}

const NOTE_TIPS = [
  ["Get ready", "Have a pen and paper, or open the notes app on another phone. Write the lesson title and the date."],
  ["Pause and write", "Pause the video when you hear something new. Write it in a few short words of your own."],
  ["Write three things", "One new thing you learned, one thing you will do today, and one question for your team leader."],
  ["Look again tomorrow", "Read your notes the next day, then watch again the part that is not clear."],
];

/** One lesson, for signed-in members (visitors see what it covers and how to sign in): the video, note-taking tips, the questions, the one small task, and the same words to read when there is no signal for a video. */
export default async function LessonPage({ params }: Props) {
  const { lesson } = await params, i = SLUGS.indexOf(lesson), l = LESSONS[i];
  if (!l) notFound();
  const { user } = await getSession();
  const next = LESSONS[i + 1], then = next ? { href: lessonPath(next.slug), label: `Next: Lesson ${i + 2}` } : { href: BOOTCAMP_PATH, label: "Finish the bootcamp" };
  return (
    <div className="container-x max-w-4xl py-5 lg:py-10" data-lesson={l.slug}>
      <Link href={BOOTCAMP_PATH} className="inline-flex min-h-11 items-center font-semibold text-primary underline">All lessons</Link>
      <p className="mt-1 text-sm font-semibold text-muted">Lesson {i + 1} of {LESSONS.length} · {minutes(l)}</p>
      <h1 className="text-2xl font-extrabold text-primary sm:text-4xl">{l.title}</h1>
      <p className="mt-1 text-muted">{l.about}</p>
      {!user ? <div className="mt-5" data-lesson-locked><SignInFirst id="lesson" title="Sign in to watch this lesson" back={lessonPath(l.slug)} lesson /></div> : <>
      <div className="mt-4">
        <LessonPlayer slug={l.slug} src={media(l.slug)} title={l.title} youtube={l.youtube} next={then} />
      </div>
      {l.note && <p className="mt-4 rounded-xl bg-warn-soft p-4 font-semibold text-warn" data-lesson-note>{l.note}</p>}
      <details className="card mt-4 p-4 sm:p-5" open data-note-tips>
        <summary className="flex min-h-11 cursor-pointer items-center text-lg font-extrabold text-primary">Take notes while you watch</summary>
        <ul className="mt-1 grid gap-3 sm:grid-cols-2">{NOTE_TIPS.map(([h, t]) => <li key={h}><b>{h}.</b> {t}</li>)}</ul>
      </details>
      <LessonQuiz key={l.slug} slug={l.slug} items={questions(l.slug)} next={then} />
      <section aria-labelledby="task" className="card mt-6 border-2 border-flame p-4 sm:p-5">
        <h2 id="task" className="text-lg font-extrabold">Do this now</h2>
        <ul className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">{l.todo.map(([label, href]) => <li key={label}><Link href={href} className="btn btn-outline min-h-12 w-full">{label}</Link></li>)}</ul>
      </section>
      {l.scenes && <details className="card mt-4 p-4 sm:p-5">
        <summary className="flex min-h-11 cursor-pointer items-center text-lg font-extrabold text-primary">Read this lesson</summary>
        {l.scenes.map((s) => (
          <section key={s.h} className="mt-4">
            <h2 className="text-lg font-bold">{s.h}</h2>
            <p className="mt-1">{s.beats.map((b) => b.en).join(" ")}</p>
            <p lang="fil" className="mt-2 text-muted">{s.beats.map((b) => b.tl).join(" ")}</p>
          </section>
        ))}
      </details>}
      <p className="mt-4 text-sm text-muted">{l.youtube && `${MAPILES_SOURCE} `}General start for new partners, not legal, tax or loan advice. Rules were checked on {RULES_CHECKED} and can change.</p>
      </>}
    </div>
  );
}
