import Link from "next/link";
import { PageHero, Section } from "@/components/ui";
import { SubmissionForm } from "@/components/SubmissionForm";
import { FORMS } from "@/lib/forms";
import { list } from "@/lib/content";
import { meta } from "@/lib/meta";
import { FlameAdSlot } from "@/components/FlameAdSlot";
import { RealEstateTrack } from "@/components/academy/RealEstateTrack";

export const metadata = meta("FLAME PH Academy", "Structured learning tracks for Filipino entrepreneurs, from first idea to scaling up.", "/academy");

const TRACKS = [
  { key: "discover", name: "Discover", text: "Testing an idea and knowing your customer." },
  { key: "start", name: "Start", text: "Registering, pricing and opening for business." },
  { key: "build", name: "Build", text: "Bookkeeping, cash flow and simple systems." },
  { key: "grow", name: "Grow", text: "Marketing, online selling and wholesale." },
  { key: "scale", name: "Scale", text: "Financing, compliance and new markets." },
];

// Courses open for signed-in members only (owner, 29 Dec 2026), so this public page never receives their links.
type Course = { id: string; title: string; stage: string };

export default async function Page() {
  const courses = await list<Course>({ table: "courses", select: "id,title,stage", order: "created_at", ascending: true });
  return (
    <>
      <PageHero status="live" fil="Matuto ayon sa yugto ng negosyo mo" title="FLAME PH Academy" path="/academy"
        intro="Learning tracks organized by business stage. Courses appear here as soon as they are published. Sign up free or log in to open them." />
      <div className="container-x pt-6"><FlameAdSlot slot="ARTICLE_INLINE" category="business-education" /></div>
      <Section id="real-estate" title="Real Estate for MSMEs" className="scroll-mt-20 !pb-0"><RealEstateTrack /></Section>
      <Section title="Learning tracks">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {TRACKS.map((t) => {
            const items = courses.filter((c) => c.stage === t.key);
            return (
              <div key={t.key} className="card p-5">
                <h3 className="text-lg font-bold text-primary">{t.name}</h3>
                <p className="text-sm text-muted">{t.text}</p>
                {items.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {items.map((c) => <li key={c.id}><Link className="font-semibold text-mph underline" href="/login?next=%2Facademy">{c.title}</Link></li>)}
                  </ul>
                ) : <p className="mt-3 text-sm font-semibold text-warn">Coming soon</p>}
              </div>
            );
          })}
        </div>
      </Section>
      <Section>
        <div className="max-w-xl"><SubmissionForm def={FORMS["academy-waitlist"]} /></div>
      </Section>
    </>
  );
}
