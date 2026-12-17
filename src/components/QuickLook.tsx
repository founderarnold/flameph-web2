import Link from "next/link";
import * as I from "@/components/icons";
import { StatusBadge, type Status } from "@/components/StatusBadge";
import { goHref } from "@/lib/ecosystem";
import { AWARD_TYPES } from "@/lib/forms";
import { HomeReachTeaser } from "@/components/community/HomeCommunities";

/**
 * "Quick look" for first-time visitors, placed right below the home page hero.
 * It explains in one screenful what FLAME PH is, who it is for, the core features (each linked to the page
 * that already exists), and why to help build a chapter in every city and municipality.
 * Copy follows the pitch deck and business model (Nov 2026): plans are described as plans, never as results,
 * and nothing here promises earnings or investment gains.
 */

type Feature = { title: string; text: string; href?: string; icon: React.ReactNode; status?: Status; members?: boolean };
type Flagship = Feature & { href: string; extra: React.ReactNode; links: { href: string; label: string; primary?: boolean }[] };

const WHO = [
  "Founders", "MSMEs", "Aspiring entrepreneurs", "Community builders", "Manufacturers", "Suppliers",
  "Professional services", "Volunteer speakers", "IT experts", "Organizational leaders", "Cooperative founders",
  "Career professionals", "B2B companies", "Overseas Filipinos",
];

const FLAGSHIPS: Flagship[] = [
  {
    title: "Micro Fulfillment Hubs",
    text: "Fulfillment by MSMEs: qualified local businesses with space, staff or riders help other MSMEs store, pack and deliver orders, instead of everyone renting a warehouse alone. We are starting with a small pilot.",
    href: "/fulfillment", icon: <I.IconBox />, status: "soon",
    extra: (
      <span className="mt-4 grid gap-3 sm:grid-cols-2">
        <span className="block rounded-xl bg-white/80 p-3">
          <span className="block text-sm font-extrabold text-primary">For MSME brands</span>
          <span className="mt-1 block text-sm leading-5 text-muted">A nationwide distribution channel through local hubs, aiming for a fraction of the cost of going through big supermarkets and mini grocery chains.</span>
        </span>
        <span className="block rounded-xl bg-white/80 p-3">
          <span className="block text-sm font-extrabold text-primary">For hub operators</span>
          <span className="mt-1 block text-sm leading-5 text-muted">Put your extra space, staff or riders to work and earn service fees by storing, packing and delivering for other MSMEs.</span>
        </span>
      </span>
    ),
    links: [{ href: "/fulfillment/waitlist", label: "Join the waitlist", primary: true }, { href: "/fulfillment", label: "Learn more" }],
  },
  {
    title: "Sugpuin ang Kahirapan Through Entrepreneurship",
    text: "Free educational workshops on starting small, budgeting, pricing and selling, plus “AI Tools for Business” seminars that show simple AI and digital tools for marketing, customer service and planning.",
    href: "/workshops", icon: <I.IconMic />, status: "live",
    extra: (
      <>
      <span className="mt-4 block rounded-xl border-l-4 border-flame bg-white/80 p-3">
        <span className="block text-sm font-extrabold text-flame-strong">The principle: FLAME PH “Learn More to Earn More”</span>
        <span className="mt-1 block text-sm italic leading-5 text-fg">“Teach people to fish to feed them for a lifetime, instead of just giving them a fish that will feed them for a day.”</span>
      </span>
      <span className="mt-3 grid gap-3 sm:grid-cols-2">
        <Link href="/workshops/request" className="block rounded-xl bg-white/80 p-3 hover:ring-2 hover:ring-primary">
          <span className="block text-sm font-extrabold text-primary">For LGUs and communities →</span>
          <span className="mt-1 block text-sm leading-5 text-muted">Partner with FLAME PH to hold entrepreneurship workshops and trainings in your city, town or barangay.</span>
        </Link>
        <Link href="/workshops/join" className="block rounded-xl bg-white/80 p-3 hover:ring-2 hover:ring-primary">
          <span className="block text-sm font-extrabold text-primary">For experts and seasoned entrepreneurs →</span>
          <span className="mt-1 block text-sm leading-5 text-muted">Volunteer as a workshop speaker or mentor and share what you know from your industry.</span>
        </Link>
      </span>
    </>
    ),
    links: [{ href: "/workshops/gallery", label: "See the workshops", primary: true }, { href: "/trainings-webinars", label: "AI Tools for Business seminars" }],
  },
];

