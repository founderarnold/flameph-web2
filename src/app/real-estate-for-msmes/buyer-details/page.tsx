import { BuyerDetails } from "@/components/real-estate/BuyerDetails";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { PageHero, Section } from "@/components/ui";
import { getSession } from "@/lib/auth";
import { BUYER_FORM_PATH } from "@/lib/buyer-form";
import { buyersReady } from "@/lib/buyers-server";
import { memberForm } from "@/lib/form-prefill";
import { meta } from "@/lib/meta";
import { OFFERS, placeText, priceText } from "@/lib/properties";
import { isPropertyPartner, propertyByCode } from "@/lib/properties-server";
import { shortName } from "@/lib/property-referral";
import { sharedMeta } from "@/lib/real-estate-share-meta";
import { createAdminClient } from "@/lib/supabase/server";

type Q = { ref?: string; by?: string; listing?: string };
const base = { ...meta("Buyer Details", "Tell Mapiles Realty Corporate H how you plan to pay, and see what to prepare for Pag-IBIG, a bank, in-house or cash.", BUYER_FORM_PATH, "/real-estate/share/need-property.jpg"), robots: { index: false } };
export const generateMetadata = async ({ searchParams }: { searchParams: Promise<Q> }) => sharedMeta(base, BUYER_FORM_PATH, await searchParams);

/** A buyer tells the partner who sent this link how they plan to pay. */
export default async function BuyerDetailsPage({ searchParams }: { searchParams: Promise<Q> }) {
  const sp = await searchParams, db = createAdminClient();
  const [member, p, open] = await Promise.all([memberForm(BUYER_FORM_PATH, true), typeof sp.listing === "string" ? propertyByCode(sp.listing) : null, db ? buyersReady(db) : false]);
  const { user } = await getSession();
  const me = db && user && (await isPropertyPartner(db, user.id)) ? shortName((await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle()).data?.full_name) : undefined;
  const listing = p?.status === "live" && p.offer === "sale" ? p : null;
  return (
    <>
      <RealEstateNav />
      <PageHero fil="For buyers" title="How Can You Pay for a Property?" path={BUYER_FORM_PATH}
        intro="Answer a few questions, and your partner can tell you if a Pag-IBIG loan, a bank, in-house financing or cash may fit. It is free, and it is not an application yet." />
      <Section id="buyer-form" className="scroll-mt-20">
        <div className="mx-auto max-w-3xl">
          {listing && <p className="mb-5 rounded-2xl bg-ok-soft p-4" data-about-listing>For <b>{listing.title}</b><br />{listing.code} · {OFFERS[listing.offer]} · {priceText(listing)} · {placeText(listing)}</p>}
          <ul className="mb-5 list-disc space-y-1 rounded-2xl bg-bg-soft p-4 pl-9 text-[15px]">
            <li>Only the partner named in the form, Mapiles Realty Corporate H and FLAME PH can open your answers.</li>
            <li>They are saved in a locked form and deleted after 180 days, or sooner if you ask.</li>
            <li>Nobody should ask you for a password, a one-time code or a payment here.</li>
          </ul>
          {open ? <BuyerDetails property={listing?.code} me={me} prefill={member.prefill} track={member.track} /> : <p className="card p-5 font-bold" data-buyer-soon>This form opens soon.</p>}
        </div>
      </Section>
      <Section className="!pt-0"><RealEstateDisclaimer /></Section>
    </>
  );
}
