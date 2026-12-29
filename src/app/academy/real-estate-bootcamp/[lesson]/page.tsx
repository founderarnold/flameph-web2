import Link from "next/link";
import { notFound } from "next/navigation";
import { LessonPlayer } from "@/components/academy/LessonPlayer";
import { meta } from "@/lib/meta";
import { BOOTCAMP_PATH, LESSONS, RULES_CHECKED, SLUGS, lessonPath, media, minutes } from "@/lib/real-estate-bootcamp";

type Props = { params: Promise<{ lesson: string }> };
export const generateStaticParams = () => SLUGS.map((lesson) => ({ lesson }));

export async function generateMetadata({ params }: Props) {
  const { lesson } = await params, l = LESSONS.find((x) => x.slug === lesson);
  return l ? meta(l.title, l.about, lessonPath(l.slug), "/real-estate/share/property-career.jpg") : {};
}

/** One lesson: the video, the one small task, and the same words to read when there is no signal for a video. */
export default async function LessonPage({ params }: Props) {
  const { lesson } = await params, i = SLUGS.indexOf(lesson), l = LESSONS[i];
  if (!l) notFound();
  const next = LESSONS[i + 1];
  return (
    <div className="container-x max-w-4xl py-5 lg:py-10" data-lesson={l.slug}>
      <Link href={BOOTCAMP_PATH} className="inline-flex min-h-11 items-center font-semibold text-primary underline">All lessons</Link>
      <p className="mt-1 text-sm font-semibold text-muted">Lesson {i + 1} of {LESSONS.length} · {minutes(l.slug)}</p>
      <h1 className="text-2xl font-extrabold text-primary sm:text-4xl">{l.title}</h1>
      <p className="mt-1 text-muted">{l.about}</p>
      <div className="mt-4">
        <LessonPlayer slug={l.slug} src={media(l.slug)} title={l.title} next={next ? { href: lessonPath(next.slug), label: `Next: Lesson ${i + 2}` } : { href: BOOTCAMP_PATH, label: "Finish the bootcamp" }} />
      </div>
      <section aria-labelledby="task" className="card mt-6 border-2 border-flame p-4 sm:p-5">
        <h2 id="task" className="text-lg font-extrabold">Do this now</h2>
        <ul className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">{l.todo.map(([label, href]) => <li key={label}><Link href={href} className="btn btn-outline min-h-12 w-full">{label}</Link></li>)}</ul>
      </section>
      <details className="card mt-4 p-4 sm:p-5">
        <summary className="flex min-h-11 cursor-pointer items-center text-lg font-extrabold text-primary">Read this lesson</summary>
        {l.scenes.map((s) => (
          <section key={s.h} className="mt-4">
            <h2 className="text-lg font-bold">{s.h}</h2>
            <p className="mt-1">{s.beats.map((b) => b.en).join(" ")}</p>
            <p lang="fil" className="mt-2 text-muted">{s.beats.map((b) => b.tl).join(" ")}</p>
          </section>
        ))}
      </details>
      <p className="mt-4 text-sm text-muted">General start for new partners, not legal, tax or loan advice. Rules were checked on {RULES_CHECKED} and can change.</p>
    </div>
  );
}
