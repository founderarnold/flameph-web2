import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrokerNote } from "@/components/real-estate/BrokerNote";
import { CopyToStorefront } from "@/components/real-estate/CopyToStorefront";
import { InquireInChat } from "@/components/real-estate/InquireInChat";
import { PropertyCard } from "@/components/real-estate/PropertyCard";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { RealEstateShare } from "@/components/real-estate/RealEstateShare";
import { getSession } from "@/lib/auth";
import { mediaUrl } from "@/lib/content";
import { mapilesLink } from "@/lib/mapiles-link";
import { OFFERS, PROPERTIES_PATH, PROPERTY_FACTS, dayText, needsCheck, placeText, priceText, propertyCaptions, propertyPath, sqm, type Property } from "@/lib/properties";
import { getPartner, isPropertyPartner, liveProperties, propertyByCode } from "@/lib/properties-server";
import { whoAnswers } from "@/lib/property-chat-server";
import { partnerTag, withReferrer } from "@/lib/property-referral";
import { partnerRoleOf } from "@/lib/property-referral-server";
import { BUYER_FORM_PATH } from "@/lib/buyer-form";
import { sharedMeta } from "@/lib/real-estate-share-meta";
import { agentCode, brokerText, captionNote } from "@/lib/real-estate-roles";
import { PROPERTY_FORM_PATH } from "@/lib/real-estate-links";
import { createAdminClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ ref?: string; by?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const p = await propertyByCode((await params).code);
  if (!p) return { robots: { index: false } };
  const title = `${p.title}, ${p.city}`;
  const description = `${OFFERS[p.offer]}, ${priceText(p)}. ${p.property_type} in ${placeText(p)}. For affiliate marketing of Mapiles Realty. Licensed broker: ${brokerText(await getPartner())}.`;
  // The picture comes from opengraph-image.tsx beside this page.
  return sharedMeta({
    title, description, alternates: { canonical: propertyPath(p.code) }, ...(p.status === "live" ? {} : { robots: { index: false } }),
    openGraph: { title, description, url: propertyPath(p.code), siteName: "FLAME PH" },
  }, propertyPath(p.code), await searchParams);
}

/** Who answers questions here. A problem reading it only means the form is offered instead of the chat. */
const answerers = async (p: Property) => { const db = createAdminClient(); return db ? whoAnswers(db, p).catch(() => []) : []; };

