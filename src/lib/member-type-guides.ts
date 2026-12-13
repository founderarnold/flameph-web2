// "Where to start" for each profile type: a short path on FLAME PH from connecting locally to growing nationally and
// beyond. Every link is an existing page or an allowlisted /go link to MarketplacePH or NegosyoDepot (REUSE only).
import { goHref } from "@/lib/ecosystem";
import type { MemberType } from "@/lib/investor";

export type GuideLink = { label: string; href: string; why: string };
export type Guide = { title: string; intro: string; note?: string; steps: GuideLink[] };

export const MEMBER_TYPE_GUIDES: Record<MemberType, Guide> = {
  business: {
    title: "Grow your business with FLAME PH",
    intro: "Get found, sell more and learn from other owners near you.",
    steps: [
      { label: "List your business for free", href: "/account/business", why: "Free directory listing and mini-website" },
      { label: "Find a chapter near you", href: "/chapters", why: "Meet other owners in your province" },
      { label: "Join a Group Order", href: "/deals", why: "Buy together with other members" },
      { label: "Sell on MarketplacePH", href: goHref("marketplaceph", "/sell/new", "to sell your products"), why: "Reach buyers across the Philippines" },
    ],
  },
  aspiring_entrepreneur: {
    title: "Start your business, step by step",
    intro: "Still employed? That's a good place to start from. Learn first, test small, then grow.",
    steps: [
      { label: "Ano ang gusto mong gawin ngayon?", href: "/start", why: "Answer a few questions and get your first steps" },
      { label: "Take a free course in the Academy", href: "/academy", why: "Basics of starting and running a business" },
      { label: "Ask Ka-FLAME AI", href: "/bizconsult-ai", why: "Ask about costs, permits and ideas, anytime" },
      { label: "Browse business and franchise packages", href: goHref("negosyodepot", "/#/explore", "to compare starter packages"), why: "Ready-to-start packages on NegosyoDepot" },
      { label: "Manager / CEO Training Program", href: "/manager-ceo-training", why: "Train to run a business while you keep your job" },
      { label: "Workshops and webinars", href: "/workshops", why: "Learn with other aspiring owners" },
    ],
  },
  professional_expert: {
    title: "Offer your expertise to MSMEs",
    intro: "Let business owners find you, build trust in your local chapter, then serve clients nationwide.",
    note: "If your service needs a PRC or other government licence (for example accounting, law or engineering), offer it only if you hold that licence.",
    steps: [
      { label: "Become an Accredited Partner (Best Offer)", href: "/partner-us", why: "Offer your services to members at a member rate" },
      { label: "Become a Mentor", href: "/get-involved/mentor", why: "Guide business owners and get known" },
      { label: "Become a Resource Speaker", href: "/get-involved/resource-speaker", why: "Speak at workshops and webinars" },
      { label: "Volunteer professional services", href: "/get-involved/professional-services", why: "Help MSMEs and build your track record" },
      { label: "Show your services on a free mini-website", href: "/account/business", why: "A page clients can find and share" },
      { label: "Find projects on MarketplacePH Jobs", href: goHref("marketplaceph", "/jobs", "to find jobs and projects"), why: "Jobs, projects and commissions" },
    ],
  },
  manufacturer_supplier: {
    title: "Supply MSMEs across the country",
    intro: "Get listed, offer member prices, and reach resellers from your province to the whole Philippines.",
    steps: [
      { label: "List your company for free", href: "/account/business", why: "Directory listing and mini-website" },
      { label: "Become an Accredited Supplier (Best Offer)", href: "/partner-us", why: "Offer member prices and get matched with buyers" },
      { label: "Offer a Group Order deal", href: "/deals", why: "Members buy together to meet your minimum order" },
      { label: "Sell on MarketplacePH", href: goHref("marketplaceph", "/sell/new", "to sell your products"), why: "Reach buyers and resellers nationwide" },
      { label: "Get listed as a supplier on NegosyoDepot", href: goHref("negosyodepot", "/#/find", "to find and be found by suppliers"), why: "Where new business owners look for suppliers" },
      { label: "Fulfillment by MSMEs", href: "/fulfillment", why: "Storage, packing and delivery help" },
    ],
  },
  community_leader: {
    title: "Help businesses in your community grow",
    intro: "Bring FLAME PH to your area: start a chapter, host a meetup, or co-host a workshop.",
    note: "\"Community leader\" describes you. It is not a FLAME PH chapter role or title. Chapter roles are given by FLAME PH after you apply.",
    steps: [
      { label: "Become a Chapter Leader", href: "/get-involved/chapter-builder", why: "Start or lead a chapter in your area" },
      { label: "Offer a meetup venue", href: "/get-involved/chapter-builder#venue", why: "Host local business meetups" },
      { label: "Co-host a workshop", href: "/get-involved/workshop-partner", why: "For LGUs, agencies, schools and NGOs" },
      { label: "Find a chapter", href: "/chapters", why: "See chapters near you" },
      { label: "Nominate an MSME", href: "/get-involved/nominate", why: "Recognize a local business" },
      { label: "Support poverty-alleviation programs", href: "/get-involved/poverty-alleviation", why: "Livelihood help for your community" },
    ],
  },
  investor_funder: {
    title: "Meet businesses, the safe way",
    intro: "Every post you make carries the investor warning. FLAME PH never handles money or checks offers.",
    steps: [
      { label: "Send your registration or licence (optional)", href: "/account/profile#registration", why: "An admin checks the regulator's public list" },
      { label: "Find a chapter", href: "/chapters", why: "Meet business owners in person" },
      { label: "Funder finder on NegosyoDepot", href: goHref("negosyodepot", "/#/funder-finder", "to see funder listings"), why: "Where businesses look for funders" },
    ],
  },
};
