import Link from "next/link";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { RealEstatePartnerNote } from "@/components/real-estate/RealEstatePartnerNote";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { SubmissionForm } from "@/components/SubmissionForm";
import { PageHero, Section } from "@/components/ui";
import { memberForm } from "@/lib/form-prefill";
import { FORMS } from "@/lib/forms";
import { meta } from "@/lib/meta";
import { sharedMeta } from "@/lib/real-estate-share-meta";
import { propertyDefaults } from "@/lib/real-estate-links";
import { PROPERTIES_PATH } from "@/lib/properties";
import { liveProperties } from "@/lib/properties-server";

const base = meta("Find Business Property", "Submit an MSME property or business-location requirement for review by the FLAME PH real-estate partner.", "/real-estate-for-msmes/find-property", "/real-estate/share/need-property.jpg");
export const generateMetadata = async ({ searchParams }: { searchParams: Promise<{ ref?: string; by?: string }> }) => sharedMeta(base, "/real-estate-for-msmes/find-property", await searchParams);

export default async function FindPropertyPage({ searchParams }: { searchParams: Promise<{ property?: string; listing?: string }> }) {
  const [sp, member, live] = await Promise.all([searchParams, memberForm("/real-estate-for-msmes/find-property"), liveProperties()]);
  // ?listing=RE-0001: asking about one posted property, when its chat is not open yet.
  const listing = live.find((p) => p.code === sp.listing);
  const defaults = listing ? { property_type: listing.property_type, transaction_type: listing.offer === "lease" ? "Lease" : "Buy" } : propertyDefaults(sp.property);
  return (
    <>
      <RealEstateNav />
      <PageHero fil="Property client pathway" title="What Kind of Property Do You Need?" path="/real-estate-for-msmes/find-property"
        intro="Tell us what you are looking for. FLAME PH can forward your consented requirement to an appropriate Mapiles Realty Corporate H property specialist for review." />
      <Section title="A simple, careful process" intro="Submitting an inquiry does not reserve a property or guarantee availability, financing, pricing, or transaction approval.">
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {["Share your requirement", "A specialist reviews it", "Appropriate options may be matched", "You decide whether to continue"].map((step, index) => (
            <li key={step} className="card p-5"><span className="grid h-9 w-9 place-items-center rounded-full bg-ok-soft font-extrabold text-ok">{index + 1}</span><p className="mt-3 font-bold">{step}</p></li>
          ))}
        </ol>
      </Section>
      <Section id="property-form" className="scroll-mt-20 !pt-0">
        <div className="mx-auto max-w-3xl">
          <RealEstatePartnerNote who="client" />
          {listing && <p className="mb-5 rounded-2xl bg-ok-soft p-4" data-about-listing>You are asking about <b>{listing.code}, {listing.title}</b>. We will send that with your answers.</p>}
          {!listing && live.length > 0 && <p className="mb-5"><Link className="btn btn-outline min-h-12 w-full sm:w-auto" href={PROPERTIES_PATH}>See the {live.length === 1 ? "property" : `${live.length} properties`} posted now</Link></p>}
          <SubmissionForm def={FORMS["real-estate-property"]} context={{ source: "Real Estate for MSMEs", ...(listing ? { property: listing.code } : {}) }} defaults={defaults} {...member} />
          <p className="mt-4 text-sm text-muted">Your contact details and budget are private. They are used only to review and respond to this inquiry and are not displayed publicly.</p>
        </div>
      </Section>
      <Section className="!pt-0"><RealEstateDisclaimer /><p className="mt-6 text-center"><Link className="inline-flex min-h-11 items-center font-bold text-primary underline" href="/real-estate-for-msmes">Return to Real Estate for MSMEs</Link></p></Section>
    </>
  );
}
