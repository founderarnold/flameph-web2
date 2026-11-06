import { PageHero, Section, Grid, FeatureCard, Notice } from "@/components/ui";
import { SubmissionForm } from "@/components/SubmissionForm";
import { FORMS } from "@/lib/forms";
import { meta } from "@/lib/meta";

export const metadata = meta("Fulfillment by MSMEs", "How member MSMEs can become fulfillment partners: producing, packing and delivering orders.", "/fulfillment");

export default function Page() {
  return (
    <>
      <PageHero status="soon" fil="Kita mula sa kapwa MSME" title="Fulfillment by MSMEs" path="/fulfillment"
        intro="A planned program where approved MSMEs can receive, hold, prepare, transfer, or deliver orders while more of the work stays with local businesses." >
        <a href="#fulfillment-application" className="btn btn-primary">Apply through the existing form</a>
        <a href="/contact" className="btn btn-secondary">Talk to us</a>
      </PageHero>
      <Section>
        <Notice tone="warn"><strong>Pilot program - not yet available nationwide.</strong> Coverage, hubs, delivery options, and onboarding are limited to approved pilot locations and partners.</Notice>
      </Section>
      <Section title="Who can apply" intro="Choose one primary partner type below. Additional roles and locations can be requested later in the authenticated workflow. Every Apply button opens the same existing fulfillment application form.">
        <Grid cols={4}>
          <FeatureCard title="Brands" text="MSME brands and product owners seeking receiving, storage, consignment, wholesale, marketplace, or fulfillment support." href="#fulfillment-application" />
          <FeatureCard title="Local hubs" text="Approved city or municipal facilities that can receive, hold, prepare, transfer, or release inventory." href="#fulfillment-application" />
          <FeatureCard title="Delivery partners" text="Independent riders and small courier or delivery operators serving approved pilot areas." href="#fulfillment-application" />
          <FeatureCard title="Makers and suppliers" text="Manufacturers, makers, packaging providers, equipment suppliers, and qualified MSME service providers." href="#fulfillment-application" />
        </Grid>
      </Section>
      <Section title="How the pilot works" intro="Applications are reviewed before any operational access is granted. FLAME PH reuses existing identity, membership, organization, and submission records; this page does not create a second applicant list.">
        <ol className="grid gap-3 text-muted sm:grid-cols-2 lg:grid-cols-4">
          <li className="card p-4"><strong className="text-primary">1. Apply</strong><br />Submit the existing fulfillment form.</li>
          <li className="card p-4"><strong className="text-primary">2. Review</strong><br />The team checks completeness, eligibility, and pilot coverage.</li>
          <li className="card p-4"><strong className="text-primary">3. Accredit</strong><br />Approved partners complete role- and location-specific onboarding.</li>
          <li className="card p-4"><strong className="text-primary">4. Operate</strong><br />Receiving, custody, fulfillment, delivery, and reconciliation follow approved controls.</li>
        </ol>
      </Section>
      <Section id="fulfillment-application" title="Fulfillment application" intro="Use this single application form for all four partner types. Select one primary partner type; additional roles can be discussed during review.">
        <div className="max-w-xl"><SubmissionForm def={FORMS.fulfillment} /></div>
      </Section>
      <Section title="Enterprise and institutional partners" intro="Large companies, banks, major logistics providers, and foreign or multinational firms should use the Talk to us path for Champion membership guidance, accreditation planning, and commercial review.">
        <a href="/contact" className="btn btn-secondary">Talk to us</a>
      </Section>
    </>
  );
}