const FEATURES: Feature[] = [
  { title: "Group ordering", text: "Buy supplies together for better prices. A FLAME PH Authorized Partner consolidates group orders, coordinates with suppliers and accepts downpayments for bulk orders, so one cancellation does not ruin the whole group order for other MSMEs. FLAME PH itself never holds your money.", href: "/deals", icon: <I.IconCart />, status: "live" },
  { title: "Shared cost on common services", text: "Share the cost of services every MSME needs: legal consultation and legal services, tax compliance, accounting and bookkeeping, logistics, trucking and shipping, digital marketing, online systems and other essentials for day-to-day operations.", href: "/benefits", icon: <I.IconHands /> },
  { title: "MSME toolkits", text: "Free guides, templates, checklists and real samples you can copy, with ideas on tools and shortcuts that lighten your day-to-day workload, plus links to the official agencies.", href: "/resources", icon: <I.IconFile />, status: "live" },
  { title: "Business calculators", text: "Work out pricing, margin, break-even, cash flow, payroll, inventory and more in seconds, with reminders on the numbers each department should watch to avoid losses.", href: "/business-calculators", icon: <I.IconCalc />, status: "live" },
  { title: "Free Basic POS", text: "Sell, track inventory and see your daily sales with FLAME POS.", href: "/pos", icon: <I.IconPos />, status: "live" },
  { title: "Digital dashboards", text: "Your business page, mini-website, inbox, leads and tools in one workspace.", href: "/workspace", icon: <I.IconChart />, members: true },
  { title: "AI Tools for Business", text: "Ask Ka-FLAME AI in Taglish, and join seminars on using AI for your business.", href: "/trainings-webinars", icon: <I.IconSpark />, status: "beta" },
  { title: "MarketplacePH.com", text: "List products and services, find customers, jobs and applicants.", href: goHref("marketplaceph", "/", "to sell and find customers"), icon: <I.IconStore /> },
  { title: "NegosyoDepot.com", text: "The go-to place for selling, buying or pasalo of a business; master franchisors and would-be franchisees; negosyo packages, distributorships and dealerships; and B2B suppliers and B2B services.", href: goHref("negosyodepot", "/", "to find packages and suppliers"), icon: <I.IconAward /> },
  { title: "Real Estate for MSMEs", text: "Find store space, commercial areas, warehouses, buildings, and production or commissary spaces; lease, sell or buy property; and other real estate needs of MSMEs, with Corporate H.", href: "/real-estate-for-msmes", icon: <I.IconHome /> },
  { title: "Manager/CEO Training Program", text: "Apprenticeship and management trainee program for future managers and CEOs, through Manager's Pizza (www.managerspizza.com) and FLAME PH partners.", href: "/manager-ceo-training", icon: <I.IconId /> },
  { title: "More opportunities", text: "Grants, trade fairs, buyer requests and B2B partnerships for business owners, professionals and companies.", href: "/opportunities", icon: <I.IconBriefcase /> },
];

const STEPS: { title: string; text: string; href?: string }[] = [
  { title: "Join free", text: "Create your FLAME PH account and business profile in a few minutes.", href: "/join" },
  { title: "Gather your community", text: "Invite MSMEs, suppliers, professionals and leaders in your city or municipality." },
  { title: "Volunteer as Chapter Builder in Your City/Town", text: "Lead local workshops, group orders and meetups, with tools and support from FLAME PH.", href: "/get-involved/chapter-builder#builder" },
  { title: "Volunteer as FLAME PH Meetup Venue", text: "Own a café, store, office or function room? Host chapter meetups and workshops, and get your place known to local entrepreneurs.", href: "/get-involved/chapter-builder#venue" },
  { title: "Volunteer as Resource Speaker/Mentor for MSMEs", text: "Share your know-how in your industry or field. Join the waitlist of speakers and mentors for workshops and chapters in your area.", href: "/get-involved/speaker-mentor" },
  { title: "Join as Partner or Sponsor a Workshop", text: "LGUs, agencies, companies, schools and NGOs can co-host, fund or give in-kind support so more MSMEs can learn for free.", href: "/get-involved/workshop-partner" },
];

