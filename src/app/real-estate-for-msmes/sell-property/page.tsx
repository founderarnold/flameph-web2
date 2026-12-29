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

const base = meta("Sell or Lease Out a Property", "Offer a lot, house, shop, warehouse or building for review by the FLAME PH real-estate partner.", "/real-estate-for-msmes/sell-property", "/real-estate/share/sell-property.jpg");
export const generateMetadata = async ({ searchParams }: { searchParams: Promise<{ ref?: string; by?: string }> }) => sharedMeta(base, "/real-estate-for-msmes/sell-property", await searchParams);

export default async function SellPropertyPage() {
  const member = await memberForm("/real-estate-for-msmes/sell-property");
  return (
    <>
      <RealEstateNav />
      <PageHero fil="Property owner pathway" title="Sell or Lease Out Your Property" path="/real-estate-for-msmes/sell-property"
        intro="Tell us about your lot, house, shop or building. With your consent, FLAME PH forwards it to an appropriate Mapiles Realty Corporate H property specialist for review.">
        <a className="btn btn-primary" href="#form">Start the form</a>
      </PageHero>
      <Section title="What happens next" intro="Sending the form does not publish your property and does not guarantee a buyer, tenant or price.">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {["Send the property details", "A specialist reviews them", "You agree on the next step", "You decide whether to continue"].map((step, index) => (
            <li key={step} className="card flex items-center gap-3 p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ok-soft font-extrabold text-ok">{index + 1}</span><p className="font-bold">{step}</p></li>
          ))}
        </ol>
      </Section>
      <Section id="form" className="scroll-mt-20 !pt-0">
        <div className="mx-auto max-w-3xl">
          <RealEstatePartnerNote who="owner" /><SubmissionForm def={FORMS["real-estate-seller"]} context={{ source: "Real Estate for MSMEs — Sell" }} {...member} />
          <p className="mt-4 text-sm text-muted">Your details are private. They are used only to review your property and are not displayed publicly.</p>
        </div>
      </Section>
      <Section className="!pt-0"><RealEstateDisclaimer /><p className="mt-6 text-center"><Link className="inline-flex min-h-11 items-center font-bold text-primary underline" href="/real-estate-for-msmes/refer-seller">Is it someone else&apos;s property? Refer the owner instead</Link></p></Section>
    </>
  );
}
