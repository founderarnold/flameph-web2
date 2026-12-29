import Link from "next/link";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { ROLE_NOTES } from "@/lib/real-estate-roles";
import { RealEstatePartnerNote } from "@/components/real-estate/RealEstatePartnerNote";
import { MapilesSignUp } from "@/components/real-estate/MapilesSignUp";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { SubmissionForm } from "@/components/SubmissionForm";
import { PageHero, Section } from "@/components/ui";
import { AlreadyApplied } from "@/components/real-estate/AlreadyApplied";
import { memberForm, myApplication } from "@/lib/form-prefill";
import { FORMS } from "@/lib/forms";
import { meta } from "@/lib/meta";
import { careerDefaults } from "@/lib/real-estate-links";

export const metadata = meta("Corporate H Real Estate Careers", "Explore property marketing, professional sales, leadership, training and appropriate accreditation pathways with Mapiles Realty Corporate H.", "/real-estate-for-msmes/careers", "/real-estate/share/property-career.jpg");

const ROLES = [
  ["Marketing Associate", "Develop property marketing, lead-generation and communication skills within approved guidelines."],
  ["Sales Associate", "Explore a structured sales-development pathway with appropriate supervision and training."],
  ["Real Estate Salesperson Pathway", "Learn about the requirements for accreditation under a supervising PRC-licensed real estate broker."],
  ["Sales Manager", "For qualified sales leaders interested in coaching and developing a compliant team."],
  ["Licensed Broker Opportunity", "For verified PRC-licensed real estate brokers exploring an appropriate professional opportunity."],
];

export default async function CareersPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const [sp, member, applied] = await Promise.all([searchParams, memberForm("/real-estate-for-msmes/careers", true), myApplication("careers")]);
  const defaults = careerDefaults(sp.role);
  return (
    <>
      <RealEstateNav />
      <PageHero fil="Professional pathway" title="Build a Professional Path in Real Estate" path="/real-estate-for-msmes/careers"
        intro="Develop property knowledge, sales capability, marketing skills, professional network and leadership potential through the appropriate Mapiles Realty Corporate H pathway." />
      <Section title="Professional pathways" intro="These are separate roles. Company approval does not automatically complete accreditation, licensing, appointment, contract, or regulatory requirements.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{ROLES.map(([title, text]) => <article key={title} className="card p-5"><h3 className="font-extrabold text-primary">{title}</h3><p className="mt-2 text-sm text-muted">{text}</p></article>)}</div>
      </Section>
      <Section className="!pt-0"><MapilesSignUp start={sp.role} /></Section>
      <Section title="What happens after applying">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {["Initial screening", "Interview or orientation if required", "Training and document verification", "Appropriate agreement and accreditation before activation"].map((step, index) => <li key={step} className="card p-4"><span className="font-extrabold text-flame-strong">Step {index + 1}</span><p className="mt-2 font-bold">{step}</p></li>)}
        </ol>
      </Section>
      <Section title="If you sign the accreditation agreement" className="!pt-0">
        <dl className="grid gap-4 lg:grid-cols-2" data-accredited-notes>{ROLE_NOTES.accredited.notes.map((n) => <div key={n.title} className="card p-5"><dt className="font-extrabold text-primary">{n.title}</dt><dd className="mt-2 text-muted">{n.text}</dd></div>)}</dl>
      </Section>
      <Section id="apply" className="scroll-mt-20 !pt-0"><div className="mx-auto max-w-3xl"><RealEstatePartnerNote who="career" />{applied && <AlreadyApplied a={applied} />}<SubmissionForm def={FORMS["real-estate-career"]} context={{ source: "Real Estate for MSMEs — Careers" }} defaults={defaults} {...member} /></div></Section>
      <Section className="!pt-0"><RealEstateDisclaimer /><p className="mt-6 text-center"><span className="text-muted">Need property instead? </span><Link className="inline-flex min-h-11 items-center font-bold text-primary underline" href="/real-estate-for-msmes/find-property">Submit a property requirement</Link></p></Section>
    </>
  );
}
