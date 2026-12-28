import Link from "next/link";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { RealEstatePartnerNote } from "@/components/real-estate/RealEstatePartnerNote";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { SubmissionForm } from "@/components/SubmissionForm";
import { PageHero, Section } from "@/components/ui";
import { memberForm } from "@/lib/form-prefill";
import { FORMS } from "@/lib/forms";
import { meta } from "@/lib/meta";

export const metadata = meta("Refer a Property Owner", "Introduce a property owner who agreed to be contacted by the FLAME PH real-estate partner.", "/real-estate-for-msmes/refer-seller", "/real-estate/share/refer-seller.jpg");

export default async function ReferSellerPage() {
  const member = await memberForm("/real-estate-for-msmes/refer-seller");
  return (
    <>
      <RealEstateNav />
      <PageHero fil="Referral pathway" title="Know Someone Who Wants to Sell?" path="/real-estate-for-msmes/refer-seller"
        intro="Introduce the owner, and an authorized property specialist takes it from there. Please ask the owner first before you share their number.">
        <a className="btn btn-primary" href="#form">Start the form</a>
      </PageHero>
      <Section title="How it works" intro="You only make the introduction. Pricing, negotiation and paperwork are for the owner and authorized professionals.">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {["Ask the owner for permission", "Send their contact details", "A specialist calls the owner", "The owner decides"].map((step, index) => (
            <li key={step} className="card flex items-center gap-3 p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ok-soft font-extrabold text-ok">{index + 1}</span><p className="font-bold">{step}</p></li>
          ))}
        </ol>
      </Section>
      <Section id="form" className="scroll-mt-20 !pt-0">
        <div className="mx-auto max-w-3xl">
          <RealEstatePartnerNote who="owner" /><SubmissionForm def={FORMS["real-estate-seller-referral"]} context={{ source: "Real Estate for MSMEs — Refer a seller" }} {...member} />
          <p className="mt-4 text-sm text-muted">The owner&apos;s details are private. They are used only for this referral and are not displayed publicly.</p>
        </div>
      </Section>
      <Section className="!pt-0"><RealEstateDisclaimer /><p className="mt-6 text-center"><Link className="inline-flex min-h-11 items-center font-bold text-primary underline" href="/real-estate-for-msmes/sell-property">Is it your own property? Use the owner form instead</Link></p></Section>
    </>
  );
}
