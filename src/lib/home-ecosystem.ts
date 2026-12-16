// Signed-in Home, "FLAME PH Ecosystem" section (owner, 16 Dec 2026): updates about the four ecosystem sites, tips on
// how to use the parts of flameph.org, and the flagship programs. Fixed content with existing pictures from /public;
// every link is an existing page (or the /go screen for MarketplacePH and NegosyoDepot). No database.

import { goHref } from "./ecosystem";

export type HomeCard = { key: string; title: string; text: string; href: string; cta: string; image: string; tag?: string; external?: boolean; contain?: boolean };

/** The four ecosystem web apps, with what each one is for today. */
export const ECOSYSTEM_UPDATES: HomeCard[] = [
  {
    key: "flameph", tag: "FLAMEPH.org", title: "Your MSME community and business tools",
    text: "Post updates, join group orders, message suppliers and buyers, and use free calculators, toolkits and Flame POS.",
    href: "/workspace", cta: "Open my workspace", image: "/ecosystem/flameph-msme-hero.png",
  },
  {
    key: "marketplaceph", tag: "MarketplacePH.com", title: "Sell online, find customers and hire",
    text: "List your products and services, set up your storefront, post jobs and find applicants. Opens with your FLAME PH sign-in.",
    href: goHref("marketplaceph", "/my/listings", "to open your storefront", "/home"), cta: "Open my storefront", image: "/ecosystem/marketplaceph-logo.png", contain: true,
  },
  {
    key: "negosyodepot", tag: "NegosyoDepot.com", title: "Negosyo packages, franchises and B2B suppliers",
    text: "Buy, sell or pasalo a business, find franchises, distributorships and B2B suppliers, and Fulfillment by MSMEs.",
    href: goHref("negosyodepot", "/", "to find packages and suppliers", "/home"), cta: "Visit NegosyoDepot", image: "/ecosystem/negosyodepot-logo.png", contain: true,
  },
  {
    key: "managerspizza", tag: "ManagersPizza.com", title: "Pizza business and Manager/CEO training",
    text: "Pizza business opportunities, and the apprenticeship and management trainee program for future managers and CEOs.",
    href: "https://www.managerspizza.com", cta: "Visit Manager's Pizza", image: "/ecosystem/managers-pizza-logo.png", contain: true, external: true,
  },
];

/** Tips on using the different parts of flameph.org. */
export const HOW_TO_TIPS: HomeCard[] = [
  { key: "post", title: "Post about your business", text: "Tap “What's on your mind?” to share a product, an offer or a question with photos or a video.", href: "/new-post", cta: "Write a post", image: "/heroes/home-needs-grow-brand.png" },
  { key: "listing", title: "Get listed in the Business Directory", text: "Your free listing lets members and visitors find you by industry and city.", href: "/account/business", cta: "Edit my listing", image: "/heroes/free-benefits-directory-listing.png" },
  { key: "group", title: "Save with Group Orders", text: "Join members who need the same supplies and ask suppliers for a bulk price together.", href: "/group-order", cta: "See group orders", image: "/heroes/home-flameph-shared-costs.png" },
  { key: "members", title: "Find suppliers and buyers", text: "Search members by industry, city and chapter, then send them a message.", href: "/members", cta: "Find members", image: "/heroes/home-needs-find-suppliers.png" },
  { key: "chapter", title: "Join your local chapter", text: "Meet MSMEs near you at chapter meetups, workshops and group posts.", href: "/chapters", cta: "See chapters", image: "/heroes/home-needs-join-chapter.png" },
  { key: "ai", title: "Ask Ka-FLAME AI", text: "Get quick business help in Taglish: pricing, permits, marketing ideas and more.", href: "/bizconsult-ai", cta: "Ask Ka-FLAME", image: "/heroes/free-benefits-ka-flame-ai.png" },
  { key: "learn", title: "Learn with free courses and webinars", text: "Short lessons and webinars on selling, cash flow, permits and loans.", href: "/academy", cta: "Start learning", image: "/heroes/free-benefits-learning-hub.png" },
  { key: "tools", title: "Use the free calculators", text: "Work out price, margin, break-even and cash flow in seconds.", href: "/business-calculators", cta: "Open calculators", image: "/heroes/learning-cash-flow.png" },
];

/** FLAME PH flagship programs (same programs as the home page Quick look). */
export const FLAGSHIP_PROGRAMS: HomeCard[] = [
  { key: "fulfillment", tag: "Coming soon", title: "Micro Fulfillment Hubs", text: "Local MSMEs with space, staff or riders store, pack and deliver orders for other MSMEs.", href: "/fulfillment", cta: "Learn more", image: "/heroes/home-flameph-business-flow.png" },
  { key: "sugpuin", tag: "Free workshops", title: "Sugpuin ang Kahirapan Through Entrepreneurship", text: "Free workshops on starting small, budgeting, pricing and selling, plus AI Tools for Business seminars.", href: "/workshops", cta: "See workshops", image: "/heroes/advocacy-workshop-livelihood.png" },
  { key: "manager-ceo", tag: "Training", title: "Manager/CEO Training Program", text: "Apprenticeship and management trainee program through Manager's Pizza and FLAME PH partners.", href: "/manager-ceo-training", cta: "Learn more", image: "/heroes/advocacy-workshop-pizza-training.png" },
  { key: "chapter-builder", tag: "Volunteer", title: "Chapter Builders in every city", text: "Lead local workshops, group orders and meetups in your city or town, with tools and support from FLAME PH.", href: "/get-involved/chapter-builder", cta: "Become a builder", image: "/heroes/advocacy-workshop-chapter-day.png" },
];