const FEATURED: { title: string; text: string; icon: React.ReactNode }[] = [
  { title: "Featured FLAME PH Partner of the Day", text: "A daily shout-out to a partner helping MSMEs save money, sell more or learn faster.", icon: <I.IconSpark /> },
  { title: "Featured FLAME PH Partner of the Week", text: "A partner whose offer, service or support made a difference for members this week.", icon: <I.IconCalendar /> },
  { title: "Featured FLAME PH Partner of the Month", text: "Our standout partner of the month, with the story of how they helped MSMEs grow.", icon: <I.IconHands /> },
  { title: "Featured FLAME PH Partner of the Year", text: "The partner with the biggest year-long impact on Filipino MSMEs and chapters.", icon: <I.IconAward /> },
  { title: "Featured MSME in Luzon", text: "A Luzon business whose products, grit and growth inspire other negosyantes.", icon: <I.IconStore /> },
  { title: "Featured MSME in Visayas", text: "A Visayas business making its mark locally and beyond.", icon: <I.IconStore /> },
  { title: "Featured MSME in Mindanao", text: "A Mindanao business proving that great products can come from anywhere.", icon: <I.IconStore /> },
  { title: "Featured MSME Operating Overseas", text: "A Filipino-owned business serving customers abroad and carrying Filipino brands to the world.", icon: <I.IconGlobe /> },
  { title: "Featured Resource Speaker", text: "A speaker whose talk helped workshop participants start or improve their business.", icon: <I.IconMic /> },
  { title: "Featured FLAME PH Mentor for MSMEs", text: "A mentor who gave time and know-how to guide MSMEs to better decisions.", icon: <I.IconUsers /> },
  { title: "Featured Partner LGU of the Month", text: "A city, municipality or barangay that opened its doors to workshops and chapters.", icon: <I.IconMap /> },
  { title: "Featured NGA Partner of the Month", text: "A national government agency that brought programs, training or support to MSMEs.", icon: <I.IconId /> },
  { title: "Featured NGO Partner of the Month", text: "A non-government organization or foundation that helped families earn through enterprise.", icon: <I.IconHeart /> },
  { title: "Featured Brand Partner of the Month", text: "A brand that offered fair deals, sponsorships or market access to FLAME PH members.", icon: <I.IconCart /> },
];

const AWARD_TEXT: Record<string, string> = {
  "MSME Awardee": "Recognize a small business for resilience, innovation, job creation, or women-led or youth-led enterprise.",
  "LGU Partner Awardee for NCR": "A Metro Manila city or municipality that championed MSMEs and entrepreneurship programs.",
  "LGU Partner Awardee for North Luzon": "An LGU in Ilocos, Cordillera or Cagayan Valley that opened doors for local MSMEs.",
  "LGU Partner Awardee for Central Luzon": "A Central Luzon LGU that hosted workshops, chapters or livelihood programs.",
  "LGU Partner Awardee for South Luzon": "An LGU in CALABARZON, MIMAROPA or Bicol that helped local businesses grow.",
  "LGU Partner Awardee for Visayas": "A Visayas LGU that made it easier for its people to start and grow a business.",
  "LGU Partner Awardee for Mindanao": "A Mindanao LGU that empowered entrepreneurs in its communities.",
  "Brand Partner Awardee": "A brand that gave fair deals, sponsorships or market access to MSMEs.",
  "Resource Speaker Awardee": "A speaker who shared practical knowledge that changed how participants do business.",
  "FLAME PH Mentor Awardee": "A mentor who consistently guided MSMEs with time, patience and expertise.",
  "International Organization Partner Awardee": "An international organization that supported Filipino MSMEs with programs, funding or markets.",
};

function Tile({ f }: { f: Feature }) {
  return (
    <Link href={f.href ?? "/join"} className="card group flex h-full items-start gap-3 p-4 transition-colors hover:border-primary">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary [&>svg]:h-5 [&>svg]:w-5">{f.icon}</span>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-bold leading-snug text-fg group-hover:text-primary">{f.title}</span>
          {f.members && <span className="rounded-full bg-bg-soft px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted">Members</span>}
        </span>
        <span className="mt-1 block text-sm leading-5 text-muted">{f.text}</span>
      </span>
    </Link>
  );
}

/** afterSpotlight (Workshop Pilot Phase 7): the Workshop Sponsor Spotlight slot, placed right below the FLAME PH
 *  Spotlight. It renders nothing unless that placement is switched on and a featured sponsor card is approved. */