/** One property. Phones: photos, price, facts, broker, then the question box, with Inquire and Share always in reach. */
export default async function PropertyPage({ params }: Props) {
  const p = await propertyByCode((await params).code);
  if (!p) notFound();
  const [{ user }, partner, live] = await Promise.all([getSession(), getPartner(), liveProperties()]);
  const gone = p.status !== "live";
  const old = needsCheck(p.checked_on);
  const db = user && !gone ? createAdminClient() : null;
  const canCopy = db && user ? await isPropertyPartner(db, user.id) : false;
  // An approved partner shares their own link, so the person who opens it is recorded to them (0084).
  // Accredited: their Mapiles agent code. Affiliate marketer: their own code and the last 4 digits of the property's agent.
  const [{ data: me }, role] = canCopy && db && user
    ? await Promise.all([db.from("profiles").select("member_code").eq("id", user.id).maybeSingle(), partnerRoleOf(db, user.id)]) : [{ data: null }, null];
  const source = agentCode(p.facts?.source_ref);
  const tag = canCopy ? partnerTag(role, me?.member_code, source) : null;
  const sharer = role && { kind: role.kind, title: role.title, agent: role.kind === "affiliate" ? source ?? role.code : role.code, license: role.license };
  const captions = propertyCaptions(p, (lang) => captionNote(partner, lang, sharer));
  const others = live.filter((x) => x.code !== p.code).sort((a, b) => Number(b.property_type === p.property_type) - Number(a.property_type === p.property_type)).slice(0, 3);
  const facts: [string, string][] = [
    ["Kind of property", p.property_type],
    ...(p.floor_sqm ? [["Floor area", sqm(p.floor_sqm)] as [string, string]] : []),
    ...(p.lot_sqm ? [["Lot area", sqm(p.lot_sqm)] as [string, string]] : []),
    ...PROPERTY_FACTS.filter((f) => p.facts?.[f.key]).map((f) => [f.label, p.facts[f.key]] as [string, string]),
  ];
  const people = gone ? [] : await answerers(p);
  const formHref = `${PROPERTY_FORM_PATH}?listing=${p.code}#property-form`;
  const ask = people.length ? "#ask" : formHref;
  const share = !gone && !old;
  return (
    <>
      <RealEstateNav />
      <div className="container-x py-5 sm:py-8">
        <Link href={PROPERTIES_PATH} className="inline-flex min-h-11 items-center font-bold text-primary underline">All properties</Link>
        <div className="mt-2 grid gap-6 lg:grid-cols-[1.6fr_1fr] lg:gap-10">
          <div className="min-w-0">
            {p.photos.length > 0 && (
              <div className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" tabIndex={0} role="group" aria-label={`Photos, ${p.photos.length}. Swipe or scroll sideways.`} data-property-photos>
                {p.photos.map((path, i) => (
                  <div key={path} className={`relative aspect-[4/3] shrink-0 snap-center overflow-hidden rounded-2xl bg-bg-soft ${p.photos.length > 1 ? "w-[92%]" : "w-full"}`}>
                    <Image src={mediaUrl(path)!} alt={`${p.title}, photo ${i + 1} of ${p.photos.length}`} fill priority={i === 0} sizes="(min-width: 1024px) 700px, 92vw" className="object-cover" />
                    {p.photos.length > 1 && <span className="absolute bottom-3 right-3 rounded-full bg-black/65 px-3 py-1 text-sm font-bold text-white">{i + 1} of {p.photos.length}</span>}
                  </div>
                ))}
              </div>
            )}
            <p className="mt-5 text-sm font-bold text-muted">{gone ? "No longer available" : OFFERS[p.offer]} · {p.code}</p>
            {!gone && <p className="mt-1 text-3xl font-extrabold" data-price>{priceText(p)}</p>}
            <h1 className="mt-1 text-2xl font-extrabold leading-tight text-primary [overflow-wrap:anywhere] sm:text-4xl">{p.title}</h1>
            <p className="mt-1 text-muted">{placeText(p)}</p>
            {gone ? (
              <p className="mt-4 rounded-2xl bg-warn-soft p-4 font-bold" data-property-gone>This property is no longer available. See the other properties below, or tell us what you need.</p>
            ) : (
              <>
                {p.price && p.price_on && <p className="mt-3 text-sm text-muted">Price as of {dayText(p.price_on)}. It may change.</p>}
                <p className={`mt-1 text-[15px] ${old ? "rounded-xl bg-warn-soft p-3 font-semibold" : "text-muted"}`} data-checked>
                  {p.checked_on ? `Last checked by Mapiles Realty on ${dayText(p.checked_on)}.` : ""}{old ? " Please ask if it is still available." : ""}
                </p>
              </>
            )}
            <h2 className="mt-6 text-xl font-extrabold">Details</h2>
            <dl className="mt-2 divide-y divide-line border-y border-line">
              {facts.map(([label, value]) => (
                <div key={label} className="grid gap-x-4 py-3 sm:grid-cols-[13rem_1fr]"><dt className="text-sm text-muted sm:text-base">{label}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd></div>
              ))}
            </dl>
            {p.description && <p className="mt-5 max-w-prose whitespace-pre-line [overflow-wrap:anywhere]">{p.description}</p>}
            {!gone && (
              <div className="sticky bottom-[var(--bottom-bar)] z-20 -mx-4 mt-5 flex gap-2 border-t border-line bg-bg/95 px-4 py-2 backdrop-blur sm:mx-0 lg:hidden" data-property-bar>
                <Link href={ask} className="btn btn-primary min-h-12 flex-1">Ask a question</Link>
                {share && <RealEstateShare path={propertyPath(p.code)} tag={tag} title={p.title} captions={captions} heading="Share this property" className="btn btn-outline min-h-12 flex-1" />}
              </div>
            )}
          </div>
          <div className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start">
            {!gone && (people.length ? (
              <div id="ask" className="scroll-mt-20"><InquireInChat code={p.code} offer={p.offer} signedIn={Boolean(user)} formHref={formHref} mine={people[0].id === user?.id} answers={{ name: people[0].name, title: people[0].title }} /></div>
            ) : (
              <div className="card p-5"><h2 className="text-xl font-extrabold text-primary">Ask about this property</h2><p className="mt-1 text-muted">Send your question and a Mapiles Realty specialist will contact you.</p>
                <Link href={ask} className="btn btn-primary mt-3 min-h-12 w-full">Write my question</Link></div>
            ))}
            {share && <RealEstateShare path={propertyPath(p.code)} tag={tag} title={p.title} captions={captions} heading="Share this property" className="btn btn-outline min-h-12 w-full max-lg:hidden" />}
            {canCopy && <div className="text-[15px]" data-partner-share>{tag ? <><p className="text-muted">Share uses your own link:</p><p className="mt-1 select-all rounded-lg bg-bg-soft px-3 py-2 font-mono text-sm [overflow-wrap:anywhere]">www.flameph.org{withReferrer(propertyPath(p.code), tag)}</p></> : <p className="font-semibold">Add the Mapiles agent code of the person who invited you first, so your link shows where it comes from.</p>}
              <Link href="/account/referrals" className="inline-flex min-h-11 items-center font-semibold text-primary underline">{tag ? "My links and people I referred" : "Add the agent code"}</Link>
              {tag && p.offer === "sale" && <RealEstateShare path={`${BUYER_FORM_PATH}?listing=${p.code}`} tag={tag} title={`Buyer details: ${p.title}`} heading="Send the buyer form" label="Send the buyer form" captions={[{ lang: "tl", text: `Interesado ka ba sa ${p.title}? Paki-fill up ito para malaman natin kung Pag-IBIG, bank, in-house o cash ang bagay sa iyo.` }, { lang: "en", text: `Interested in ${p.title}? Please fill this in so we can see if Pag-IBIG, a bank, in-house or cash fits you.` }]} className="btn btn-outline min-h-12 w-full" />}</div>}
            {canCopy && <CopyToStorefront code={p.code} from={propertyPath(p.code)} />}
            <BrokerNote partner={partner} agent={source} original={mapilesLink(p.facts?.source)} />
          </div>
        </div>
        {others.length > 0 && (
          <section className="mt-10" aria-labelledby="other-properties">
            <h2 id="other-properties" className="text-2xl font-extrabold text-primary">Other properties</h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{others.map((x) => <li key={x.code}><PropertyCard p={x} /></li>)}</ul>
          </section>
        )}
        <p className="mt-8"><Link href={PROPERTY_FORM_PATH} className="inline-flex min-h-11 items-center font-bold text-primary underline">Not the right place? Tell us what you need</Link></p>
        <div className="mt-6"><RealEstateDisclaimer /></div>
      </div>
    </>
  );
}
