import Image from "next/image";
import Link from "next/link";
import { BootcampNextStep, LessonMark, WatchLabel } from "@/components/academy/BootcampProgress";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { SignInFirst } from "@/components/SignInFirst";
import { Section } from "@/components/ui";
import { getSession } from "@/lib/auth";
import { meta } from "@/lib/meta";
import { BOOTCAMP_KEY, BOOTCAMP_PATH, LESSONS, MAPILES, RULES_CHECKED, STARTER, lessonPath, minutes, picture, totalMinutes, type Lesson } from "@/lib/real-estate-bootcamp";
import { KIND_LABEL, ROLE_NOTES, type PartnerKind } from "@/lib/real-estate-roles";

const TITLE = "Real Estate Bootcamp";
export const metadata = meta(TITLE, "Short starter videos for new Marketing Associates, Sales Managers and affiliate marketers in Real Estate for MSMEs.", BOOTCAMP_PATH, "/real-estate/share/property-career.jpg");

/** The lesson cards of one group, numbered on from the group before it. */
function LessonCards({ lessons, from, finished, member }: { lessons: Lesson[]; from: number; finished: boolean; member: boolean }) {
  return (
    <ol start={from + 1} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {lessons.map((l, i) => (
        <li key={l.slug}>
          <Link href={lessonPath(l.slug)} className="card flex h-full flex-col overflow-hidden hover:border-primary">
            <Image src={picture(l)} alt="" width={960} height={540} sizes="(min-width: 1024px) 280px, (min-width: 640px) 50vw, 100vw" className="aspect-video w-full object-cover" />
            <span className="flex flex-1 flex-col p-4">
              <span className="flex min-h-7 items-center justify-between gap-2 text-sm font-semibold text-muted"><span>Lesson {from + i + 1} · {minutes(l)}</span><LessonMark slug={l.slug} finished={finished} /></span>
              <span className="mt-1 text-lg font-extrabold leading-snug text-primary">{l.title}</span>
              <span className="mt-1 text-[15px] text-muted">{l.about}</span>
              <span className="mt-auto pt-3">{member ? <WatchLabel slug={l.slug} finished={finished} /> : <span className="font-bold text-primary underline">Sign in to watch</span>}</span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export default async function BootcampPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, { supabase, user }] = await Promise.all([searchParams, getSession()]);
  const { data } = user && supabase ? await supabase.from("member_milestones").select("key").eq("user_id", user.id).eq("key", BOOTCAMP_KEY).maybeSingle() : { data: null };
  const finished = Boolean(data);
  return (
    <>
      <section className="border-b border-line bg-bg-warm" data-page-share="true" data-share-path={BOOTCAMP_PATH} data-share-title={TITLE}>
        <div className="container-x grid gap-6 py-6 lg:grid-cols-2 lg:items-center lg:py-12">
          <div>
            <p className="text-sm font-semibold"><Link href="/academy" className="inline-flex min-h-11 items-center text-primary underline">FLAME PH Academy</Link><span className="text-muted"> · Real Estate for MSMEs</span></p>
            <h1 className="text-3xl font-extrabold text-primary sm:text-4xl lg:text-5xl">{TITLE}</h1>
            <p className="mt-3 text-lg text-muted">Your first stop after your application is approved. {LESSONS.length} short videos, about {totalMinutes} minutes in all, with easy questions after each one, for Marketing Associates, Sales Managers and affiliate marketers.</p>
          </div>
          <div>
            {error && <p role="alert" className="mb-3 rounded-xl bg-warn-soft p-3 font-semibold text-warn">That did not save. Please try again.</p>}
            {user ? <BootcampNextStep finished={finished} /> : <SignInFirst id="bootcamp" title="Sign in to start the bootcamp" back={BOOTCAMP_PATH} lesson />}
          </div>
        </div>
      </section>
      <Section title="Starter lessons" className="!py-8">
        <LessonCards lessons={STARTER} from={0} finished={finished} member={Boolean(user)} />
      </Section>
      <Section title="Mapiles Realty bootcamp videos" intro="Watch these after the starter lessons." className="!pt-0 !pb-8">
        <LessonCards lessons={MAPILES} from={STARTER.length} finished={finished} member={Boolean(user)} />
      </Section>
      <Section title="Which kind of partner are you?" className="!pt-0">
        <div className="grid gap-4 lg:grid-cols-2">
          {(["accredited", "affiliate"] as PartnerKind[]).map((k) => (
            <article key={k} className="card p-5">
              <h3 className="text-lg font-extrabold text-primary">{KIND_LABEL[k]}</h3>
              <p className="mt-1">{ROLE_NOTES[k].who}</p>
              <p className="mt-3"><b>{ROLE_NOTES[k].notes[0].title}:</b> {ROLE_NOTES[k].notes[0].text}</p>
            </article>
          ))}
        </div>
        <p className="mt-5">Not approved yet? <Link href="/real-estate-for-msmes/referral-partner" className="inline-flex min-h-11 items-center font-bold text-primary underline">Apply as a partner</Link> first. You can already watch the lessons once you are signed in.</p>
      </Section>
      <Section className="!pt-0">
        <RealEstateDisclaimer />
        <p className="mt-4 text-sm text-muted">These videos are a general start, not legal, tax or loan advice. They do not replace the live bootcamps, the project seminars or your agreement. Rules were checked on {RULES_CHECKED} and can change. The starter lessons use a computer voice.</p>
      </Section>
    </>
  );
}