export function QuickLook({ afterSpotlight }: { afterSpotlight?: React.ReactNode } = {}) {
  return (
    <section id="quick-look" aria-labelledby="quick-look-h" className="border-b border-line bg-white">
      <div className="container-x py-10 sm:py-14">
        {/* Community Reach Phase 5: one-line total, right below the hero (hidden until a community is counted). */}
        <HomeReachTeaser />
        {/* What FLAME PH is, and who it is for */}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-12">
          <div>
            <p className="inline-block rounded-full bg-flame-soft px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-flame-strong">Quick look · Bago ka lang dito?</p>
            <h2 id="quick-look-h" className="mt-4 text-3xl font-extrabold leading-tight text-primary sm:text-4xl">
              Pagaanin ang pagnenegosyo. <span className="text-[#e20b24]">Sama-sama sa pag-asenso.</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#24324a] sm:text-lg">
              <strong>FLAME PH</strong> is a Filipino MSME ecosystem that lightens the weight of doing business. Instead of paying for many separate services alone, members learn together, order together, share costs and open doors as one community.
            </p>
            <p className="mt-3 text-base leading-7 text-[#24324a] sm:text-lg">
              Our advocacy: build a FLAME PH chapter in <strong>every city and municipality in the Philippines</strong>, and in Filipino communities overseas, so no negosyante has to grow alone.
            </p>
          </div>
          <div className="rounded-3xl bg-[#f4f8ff] p-5 sm:p-6">
            <p className="font-display text-sm font-extrabold uppercase tracking-[.12em] text-primary">Para kanino ito?</p>
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Who FLAME PH is for">
              {WHO.map((w) => <li key={w} className="rounded-full border border-line bg-white px-3 py-1.5 text-sm font-semibold text-fg">{w}</li>)}
            </ul>
            <p className="mt-4 text-sm leading-6 text-muted">Whether you are starting your first small business or running a company that serves MSMEs, there is a place for you here.</p>
          </div>
        </div>

        {/* Flagship programs */}
        <h3 className="mt-10 font-display text-sm font-extrabold uppercase tracking-[.12em] text-flame-strong">Flagship programs</h3>
        <ul className="mt-3 grid gap-4 md:grid-cols-2">
          {FLAGSHIPS.map((f) => (
            <li key={f.title} className="flex h-full flex-col rounded-2xl border border-line bg-gradient-to-br from-primary-soft/70 to-white p-5 sm:p-6">
              <span className="flex items-start justify-between gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-white [&>svg]:h-6 [&>svg]:w-6">{f.icon}</span>
                {f.status && <StatusBadge status={f.status} />}
              </span>
              <Link href={f.href} className="mt-4 block text-xl font-extrabold leading-tight text-primary hover:underline">{f.title}</Link>
              <span className="mt-2 block text-[15px] leading-6 text-muted">{f.text}</span>
              {f.extra}
              <span className="mt-auto flex flex-wrap gap-2 pt-5">
                {f.links.map((l) => <Link key={l.href} href={l.href} className={`btn rounded-full px-5 ${l.primary ? "btn-flame" : "btn-outline"}`}>{l.label} →</Link>)}
              </span>
            </li>
          ))}
        </ul>

        {/* Core features */}
        <h3 className="mt-10 font-display text-sm font-extrabold uppercase tracking-[.12em] text-flame-strong">Core features of the FLAME PH ecosystem for MSMEs</h3>
        <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {FEATURES.map((f) => <li key={f.title}><Tile f={f} /></li>)}
        </ul>

        {/* Why build a chapter + call to action */}
        <div className="mt-10 overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[#0047b3] to-[#0a2f6b] text-white">
          <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
            <div>
              <p className="font-display text-sm font-bold uppercase tracking-wider text-gold">Join the movement</p>
              <p className="mt-2 text-2xl font-extrabold leading-tight sm:text-4xl">Build a better business environment for every Filipino MSME.</p>
              <p className="mt-4 text-base leading-7 text-white/90">
                One business alone pays full price. A chapter of businesses can buy together, train together and refer each other. Help us grow chapters city by city, municipality by municipality, here and abroad. Kapag sama-sama, mas magaan.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/join" className="btn rounded-full bg-[#c00a0a] px-7 text-lg text-white shadow-lg hover:bg-[#a30808]">Join FLAME PH Free →</Link>
                <Link href="/workshops/request" className="btn h-auto rounded-full bg-[#c00a0a] px-7 py-3 text-left text-lg leading-snug text-white shadow-lg hover:bg-[#a30808]">Request workshop in our community/area →</Link>
                <Link href="/get-involved/chapter-builder#builder" className="btn rounded-full bg-white/15 px-7 text-lg text-white hover:bg-white/25">Build a chapter in your area</Link>
                <Link href="/get-involved/chapter-builder#venue" className="btn rounded-full bg-white/15 px-7 text-lg text-white hover:bg-white/25">Volunteer as Meetup Venue for MSMEs</Link>
              </div>
              <p className="mt-4 text-sm text-white/75">Free to join. <Link href="/chapters" className="font-semibold text-white underline">See chapters near you</Link>.</p>
            </div>
            <ol className="grid gap-3">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  {(() => {
                    const inner = <>
                      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold font-display text-lg font-extrabold text-[#0a2f6b]">{i + 1}</span>
                      <span><span className="block font-bold">{s.title}{s.href && <span aria-hidden> →</span>}</span><span className="mt-0.5 block text-sm leading-5 text-white/85">{s.text}</span></span>
                    </>;
                    const cls = "flex items-start gap-4 rounded-2xl bg-white/10 p-4";
                    return s.href ? <Link href={s.href} className={`${cls} transition-colors hover:bg-white/20`}>{inner}</Link> : <div className={cls}>{inner}</div>;
                  })()}
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Featured spotlights */}
        <div className="mt-12">
          <p className="font-display text-sm font-extrabold uppercase tracking-[.12em] text-flame-strong">FLAME PH Spotlight</p>
          <h3 className="mt-1 text-2xl font-extrabold text-primary sm:text-3xl">Featured partners, MSMEs and volunteers</h3>
          <p className="mt-2 max-w-3xl text-muted">We celebrate the people and organizations who make the ecosystem work. Featured picks will appear here as they are announced. Join, partner or volunteer, and you could be next.</p>
          <MoreCards
            items={FEATURED.map((f) => (
              <li key={f.title} className="card flex h-full items-start gap-3 p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-warn-soft text-warn [&>svg]:h-5 [&>svg]:w-5">{f.icon}</span>
                <span className="min-w-0">
                  <span className="block font-bold leading-snug">{f.title}</span>
                  <span className="mt-1 block text-sm leading-5 text-muted">{f.text}</span>
                </span>
              </li>
            ))}
          />
        </div>
        {afterSpotlight}

        {/* Annual awards */}
        <div className="mt-12 rounded-3xl bg-[#fff8e6] p-5 sm:p-8">
          <p className="font-display text-sm font-extrabold uppercase tracking-[.12em] text-flame-strong">Pagkilala sa galing</p>
          <h3 className="mt-1 text-2xl font-extrabold text-primary sm:text-3xl">FLAME PH Annual Awards for MSMEs and Partners</h3>
          <p className="mt-2 max-w-3xl text-[#24324a]">Every year, FLAME PH honors the MSMEs who show resilience and innovation, and the LGUs, brands, speakers, mentors and organizations who help them grow. Know someone who deserves it? Nominate them below.</p>
          <MoreCards
            items={AWARD_TYPES.map((a) => (
              <li key={a}>
                <Link href={`/get-involved/nominate?award=${encodeURIComponent(a)}#form`} className="card group flex h-full items-start gap-3 p-4 transition-colors hover:border-primary">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/20 text-[#8a5a00] [&>svg]:h-5 [&>svg]:w-5"><I.IconAward /></span>
                  <span className="min-w-0">
                    <span className="block font-bold leading-snug group-hover:text-primary">Nominate {/^[AEIOU]/.test(a) ? "an" : a.startsWith("FLAME") ? "a" : /^(MSME|LGU)/.test(a) ? "an" : "a"} {a} →</span>
                    <span className="mt-1 block text-sm leading-5 text-muted">{AWARD_TEXT[a]}</span>
                  </span>
                </Link>
              </li>
            ))}
          />
          <Link href="/awards" className="mt-5 inline-flex min-h-11 items-center font-semibold text-primary underline">About the Annual Awards →</Link>
        </div>
      </div>
    </section>
  );
}

/** Shows the first `show` cards; the rest open with a "View more" button (works without JavaScript). */
function MoreCards({ items, show = 3 }: { items: React.ReactNode[]; show?: number }) {
  const grid = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";
  const rest = items.slice(show);
  return (
    <>
      <ul className={`mt-5 ${grid}`}>{items.slice(0, show)}</ul>
      {rest.length > 0 && (
        <details className="group mt-3">
          <summary className="btn btn-outline min-h-11 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">View more ({rest.length} more)</span>
            <span className="hidden group-open:inline">View less</span>
          </summary>
          <ul className={`mt-3 ${grid}`}>{rest}</ul>
        </details>
      )}
    </>
  );
}
