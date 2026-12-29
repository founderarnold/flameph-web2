import Image from "next/image";
import Link from "next/link";
import { RealEstateTrack } from "@/components/academy/RealEstateTrack";
import { EcosystemJourney } from "@/components/real-estate/EcosystemJourney";
import { RealEstateDisclaimer } from "@/components/real-estate/RealEstateDisclaimer";
import { MapilesSignUp } from "@/components/real-estate/MapilesSignUp";
import { RealEstateNav } from "@/components/real-estate/RealEstateNav";
import { PropertyCard } from "@/components/real-estate/PropertyCard";
import { meta } from "@/lib/meta";
import { PROPERTIES_PATH } from "@/lib/properties";
import { liveProperties } from "@/lib/properties-server";
import { RE_PARTNER_LINE } from "@/lib/real-estate-partner";
import { careerHref, partnerHref, propertyHref } from "@/lib/real-estate-links";

export const metadata = meta(
  "Real Estate for MSMEs",
  "Find property and location solutions for an MSME through Mapiles Realty Corporate H in the FLAME PH ecosystem.",
  "/real-estate-for-msmes",
  "/real-estate/share/need-property.jpg",
);

const WHY = [
  ["START", "Find an affordable place to begin operations."],
  ["OPERATE", "Locate an office, shop, commissary, warehouse or production facility."],
  ["GROW", "Move into a more suitable location as the business expands."],
  ["DISTRIBUTE", "Support storage, logistics and local fulfillment."],
  ["INVEST", "Explore property ownership as a possible long-term business asset."],
  ["EXPAND", "Identify potential sites for new branches and territories."],
];

const NEEDS = [
  ["🏬", "Commercial Properties", "Shops, commercial units and business spaces."],
  ["📍", "Commercial Lots", "Potential sites for stores, buildings and facilities."],
  ["🏢", "Office Spaces", "For startups, professional services and growing companies."],
  ["📦", "Warehouses", "Storage and distribution requirements."],
  ["🏭", "Commissary / Production", "Food production, manufacturing and related operations."],
  ["🔑", "Leasing", "Commercial and other appropriate rental opportunities."],
  ["🏠", "Residential Properties", "For applicable entrepreneur and homeownership requirements."],
  ["🌱", "Raw Land", "For future development or business expansion."],
  ["📈", "Investment Properties", "Options that may fit an entrepreneur's property strategy."],
  ["🚚", "Micro-Fulfillment", "Potential local inventory and distribution hubs."],
];

/** The six ways in. `tone` colors the small label. */
const JOURNEYS = [
  { tag: "PROPERTY CLIENT", tone: "bg-ok-soft text-ok", title: "I need a property", text: "Share your property or business-location requirement for review by an appropriate property specialist.", href: "/real-estate-for-msmes/find-property", cta: "Find the Right Place", image: "need-property", alt: "A property specialist showing houses to a family" },
  { tag: "PROPERTY OWNER", tone: "bg-ok-soft text-ok", title: "I want to sell my property", text: "Sell or lease out a lot, house, shop or building. A specialist reviews the details with you before anything is published.", href: "/real-estate-for-msmes/sell-property", cta: "Sell or Lease Out", image: "sell-property", alt: "Property owners shaking hands with a specialist in front of their house" },
  { tag: "REFER A BUYER", tone: "bg-primary-soft text-primary", title: "I know someone who needs property", text: "Explore the approved referral pathway for a friend, relative or fellow business owner who is looking.", href: "/real-estate-for-msmes/referral-partner", cta: "Explore Referral Opportunities", image: "refer-buyer", alt: "Friends talking about someone who is looking for a property" },
  { tag: "REFER A SELLER", tone: "bg-primary-soft text-primary", title: "I know someone who wants to sell", text: "Introduce a property owner who agreed to be contacted. A specialist takes it from there.", href: "/real-estate-for-msmes/refer-seller", cta: "Refer a Property Owner", image: "refer-seller", alt: "A neighbor sharing the contact of an owner with a house for sale" },
  { tag: "PART-TIME / FREELANCE", tone: "bg-flame-soft text-flame-strong", title: "I want to be a referral partner only", text: "Refer in your free time, with no career commitment. Orientation and approval come first.", href: partnerHref("part-time"), cta: "Apply as Part-Time Partner", image: "part-time-partner", alt: "A freelancer at her laptop, connected to several properties" },
  { tag: "PROFESSIONAL PATH", tone: "bg-flame-soft text-flame-strong", title: "I want a real-estate career", text: "Explore property marketing, professional sales, leadership, training and the appropriate accreditation pathway.", href: "/real-estate-for-msmes/careers", cta: "Explore Careers", image: "property-career", alt: "Two real estate professionals reviewing a property development model" },
];

export default async function RealEstateForMsmesPage() {
  const live = await liveProperties();
  return (
    <>
      <RealEstateNav />
      <section data-page-share="true" data-share-path="/real-estate-for-msmes" data-share-title="Real Estate for MSMEs" className="overflow-hidden bg-gradient-to-br from-primary via-[#174f9a] to-[#0f7a61] text-white">
        <div className="container-x grid items-center gap-6 py-8 sm:gap-10 sm:py-16 lg:grid-cols-[1.25fr_.75fr] lg:py-24">
          <div>
            <span className="inline-flex rounded-full bg-white/15 px-4 py-2 text-xs font-extrabold uppercase tracking-[.16em]">Real Estate for MSMEs · PLACE</span>
            <h1 className="mt-4 max-w-4xl text-3xl font-extrabold sm:text-5xl lg:text-6xl">Find the Right <span className="text-[#9ee6bd]">PLACE</span> for Your Business</h1>
            <p className="mt-4 max-w-3xl text-white/85 sm:text-lg sm:leading-8">From your first small business location to your next warehouse, office, commercial property or investment, FLAME PH connects MSMEs with property solutions through Mapiles Realty Corporate H.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link className="btn bg-white text-primary hover:bg-white/90" href="/real-estate-for-msmes/find-property">Find a Property</Link>
              <Link className="btn border-2 border-white text-white hover:bg-white/10" href="/real-estate-for-msmes/find-property#property-form">Talk to a Property Specialist</Link>
              <a className="btn border-2 border-white/50 text-white hover:bg-white/10" href="https://www.mapiles.ai/" target="_blank" rel="noopener noreferrer">Explore Mapiles AI ↗</a>
            </div>
          </div>
          <aside className="rounded-3xl bg-white p-4 text-fg shadow-2xl sm:p-8">
            <p className="text-xs font-extrabold uppercase tracking-[.18em] text-ok">PLACE partner</p>
            <div className="mt-3 rounded-2xl border border-line bg-white p-2 sm:p-4">
              <Image src="/partners/mapiles-realty-corporate-h.png" alt="Mapiles Realty Corporate H" width={560} height={560} priority className="mx-auto h-auto max-h-24 w-auto object-contain sm:max-h-72" />
            </div>
            <p className="mt-3 text-sm leading-6 text-muted"><strong data-real-estate-partner>{RE_PARTNER_LINE}</strong> Clients, property owners, referral partners and career applicants who join here are all handled by their team. FLAME PH and Mapiles Realty remain independent organizations.</p>
          </aside>
        </div>
      </section>

      {live.length > 0 && (
        <section className="container-x pt-8 lg:pt-16" aria-labelledby="properties-now-title" data-properties-now>
          <h2 id="properties-now-title" className="text-3xl font-extrabold text-primary sm:text-4xl">Properties you can ask about now</h2>
          <p className="mt-3 max-w-3xl text-muted">Posted by Mapiles Realty Corporate H. Open one to see the photos and ask in chat.</p>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{live.slice(0, 3).map((p) => <li key={p.code}><PropertyCard p={p} /></li>)}</ul>
          {live.length > 3 && <p className="mt-5"><Link href={PROPERTIES_PATH} className="btn btn-outline min-h-12 w-full sm:w-auto">See all {live.length.toLocaleString("en-PH")} properties</Link></p>}
        </section>
      )}

      <section className="container-x py-8 lg:py-16" aria-labelledby="property-needs-title">
        <p className="font-bold text-ok">Property needs directory</p>
        <h2 id="property-needs-title" className="mt-2 text-3xl font-extrabold text-primary sm:text-4xl">What Kind of PLACE Does Your Business Need?</h2>
        <p className="mt-3 max-w-3xl text-muted">Tell us your requirement. Availability is never guaranteed, and every option should be verified before any decision.</p>
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
          {NEEDS.map(([icon, title, text]) => (
            <li key={title}>
              <Link className="card flex h-full min-h-28 flex-col p-3 hover:border-primary sm:p-5" href={propertyHref(title)}>
                <span aria-hidden className="text-2xl sm:text-3xl">{icon}</span>
                <span className="mt-2 font-extrabold leading-snug text-primary [overflow-wrap:anywhere]">{title}</span>
                <span className="mt-1 hidden flex-1 text-sm text-muted sm:block">{text}</span>
                <span className="mt-auto pt-2 text-sm font-bold text-primary underline">Ask for options</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-y border-line bg-bg-soft">
        <div className="container-x py-8 lg:py-16">
          <div className="mx-auto max-w-3xl text-center">
            <p className="font-bold text-flame-strong">Six ways to start</p>
            <h2 className="mt-2 text-3xl font-extrabold text-primary sm:text-4xl">How Can We Help You Today?</h2>
            <p className="mt-3 text-muted">Choose the path that describes what you actually need.</p>
          </div>
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:mt-9 sm:gap-5 lg:grid-cols-3" data-journeys>
            {JOURNEYS.map((j) => (
              <li key={j.title}>
                <Link href={j.href} className="card group flex h-full flex-col overflow-hidden hover:border-primary hover:shadow-md">
                  <Image src={`/real-estate/${j.image}.webp`} alt={j.alt} width={900} height={600} sizes="(min-width: 1024px) 380px, 50vw" className="aspect-[3/2] w-full object-cover" />
                  <span className="flex flex-1 flex-col p-3 sm:p-6">
                    <span className={`hidden w-fit rounded-full px-3 py-1 text-xs font-extrabold sm:block ${j.tone}`}>{j.tag}</span>
                    <span className="block font-extrabold leading-snug text-primary sm:mt-4 sm:text-2xl">{j.title}</span>
                    <span className="mt-3 hidden flex-1 text-muted sm:block">{j.text}</span>
                    <span className="mt-auto pt-3 text-sm font-bold text-primary underline sm:mt-5 sm:rounded-xl sm:bg-primary sm:px-4 sm:py-3 sm:text-center sm:text-base sm:text-white sm:no-underline sm:group-hover:bg-primary/90">{j.cta}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <MapilesSignUp className="mx-auto mt-6 max-w-3xl" />
          <div className="mx-auto mt-5 max-w-3xl"><RealEstateTrack /></div>
          <p className="mx-auto mt-5 max-w-3xl text-center text-sm text-muted">Referring someone does not make anyone a licensed broker or accredited salesperson, and no payment is promised here.</p>
        </div>
      </section>

      <section className="border-b border-line">
        <details className="group">
          <summary className="container-x flex min-h-14 cursor-pointer items-center justify-between gap-3 py-3 text-lg font-extrabold text-primary">
            Why PLACE matters, and how the ecosystem helps
            <span aria-hidden className="shrink-0 text-2xl group-open:rotate-45">+</span>
          </summary>
          <section className="container-x py-8 lg:py-16">
            <div className="mx-auto max-w-3xl text-center">
              <p className="font-bold text-flame-strong">Why PLACE matters</p>
              <h2 className="mt-2 text-3xl font-extrabold text-primary sm:text-4xl">Every Business Needs the Right Place</h2>
              <p className="mt-4 text-lg text-muted">A strong community, a good business idea, useful technology and access to customers all matter. Many businesses also need the right physical place to operate and grow.</p>
            </div>
            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {WHY.map(([title, text], index) => (
                <article key={title} className="card p-6">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-ok-soft font-extrabold text-ok">{index + 1}</span>
                  <h3 className="mt-4 text-lg font-extrabold">{title}</h3>
                  <p className="mt-2 text-muted">{text}</p>
                </article>
              ))}
            </div>
          </section>
          <EcosystemJourney />
        </details>
      </section>

      <section className="bg-primary text-white">
        <div className="container-x grid gap-6 py-8 lg:grid-cols-2 lg:items-center lg:py-16">
          <div><p className="font-bold text-[#9ee6bd]">Technology-assisted discovery</p><h2 className="mt-2 text-3xl font-extrabold sm:text-4xl">Smarter Property Discovery with Mapiles AI</h2><p className="mt-4 text-white/80">Explore public tools for property matching, search, project information, developer discovery, comparison and site-visit scheduling.</p><p className="mt-3 text-sm text-white/65">You will leave FLAME PH and become subject to Mapiles Realty&apos;s applicable terms and privacy policy.</p><a className="btn mt-6 bg-white text-primary" href="https://www.mapiles.ai/" target="_blank" rel="noopener noreferrer">Explore Mapiles AI ↗</a></div>
          <div className="rounded-3xl bg-white/10 p-7"><h3 className="text-xl font-extrabold">Clear, careful positioning</h3><p className="mt-3 text-white/80">Mapiles Realty began in 2014 and has expanded its real-estate sales and marketing presence beyond Central Luzon. Its direction includes PropTech and AI-assisted discovery. FLAME PH does not copy property inventory without an approved data-sharing arrangement.</p></div>
        </div>
      </section>

      <section className="container-x py-8 lg:py-16">
        <p className="font-bold text-flame-strong">Grow with Mapiles Realty Corporate H</p>
        <h2 className="mt-2 text-3xl font-extrabold text-primary">Choose the appropriate pathway</h2>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Affiliate / Referral Partner", "Start through your network.", "/real-estate-for-msmes/referral-partner", "Explore Referral Program"],
            ["Marketing Associate", "Develop property marketing skills.", careerHref("marketing-associate"), "Apply as Marketing Associate"],
            ["Professional Sales Path", "Build toward appropriate accreditation and professional development.", "/real-estate-for-msmes/careers", "Explore Sales Career"],
            ["Sales Manager", "For qualified sales leaders interested in developing a team.", careerHref("sales-manager"), "Apply as Sales Manager"],
          ].map(([title, text, href, label]) => <article key={title} className="card flex flex-col p-5"><h3 className="font-extrabold text-primary">{title}</h3><p className="mt-2 flex-1 text-sm text-muted">{text}</p><Link className="mt-2 inline-flex min-h-11 items-center font-bold text-primary hover:underline" href={href}>{label} →</Link></article>)}
        </div>
        <p className="mt-7 text-center"><span className="text-muted">Not looking for a career? </span><Link className="inline-flex min-h-11 items-center font-bold text-primary underline" href="/real-estate-for-msmes/find-property">Find a Property Instead</Link></p>
        <div className="mt-10"><RealEstateDisclaimer /></div>
      </section>
    </>
  );
}
