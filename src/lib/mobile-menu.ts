// The site menu list, for phones AND computers (navigation Phase 1, owner GO 28 Nov 2026; one shared list, Phase 2, owner GO 29 Nov 2026).
// One list, kept in the code: no database table, no query when the menu opens.
// The phone menu reads SECTIONS directly. The computer header menus (src/content/nav.json) are generated from the same
// links by desktopMenus(): run `node scripts/build-nav.mjs` after changing this file; a test fails if nav.json is out of date.
// Two levels at most: a section, then its links. Every link points at an existing page; tests check this.

import type { Role } from "@/lib/auth";
import type { SignupKey } from "@/lib/role-signups";

/** Icons from src/components/icons.tsx (the site's own icon set). */
export type IconKey = "briefcase" | "spark" | "award" | "book" | "users" | "hands" | "store" | "id" | "home" | "chart" | "globe" | "chat" | "map" | "calc" | "box" | "file";

/**
 * What the page itself asks for (checked by its own guard, not by the menu):
 * "public" no sign-in; "member" sign-in (requireUser, or the /account and /admin sign-in step in src/middleware.ts);
 * "restricted" sign-in plus a role or partner accreditation (requireStaff, or a role check on the page).
 */
export type Access = "public" | "member" | "restricted";

/** Membership tiers, as in the tiers table and profiles.tier. Only Free is available today; no page checks the tier. */
export const TIERS = ["free", "starter", "micro", "neo", "pro", "champion"] as const;
export type Tier = (typeof TIERS)[number];

/** Live unless the page itself shows Beta or Coming soon. */
export type FeatureStatus = "Live" | "Beta" | "Coming soon";

export type MenuLink = {
  label: string;
  href: string;
  /** Members go here instead (same feature, member version), e.g. Group Order. */
  memberHref?: string;
  external?: boolean;
  /** One short line on what the page is for (menu search and the report). */
  description?: string;
  /** Default: the section's icon. */
  icon?: IconKey;
  /** Words people may type in the menu search (English and Filipino). */
  keywords?: string;
  /** Who sees the row in the menu. Default: everyone. The page itself still checks sign-in and roles. */
  who?: "all" | "member" | "visitor";
  /** What the page asks for. Default "public". A test checks this against each page's own guard. */
  access?: Access;
  /** Membership tiers that can use it. Default: every tier (no page checks the tier today). */
  tiers?: Tier[];
  /** Roles (roles table) that see the row. Only for access "restricted"; the page and RLS stay in charge. */
  roles?: Role[];
  /** Roles that don't need this row because a wider one already covers it (e.g. admins see Partner Desk). */
  hideForRoles?: Role[];
  /** Shown only to accredited partners (partner_profiles.status = accredited). */
  accredited?: boolean;
  /** With accredited: only partners accredited in one of these categories (partner_profiles.categories). */
  categories?: PartnerCategory[];
  /** Shown only to members who own at least one business (businesses.owner_id), the MSME brand owners. */
  businessOwner?: boolean;
  /** Shown only to members whose own sign-up (an existing Get Involved form) is for this group: src/lib/role-signups.ts. */
  signup?: SignupKey;
  /** In My FLAME Workspace: hidden for members who already see the same page in My Workspaces (no repeats). */
  dedupeWithWorkspaces?: boolean;
  /** Default "Live". Beta or Coming soon only where the page itself shows that status. */
  status?: FeatureStatus;
  /** Opens in a new tab with no /go/ step (sites outside the /go/ allow-list). */
  newTab?: boolean;
  /** Which computer header menu shows it. Default: its section's menu. false: phone menu only. */
  desk?: DeskKey | false;
  /** A different label on the computer menus (where the old wording is kept). */
  deskLabel?: string;
};

/** The six computer header menus (768px and up). Names and order unchanged since 22 Nov 2026. */
export type DeskKey = "explore" | "benefits" | "opportunities" | "getInvolved" | "partners" | "about";

export type MenuSection = { key: string; label: string; fil: string; icon: IconKey; description: string; keywords?: string; desk: DeskKey | false; links: MenuLink[] };

/**
 * The goal shortcuts: four tiles near the top of the phone menu (Phase 3, owner 29 Nov 2026), under the heading MENU_TITLE.
 * They reuse the 28 homepage goal cards (src/components/EcosystemFrontDoor.tsx), by their titles, plus a few existing
 * pages in GOAL_EXTRAS. No landing page of their own: a tile opens its list of existing pages right in the menu.
 */
export type GoalGroup = { key: string; label: string; text: string; icon: IconKey; cards: string[] };

export const MENU_TITLE = "Ano ang gusto mong gawin?";

export const GOAL_GROUPS: GoalGroup[] = [
  { key: "goal-sales", label: "Increase Sales", icon: "chart", text: "Sell products, find customers and expand distribution.",
    cards: ["Sell My Products", "Find Customers", "Find Digital Marketing Experts", "Grow My Business", "Find Cargo Movers", "Hire People", "Sell a Business"] },
  { key: "goal-expenses", label: "Reduce Expenses", icon: "calc", text: "Group ordering, shared services, free tools and member benefits.",
    cards: ["Find Suppliers", "Find Tax Compliance Assistance", "Find Legal Assistance", "Find Import Assistance", "Find Vehicle Dealers"] },
  { key: "goal-start", label: "Start a Business", icon: "store", text: "Business packages, training and mentorship.",
    cards: ["Start a Business", "Franchise a Business", "Easy Startup for Aspiring Managers", "Find Training", "Get Business Advice", "Find Financing Assistance", "Buy a Business", "Pasalo a Business", "Find Partners or Joint Venture", "Find Business Property", "Find Investment Opportunities"] },
  { key: "goal-income", label: "Earn Extra Income", icon: "briefcase", text: "Jobs, referrals, affiliate opportunities and professional services.",
    cards: ["Find a Job", "Work From Home Jobs", "Earn Extra Income", "Build Portfolio", "Find Business Opportunities"] },
];

/** Existing pages shown first in a goal's list, before its goal cards (no new pages). */
export const GOAL_EXTRAS: Record<string, MenuLink[]> = {
  "goal-sales": [
    { label: "Micro-Fulfillment by MSMEs", href: "/fulfillment", status: "Coming soon", keywords: "distribution padala delivery hub" },
    { label: "Free Mini-Website", href: "/account/business", access: "member", keywords: "website landing page customers" },
    { label: "Free Business Directory", href: "https://pages.flameph.org/directory", external: true, newTab: true, keywords: "directory listing customers" },
  ],
  "goal-expenses": [
    { label: "Group Ordering", href: "/deals", memberHref: "/group-order", keywords: "tipid bulk buy together shared cost" },
    { label: "Free Benefits and Tools", href: "/benefits", keywords: "libre free tipid" },
    { label: "Free Basic POS", href: "/pos", keywords: "pos libre resibo" },
    { label: "Business Calculators", href: "/business-calculators", keywords: "calculator pricing margin" },
    { label: "Member Benefits by Tier", href: "/membership/more-benefits", keywords: "member discounts benefits tiers" },
  ],
  "goal-start": [
    { label: "Find a Mentor", href: "/about/mentors", keywords: "mentor coach mentorship" },
  ],
  "goal-income": [
    { label: "My Rewards & Referrals", href: "/account/rewards", who: "member", access: "member", keywords: "referral points kita" },
  ],
};

/** Big shortcuts at the top of the menu, so these stay one tap away (they were bottom tabs until Phase 1). */
export const QUICK_SHORTCUTS: MenuLink[] = [
  { label: "Group Order", href: "/deals", memberHref: "/group-order", keywords: "tipid bulk buy together group ordering" },
  { label: "Fulfillment", href: "/fulfillment", keywords: "micro fulfillment padala delivery" },
  { label: "Flame POS", href: "/pos", keywords: "pos resibo benta sales cashier inventory" },
];

/**
 * Member shortcuts (mobile menu Phase 4, owner 1 Dec 2026): the member's own things, right under their name.
 * Existing pages only. Business Pages opens the existing mini-website builder already signed in: the same address as
 * builderHref("/dashboard") in src/lib/minisites.ts (written out here so the build scripts can read this file on its own;
 * a test checks the two match).
 */
export const MEMBER_SHORTCUTS: MenuLink[] = ([
  { label: "My Businesses", href: "/account/business", icon: "store", keywords: "business negosyo" },
  { label: "Business Pages", href: "/sso/authorize?client=flamephpages&return=https%3A%2F%2Fpages.flameph.org%2Fdashboard", icon: "globe", keywords: "mini-website business page" },
  { label: "My Listings", href: "https://www.marketplaceph.com/my/listings", external: true, icon: "briefcase", keywords: "products listings" },
  { label: "My Orders", href: "/group-order?view=mine", icon: "box", keywords: "group order orders" },
  { label: "Messages", href: "/messages", icon: "chat", keywords: "chat mensahe" },
  { label: "Requests & Quotes", href: "/requests", icon: "file", keywords: "quotation" },
  { label: "Referrals", href: "/account/rewards", icon: "award", keywords: "referral invite points" },
  { label: "Membership", href: "/account#member-id", icon: "id", keywords: "member id tier" },
] as MenuLink[]).map((l): MenuLink => ({ ...l, who: "member", access: "member" }));

/** My FLAME Workspace, for signed-in members only. */
export const WORKSPACE_LINKS: MenuLink[] = [
  { label: "My Dashboard", href: "/workspace", keywords: "workspace dashboard" },
  { label: "My Profile", href: "/account/profile", keywords: "profile photo" },
  // Business owners see this page in My Workspaces ("MSME Brand: My Business Pages"), so it is not repeated for them here.
  // Members without a business keep it here: it is where they create their first business page.
  { label: "My Businesses & Business Pages", href: "/account/business", keywords: "business page listing mini-website", dedupeWithWorkspaces: true },
  { label: "My Listings on MarketplacePH", href: "https://www.marketplaceph.com/my/listings", external: true, keywords: "products listings" },
  { label: "My Messages", href: "/messages", keywords: "chat mensahe" },
  { label: "Business Inbox", href: "/workspace/inbox", keywords: "inbox notifications" },
  { label: "Leads & Inquiries", href: "/account/inquiries", keywords: "leads customers" },
  { label: "Requests & Quotes", href: "/requests", keywords: "quotation" },
  { label: "My Real Estate Applications", href: "/account/property-requests", keywords: "real estate property request requests application applicant status lupa bahay pwesto aplikasyon" },
  { label: "My Property Viewings", href: "/account/viewings", keywords: "book a viewing viewings schedule visit tripping site visit real estate property bisita" },
  { label: "My Real Estate Follow-ups", href: "/account/follow-ups", keywords: "follow up follow-up clients buyers leads reminder tawagan real estate partner" },
  { label: "Transaction Records", href: "/records", keywords: "deals records" },
  { label: "My Rewards & Referrals", href: "/account/rewards", keywords: "referral invite points kita" },
  { label: "My Links & Results", href: "/account/links", keywords: "share link links invite affiliate referral qr ibahagi" },
  { label: "My Membership & Member ID", href: "/account#member-id", keywords: "member id tier membership" },
  { label: "Growth Path", href: "/account/growth", keywords: "milestones" },
  { label: "Settings & Privacy", href: "/account/settings", keywords: "settings privacy password" },
].map((l): MenuLink => ({ ...l, who: "member", access: "member" }));

/** Home: the first row of the menu. Members go to their Home feed. */
export const HOME_LINK: MenuLink = {
  label: "Home", href: "/", memberHref: "/home", icon: "home", description: "The FLAME PH home page; for members, your Home feed.", keywords: "home bahay feed simula",
};

export const SECTIONS: MenuSection[] = [
  { key: "business", label: "Business Opportunities", fil: "Mga oportunidad sa negosyo", icon: "briefcase", desk: "opportunities",
    description: "Start, grow, buy or sell a business, find suppliers, jobs, financing and property.", keywords: "negosyo opportunities", links: [
    { label: "Start a Business & Franchise Packages", href: "https://www.negosyodepot.com/#/explore", external: true, description: "Business packages and franchises on NegosyoDepot.", keywords: "negosyo simula puhunan package franchise" },
    { label: "Grow My Business", href: "/explore", description: "Programs and tools to grow your business.", keywords: "grow lago explore", desk: false },
    { label: "Sell Products & Find Customers", href: "https://www.marketplaceph.com/sell/new", external: true, description: "List products for sale on MarketplacePH.", keywords: "benta sell customers products", deskLabel: "Sell Products or Find Customers" },
    { label: "Find Suppliers & Service Providers", href: "https://www.negosyodepot.com/#/find", external: true, description: "B2B suppliers and service providers on NegosyoDepot.", keywords: "supplier distributor" },
    { label: "Buy, Sell or Pasalo a Business", href: "https://www.negosyodepot.com/#/sell-business", external: true, description: "Businesses for sale or pasalo on NegosyoDepot.", keywords: "pasalo buy sell business" },
    { label: "Jobs & Hiring", href: "https://www.marketplaceph.com/jobs", external: true, description: "Find work or hire people on MarketplacePH Jobs.", keywords: "trabaho jobs hiring work employment", deskLabel: "Jobs & Hiring on MarketplacePH" },
    { label: "Financing, Grants & Opportunities", href: "/opportunities", description: "Financing, grants and other opportunities for MSMEs.", keywords: "puhunan financing grants loans pautang opportunities", deskLabel: "FLAME PH Opportunities" },
    { label: "Real Estate for MSMEs", href: "/real-estate-for-msmes", description: "Find a space or property for your business.", keywords: "property pwesto lease" },
    { label: "Affiliate & Referral Opportunities", href: "/get-involved/affiliate", description: "Earn by referring members and customers.", keywords: "kita income referral affiliate" },
    { label: "Easy Startup for Aspiring Managers", href: "https://www.managerspizza.com", external: true, newTab: true, description: "Manager's Pizza business opportunity (opens ManagersPizza.com).", keywords: "pizza manager's pizza franchise" },
  ] },
  { key: "benefits", label: "Benefits & Free Tools", fil: "Libreng benepisyo at tools", icon: "spark", desk: "benefits",
    description: "Free POS, Ka-FLAME AI, mini-website, directory listing, calculators and toolkits.", keywords: "libre free tools", links: [
    { label: "View All Free Benefits", href: "/benefits", description: "Everything a free member gets.", keywords: "libre free benefits", deskLabel: "Free Benefits" },
    { label: "Free Basic POS", href: "/pos", description: "Flame POS: sales, receipts and inventory.", keywords: "pos libre resibo benta", deskLabel: "Free Basic POS for MSMEs" },
    { label: "Ask Ka-FLAME AI", href: "/bizconsult-ai", description: "Free business advice from the FLAME PH AI.", keywords: "ai flame ai advice tanong" },
    { label: "Free Mini-Website", href: "/account/business", access: "member", description: "Your business page and mini-website (sign in to edit).", keywords: "libre website landing page", deskLabel: "Free Mini-Website/Landing Pages" },
    { label: "Free Business Directory", href: "https://pages.flameph.org/directory", external: true, newTab: true, description: "Find member businesses in the directory.", keywords: "libre directory listing" },
    { label: "Business Calculators", href: "/business-calculators", description: "Pricing, margin, payroll and other calculators.", keywords: "calculator libre pricing margin payroll sahod", deskLabel: "Free Business Calculators" },
    { label: "MSME Toolkits", href: "/resources", description: "Templates, guides and checklists.", keywords: "templates guides checklists", desk: false },
    { label: "Compare Membership Benefits", href: "/membership/more-benefits", description: "What each membership tier adds.", keywords: "tiers starter micro neo pro champion upgrade", deskLabel: "Upgraded Benefits" },
  ] },
  { key: "flagship", label: "Flagship Programs", fil: "Mga pangunahing programa", icon: "award", desk: "benefits",
    description: "Group Ordering, Micro-Fulfillment, workshops, AI tools, Manager / CEO training and RideSafe.", keywords: "programs programa", links: [
    { label: "Group Ordering", href: "/deals", memberHref: "/group-order", description: "Buy together with other members for a bulk price.", keywords: "tipid bulk buy together" },
    { label: "Micro-Fulfillment by MSMEs", href: "/fulfillment", status: "Coming soon", description: "Storage, packing and delivery by member hubs.", keywords: "fulfillment padala delivery hub", deskLabel: "Fulfillment by MSMEs" },
    // Same page as Free Workshops & Webinars, so the computer menus list it once (under Explore).
    { label: "Sugpuin ang Kahirapan Through Entrepreneurship", href: "/workshops", description: "Free workshops that fight poverty through business.", keywords: "poverty kahirapan workshops", desk: false },
    { label: "AI Tools for Business", href: "/trainings-webinars", status: "Beta", description: "Seminars on AI tools for your business.", keywords: "ai seminars", desk: "explore" },
    { label: "Manager / CEO Training Program", href: "/manager-ceo-training", description: "Train to run a business as a manager or CEO.", keywords: "trainee apprentice manager ceo", desk: "opportunities" },
    { label: "RideSafe", href: "/ridesafe", status: "Beta", description: "Roadside help for members' vehicles.", keywords: "roadside vehicle" },
  ] },
  { key: "learning", label: "Learning & Training", fil: "Pag-aaral at pagsasanay", icon: "book", desk: "explore",
    description: "Academy courses, workshops, events, resources, mentors, talks and news.", keywords: "aral pagsasanay learning", links: [
    { label: "FLAME Academy", href: "/academy", description: "Free courses for MSMEs.", keywords: "courses aral pagsasanay", deskLabel: "FLAME PH Academy" },
    { label: "Free Workshops & Webinars", href: "/workshops", description: "Join or request a free workshop.", keywords: "libre workshops seminars", deskLabel: "Workshops & Webinars" },
    { label: "Events, Expos & Summits", href: "/expos-summits", description: "Trade fairs, expos and summits.", keywords: "events expo trade fair" },
    { label: "Business Resources", href: "/resources", description: "Guides and articles for running a business.", keywords: "guides" },
    { label: "Find a Mentor", href: "/about/mentors", description: "Mentors who help FLAME PH members.", keywords: "mentor coach", desk: false },
    { label: "FLAME Talks with MSMEs", href: "/negosyo-talks", description: "Videos and talks with business owners.", keywords: "talks videos negosyo tv" },
    { label: "Negosyo News", href: "/news", description: "News and updates for MSMEs.", keywords: "balita news" },
  ] },
  { key: "community", label: "Community & Chapters", fil: "Komunidad at mga chapter", icon: "users", desk: "explore",
    description: "Chapters, the forum, chapter activities, leaders, venues and nominations.", keywords: "komunidad community", links: [
    { label: "Find a Chapter", href: "/chapters", description: "Chapters by region, province and city.", keywords: "chapter komunidad region province city" },
    { label: "Community Forum", href: "/forum", description: "Ask and answer questions with members.", keywords: "forum komunidad" },
    { label: "Chapter Activities", href: "/news", description: "News about chapter meetups and activities.", keywords: "activities events", desk: false },
    { label: "Featured Chapters", href: "/about/chapters", description: "Chapters in the spotlight." },
    { label: "Become a Chapter Leader", href: "/get-involved/chapter-builder", description: "Apply to build and lead a chapter (members).", keywords: "chapter builder leader" },
    { label: "Volunteer as a Meetup Venue", href: "/get-involved/chapter-builder#venue", description: "Offer your place for chapter meetups (members).", keywords: "venue cafe" },
    { label: "Refer or Nominate an MSME", href: "/get-involved/nominate", description: "Nominate a business for the Annual Awards.", keywords: "nominate awards", desk: "getInvolved", deskLabel: "Nominate an MSME" },
    { label: "Groups", href: "/groups", who: "member", access: "member", description: "Chapter, industry and interest groups." },
    { label: "Friends and Requests", href: "/friends", who: "member", access: "member", description: "Your friends and friend requests." },
    { label: "Find Members", href: "/members", who: "member", access: "member", description: "Find and follow other members.", keywords: "people kapwa" },
  ] },
  { key: "involved", label: "Get Involved", fil: "Makilahok", icon: "hands", desk: "getInvolved",
    description: "Volunteer, mentor, speak, or offer your professional services.", keywords: "volunteer makilahok", links: [
    { label: "All Ways to Get Involved", href: "/get-involved", description: "Every way to help FLAME PH.", deskLabel: "Ways to Get Involved" },
    { label: "Volunteer With FLAME PH", href: "/volunteering", description: "Volunteer at events and programs.", keywords: "volunteer" },
    { label: "Become a Mentor", href: "/get-involved/mentor", description: "Guide members with your experience." },
    { label: "Become a Resource Speaker", href: "/get-involved/resource-speaker", description: "Speak at workshops and events.", keywords: "speaker" },
    { label: "Offer Professional Services & Build Your Portfolio", href: "/get-involved/professional-services", description: "Volunteer professionals: offer services and grow a portfolio.", keywords: "lawyer accountant marketing professional portfolio", deskLabel: "Volunteer Professional Services" },
  ] },
  { key: "partners", label: "Partner With Us", fil: "Makipag-partner", icon: "store", desk: "partners",
    description: "Supplier, manufacturer, service, strategic, LGU and sponsor partnerships.", keywords: "partner kasosyo", links: [
    { label: "Why Partner With FLAME PH", href: "/partners", description: "How organizations partner with FLAME PH." },
    { label: "Become an Accredited Partner (Suppliers, Manufacturers, Service Providers)", href: "/partner-us", description: "Apply for accreditation and send your best offer.", keywords: "supplier manufacturer service provider accredited best offer toll", deskLabel: "Become an Accredited Partner (Best Offer)" },
    { label: "Strategic Partners", href: "/get-involved/partner", description: "Long-term partnerships with organizations.", deskLabel: "Become a Strategic Partner" },
    { label: "Sponsor or Co-host a Workshop (LGUs, Agencies, Schools, NGOs)", href: "/get-involved/workshop-partner", description: "LGUs, agencies, schools and NGOs co-hosting workshops.", keywords: "lgu government agency school ngo sponsor" },
    { label: "Sponsor an Event", href: "/get-involved/sponsor-event", description: "Support a FLAME PH event." },
    { label: "Sponsor a Community", href: "/get-involved/sponsor-community", description: "Support a chapter or community." },
    { label: "Support Poverty-Alleviation Programs", href: "/get-involved/poverty-alleviation", description: "Help the Sugpuin ang Kahirapan programs.", keywords: "kahirapan donate" },
    { label: "Contact Partnership Team", href: "/contact", description: "Talk to us about a partnership." },
  ] },
  { key: "about", label: "About FLAME PH", fil: "Tungkol sa FLAME PH", icon: "id", desk: "about",
    description: "Mission, how the ecosystem works, leaders, team, partners, mentors, impact, awards and legal pages.", keywords: "about tungkol", links: [
    { label: "Our Mission & Vision", href: "/about", description: "Who we are and what we stand for.", deskLabel: "About FLAME PH" },
    { label: "How the Ecosystem Works", href: "/programs-ecosystem", description: "How the FLAME PH sites and programs fit together.", keywords: "ecosystem" },
    { label: "Our Story & Leadership", href: "/about/founders", description: "The founders and how FLAME PH started.", keywords: "founders" },
    { label: "Our Team", href: "/about/team", description: "The people who run FLAME PH." },
    { label: "Featured Partners", href: "/about/partners", description: "Organizations that work with us." },
    { label: "Featured Mentors", href: "/about/mentors", description: "Mentors who help members." },
    { label: "Impact", href: "/impact", description: "What FLAME PH has done so far." },
    { label: "Annual Awards", href: "/awards", description: "The FLAME PH Annual Awards.", keywords: "awards" },
    // The legal pages are in the footer on computers.
    { label: "Terms of Use", href: "/legal/terms", description: "The rules for using FLAME PH.", desk: false },
    { label: "Privacy Notice", href: "/legal/privacy", description: "How FLAME PH handles your data.", desk: false },
  ] },
  // The platform list is PLATFORMS (below); the phone menu shows it with logos. Not a computer header menu.
  { key: "ecosystem", label: "Ecosystem Platforms", fil: "Mga site ng ecosystem", icon: "globe", desk: false,
    description: "FLAMEPH.org, MarketplacePH, NegosyoDepot and Manager's Pizza.", keywords: "ecosystem sites platforms", links: [] },
  { key: "help", label: "Help & Support", fil: "Tulong", icon: "chat", desk: false,
    description: "Contact us, search the site, community rules and your privacy.", keywords: "help support tulong", links: [
    // Was the last row of About; on computers it stays the last link of the About menu.
    { label: "Contact Us & Help Desk", href: "/contact", description: "Email us or send a message.", keywords: "help support tulong email contact", desk: "about", deskLabel: "Contact Us" },
    { label: "Search FLAME PH", href: "/search", description: "Search every page, in English or Filipino.", keywords: "search hanap find", desk: false },
    { label: "Community Guidelines", href: "/membership/terms", description: "How members treat each other, and how reports work.", keywords: "rules report", desk: false },
    { label: "My Privacy & Data Rights", href: "/account/privacy", who: "member", access: "member", description: "Download or delete your data, and your consents.", keywords: "privacy data delete download", desk: false },
    { label: "See Every Page (More)", href: "/more", who: "member", access: "member", description: "The full list of FLAME PH pages.", keywords: "sitemap all pages more", desk: false },
  ] },
];

/** The approved top-level menu, in order (owner, 29 Nov 2026): Home, then the sections. */
export const TOP_MENU: { key: string; label: string; icon: IconKey; description: string }[] = [
  { key: "home", label: HOME_LINK.label, icon: "home", description: HOME_LINK.description! },
  ...SECTIONS.map(({ key, label, icon, description }) => ({ key, label, icon, description })),
];

/** The computer header menus: names, Filipino names and order. Same six menus as before Phase 2. */
export const DESK_MENUS: { key: DeskKey; label: string; fil: string }[] = [
  { key: "explore", label: "Explore", fil: "Tuklasin" },
  { key: "benefits", label: "Benefits", fil: "Mga Benepisyo" },
  { key: "opportunities", label: "Opportunities", fil: "Mga Oportunidad" },
  { key: "getInvolved", label: "Get Involved", fil: "Makilahok" },
  { key: "partners", label: "Partner With Us", fil: "Makipag-partner" },
  { key: "about", label: "About", fil: "Tungkol sa Amin" },
];

/** Computer-menu links that are not rows in a phone section (the phone menu has its own place for these). */
export const DESK_EXTRAS: Partial<Record<DeskKey, MenuLink[]>> = {
  explore: [{ label: "Ano Ang Gusto Mong Gawin Ngayon?", href: "/start" }, { label: "Explore FLAME PH", href: "/explore" }],
};

/**
 * The computer header menus, built from SECTIONS (the same links as the phone menu). Members-only rows and rows marked
 * desk: false are left out; a page is listed at most once per menu. Order: the extras, then the links of the sections that
 * belong to that menu, then links borrowed from other sections. The result is saved as src/content/nav.json.
 */
export function desktopMenus() {
  const shown = (l: MenuLink) => l.desk !== false && (l.who ?? "all") !== "member";
  return DESK_MENUS.map((m) => {
    const links = [
      ...(DESK_EXTRAS[m.key] ?? []),
      ...SECTIONS.flatMap((s) => s.links.filter((l) => shown(l) && s.desk === m.key && (l.desk ?? s.desk) === m.key)),
      ...SECTIONS.flatMap((s) => s.links.filter((l) => shown(l) && s.desk !== m.key && l.desk === m.key)),
    ];
    const seen = new Set<string>();
    const items = links.filter((l) => !seen.has(l.href) && !!seen.add(l.href))
      .map((l) => ({ label: l.deskLabel ?? l.label, href: l.href, ...(l.external ? { external: true } : {}) }));
    return { key: m.key, label: m.label, fil: m.fil, items };
  });
}

/**
 * The ecosystem platforms (platform switcher, Phase 7, owner 1 Dec 2026): name, the owner's one-line description, the
 * site's own app icon (copied from each site's repository), and how signing in there really works today:
 *   hub        FLAMEPH.org: where the FLAME PH account lives.
 *   sso        NegosyoDepot: single sign-on. No separate account; it uses the FLAME PH account itself.
 *   sso-linked MarketplacePH: single sign-on, and the first time it also makes its own linked MarketplacePH account
 *              automatically (name and verified email). Signing in on MarketplacePH also signs in here (and makes a
 *              FLAME PH account automatically if there was none).
 *   own        Manager's Pizza: its own sign-up and account. Not promoted as "one account" (owner decision D5, 28 Nov).
 * "One account" is said only for the sso and sso-linked sites. Change these lines only after re-checking the sites.
 */
export type PlatformAccount = "hub" | "sso" | "sso-linked" | "own";
export type Platform = { key: string; name: string; text: string; href: string; logo: string; account: PlatformAccount; here?: boolean; sharedSignIn?: boolean; newTab?: boolean };
export const PLATFORMS: Platform[] = [
  { key: "flameph", name: "FLAMEPH.org", text: "Community, membership, business tools and learning.", href: "/", logo: "/ecosystem/icons/flameph.webp", account: "hub", here: true },
  { key: "marketplaceph", name: "MarketplacePH.com", text: "Online selling, customers, jobs and hiring.", href: "https://www.marketplaceph.com/", logo: "/ecosystem/icons/marketplaceph.webp", account: "sso-linked", sharedSignIn: true },
  { key: "negosyodepot", name: "NegosyoDepot.com", text: "B2B products, suppliers and business packages.", href: "https://www.negosyodepot.com/", logo: "/ecosystem/icons/negosyodepot.webp", account: "sso", sharedSignIn: true },
  { key: "managerspizza", name: "ManagersPizza.com", text: "Pizza business and management opportunities.", href: "https://www.managerspizza.com", logo: "/ecosystem/icons/managerspizza.webp", account: "own", newTab: true },
];

/**
 * What a member or visitor should expect about their account on each platform, in plain words. `signedIn` undefined:
 * a page that does not know (the footer), so the line fits both.
 */
export function platformAccountNote(account: PlatformAccount, signedIn?: boolean): string {
  if (account === "hub") return signedIn ? "You are signed in here." : "Your FLAME PH account lives here.";
  if (account === "sso") return signedIn ? "Opens signed in. Uses your FLAME PH account, no separate account." : "Log in with your FLAME PH account. No separate account.";
  if (account === "sso-linked") return signedIn
    ? "Opens signed in. The first time, a linked MarketplacePH account is made for you."
    : "Log in with your FLAME PH account. A linked MarketplacePH account is made the first time.";
  return "Separate site with its own sign-up and account.";
}

/** The one line above the platform list. Says exactly which sites share the FLAME PH sign-in. */
export const PLATFORMS_INTRO = "One FLAME PH sign-in works on FLAMEPH.org, MarketplacePH and NegosyoDepot. ManagersPizza.com has its own sign-up.";

/** The platforms as menu rows (for search and the link tests). The phone menu draws them with their logos. */
export const PLATFORM_LINKS: MenuLink[] = PLATFORMS.filter((p) => !p.here).map((p) => ({
  label: p.name, href: p.href, description: p.text, icon: "globe", keywords: `${p.key} ecosystem platform switch site`, desk: false,
  ...(p.newTab ? { external: true, newTab: true } : { external: true }),
}));

/**
 * The Create (+) sheet (navigation Phase 8, owner 6 Dec 2026): the six actions the owner listed, in the owner's order,
 * then Start a Group Order (kept so group ordering stays one tap away). Existing pages only; nothing is rebuilt here.
 * Each page checks sign-in and permissions itself, so the sheet never offers a page the member can't use: MarketplacePH
 * checks seller and employer details, the Pages builder and flameph.org pages check the FLAME PH account.
 * Products and jobs open MarketplacePH (not copied here); the business page opens the existing mini-website builder,
 * already signed in: the same address as builderHref("/build") in src/lib/minisites.ts (written out because the build
 * scripts read this file on its own; a test checks the two match).
 */
export const CREATE_ACTIONS: (MenuLink & { text: string })[] = ([
  { label: "Post a Product", text: "List a product for sale on MarketplacePH.", href: "https://www.marketplaceph.com/sell/new", external: true, icon: "box", keywords: "sell product listing benta marketplace" },
  { label: "Create a Business Page", text: "Make your free mini-website with call and Messenger buttons.", href: "/sso/authorize?client=flamephpages&return=https%3A%2F%2Fpages.flameph.org%2Fbuild", icon: "globe", keywords: "mini-website landing page website" },
  { label: "Post a Community Update", text: "Share news, photos or a question with members.", href: "/new-post", icon: "chat", keywords: "post feed share update" },
  { label: "Request Professional Assistance", text: "Ask a member for a quote or a service.", href: "/requests/new", icon: "hands", keywords: "quote service professional help" },
  { label: "Post a Job", text: "Reach applicants for your business on MarketplacePH Jobs.", href: "https://www.marketplaceph.com/jobs/post", external: true, icon: "briefcase", keywords: "hiring trabaho job vacancy" },
  { label: "Create a Business Listing", text: "Your free listing in the FLAME PH Business Directory.", href: "/account/business", icon: "store", keywords: "directory listing negosyo" },
  { label: "Start a Group Order", text: "Gather members who need the same item and ask for a bulk price.", href: "/group-order/new", icon: "users", keywords: "group order bulk tipid buy together" },
] as (MenuLink & { text: string })[]).map((a) => ({ ...a, description: a.text, who: "member" as const, access: "member" as const }));

/** What the phone menu shows about a signed-in member. Comes from data the page already loads (no query when the menu opens). */
export type MenuMember = {
  name: string; avatar: string | null; tier: string; staff: boolean; roleLinks: WorkspaceLink[];
  /** What is proven about the account (Phase 4): "business" = a business passed document vetting (is_vetted),
   *  "email" = the email address is confirmed (profiles.email_verified_at), null = not yet. Read only; nothing here changes it. */
  verified?: "business" | "email" | null;
  /** The profile has no name or no photo yet (or could not be read): the menu offers "Finish your profile". */
  profileIncomplete?: boolean;
  /** Unread messages (the same count as the header Messages icon). */
  unread?: number;
  /** The member's own code (FP-…), for their invite link in "Copy link & share FLAME PH". */
  code?: string | null;
};

/**
 * My Workspaces (mobile menu Phase 5, 1 Dec 2026): shortcuts to the dashboards a member's APPROVED roles open.
 * Everything here is read from what the database already records; nothing in the menu gives or changes a role:
 *  - roles: the roles table (src/lib/auth.ts Role), given only by the founder or admins in Admin > Members (audit logged);
 *  - accredited + categories: partner_profiles.status = 'accredited' and its categories, set only by the national team;
 *  - ownsBusiness: the member owns at least one business (businesses.owner_id), i.e. an MSME brand owner.
 * The menu only shows or hides a row. Each page still checks sign-in and the role on the server, and RLS guards the data.
 */
export type PartnerCategory = "supplier" | "service_provider" | "toll_manufacturer";
export type RoleInfo = { roles: string[]; accredited: boolean; categories?: string[]; ownsBusiness?: boolean; signups?: SignupKey[] };
const ADMINS: Role[] = ["super_admin", "admin"];

/** Plain names for each approved role, shown under a workspace so people with several roles see why it is there. */
export const ROLE_NAMES: Record<Role, string> = {
  super_admin: "Founder", admin: "Administrator", editor: "Content Editor", chapter_leader: "Chapter Leader",
  chapter_coordinator: "Chapter Coordinator", chapter_tester: "Chapter Tester", national_reviewer: "National Reviewer", finance: "Finance",
};
/** Role dashboards opened by a member's own sign-up (src/lib/role-signups.ts; addresses there must match, a test checks). */
export const SIGNUP_NAMES: Record<SignupKey, string> = {
  fulfillment_hub: "Fulfillment Hub Operator sign-up", volunteer_pro: "Volunteer Professional sign-up",
  resource_speaker: "Resource Speaker sign-up", affiliate: "Affiliate sign-up",
};
export const CATEGORY_NAMES: Record<PartnerCategory, string> = {
  supplier: "Accredited Supplier", service_provider: "Accredited Service Provider", toll_manufacturer: "Accredited Toll Manufacturer",
};

/** The dashboards, with the roles that open them. Same rules as before: the menu only shows them; the pages and RLS decide. */
export const ROLE_LINKS: MenuLink[] = [
  { label: "Administration", href: "/admin", access: "restricted", roles: [...ADMINS, "editor", "chapter_leader"], description: "The admin area for your role." },
  { label: "Chapter Moderation", href: "/admin/moderation", access: "restricted", roles: [...ADMINS, "chapter_leader"], description: "Reports in your chapter or across the site." },
  { label: "Partner Desk", href: "/admin/partners", access: "restricted", roles: [...ADMINS, "national_reviewer", "chapter_coordinator"], description: "Partner applications, offers and territories." },
  { label: "Commissions (Finance)", href: "/admin/partners/commissions", access: "restricted", roles: ["finance"], hideForRoles: ADMINS, description: "Partner commissions and payouts." },
  { label: "Partner Dashboard: My Best Offers", href: "/partner-us/offers", access: "restricted", accredited: true, description: "Your offers as an accredited partner." },
  { label: "FLAME Signature: My Licences & Batches", href: "/partner-us/signature", access: "restricted", accredited: true, categories: ["toll_manufacturer"], description: "The FLAME Signature products you make, their licences and batches." },
  { label: "My Partner Commissions", href: "/partner-us/commissions", access: "restricted", accredited: true, description: "Commissions recorded on your sales as an accredited partner." },
  { label: "My Partner Contracts", href: "/partner-us/contracts", access: "restricted", accredited: true, description: "Your contracts with MarketplacePH Online Store: read, sign or ask for changes." },
  { label: "My Territories", href: "/partner-us/territories", access: "restricted", accredited: true, description: "The areas you are appointed to serve as an accredited partner." },
  { label: "Sample Tests", href: "/partner-us/samples", access: "restricted", roles: ["chapter_tester"], description: "Product samples to test for your chapter." },
  { label: "MSME Brand: My Business Pages", href: "/account/business", access: "member", businessOwner: true, description: "Your business listing, mini-website and products." },
  // Role dashboards for groups with no role in the roles table (1 Dec 2026): shown to members whose OWN sign-up form is
  // for that group. The pages work for any signed-in member and show only their own sign-ups; nothing here gives access.
  { label: "Fulfillment Hub: My Hub Dashboard", href: "/workspace/fulfillment-hub", access: "member", signup: "fulfillment_hub", description: "Your hub sign-up, fulfillment work from members and the steps to the pilot.", keywords: "fulfillment hub operator padala delivery bodega" },
  { label: "Volunteer Professional Dashboard", href: "/workspace/volunteer", access: "member", signup: "volunteer_pro", description: "Your volunteer sign-up, members asking for help and events near you.", keywords: "volunteer professional mentor tulong" },
  { label: "Resource Speaker Dashboard", href: "/workspace/speaker", access: "member", signup: "resource_speaker", description: "Your speaker sign-up and upcoming workshops, trainings and talks.", keywords: "speaker workshop training talk aral" },
  { label: "Affiliate Dashboard", href: "/workspace/affiliate", access: "member", signup: "affiliate", description: "Your affiliate sign-up, your invite link and members you invited.", keywords: "affiliate referral kita invite" },
];

/** True when a member with these roles (and accreditation) should see a restricted row. Other rows: always true. */
export function roleAllows(l: MenuLink, { roles, accredited, categories = [], ownsBusiness = false, signups = [] }: RoleInfo): boolean {
  const has = (list?: Role[]) => !!list?.some((r) => roles.includes(r));
  if (has(l.hideForRoles)) return false;
  if (l.businessOwner) return ownsBusiness;
  if (l.signup) return signups.includes(l.signup);
  if (l.roles || l.accredited) {
    if (has(l.roles)) return true;
    return !!l.accredited && accredited && (!l.categories || l.categories.some((c) => categories.includes(c)));
  }
  return true;
}

/** A workspace row plus the member's own approved roles that open it (e.g. "Chapter Leader · Accredited Supplier"). */
export type WorkspaceLink = MenuLink & { forWho: string };

/** Which of this member's approved roles open a workspace, in plain words. */
export function workspaceFor(l: MenuLink, { roles, accredited, categories = [], ownsBusiness = false, signups = [] }: RoleInfo): string {
  const names: string[] = [];
  for (const r of l.roles ?? []) if (roles.includes(r)) names.push(ROLE_NAMES[r]);
  if (l.accredited && accredited) {
    const cats = (Object.keys(CATEGORY_NAMES) as PartnerCategory[]).filter((c) => categories.includes(c) && (!l.categories || l.categories.includes(c)));
    names.push(...(cats.length ? cats.map((c) => CATEGORY_NAMES[c]) : ["Accredited Partner"]));
  }
  if (l.businessOwner && ownsBusiness) names.push("MSME Brand Owner");
  if (l.signup && signups.includes(l.signup)) names.push(SIGNUP_NAMES[l.signup]);
  return names.join(" · ");
}

/** Every workspace this member may open: one row per dashboard, even when several roles open it (no repeats). */
export const roleLinks = (info: RoleInfo): WorkspaceLink[] =>
  ROLE_LINKS.filter((l) => roleAllows(l, info)).map((l) => ({ ...l, forWho: workspaceFor(l, info) }));

/** My FLAME Workspace for this member: every row, except one already shown in their My Workspaces (e.g. My Business Pages
 *  for business owners). Members without that workspace keep the row, so nobody loses a way in. */
export const workspaceLinksFor = (workspaces: { href: string }[] = []): MenuLink[] =>
  WORKSPACE_LINKS.filter((l) => !(l.dedupeWithWorkspaces && workspaces.some((w) => w.href === l.href)));

/** Filipino and everyday words, and what they mean on the site. Used by the menu search and the site search. */
export const SYNONYMS: Record<string, string[]> = {
  puhunan: ["financing", "grants", "capital", "package", "franchise", "loans"],
  pautang: ["financing", "loans"],
  trabaho: ["jobs", "job", "hiring", "employment"],
  hanapbuhay: ["jobs", "job", "income", "livelihood"],
  negosyo: ["business", "opportunities", "start"],
  libre: ["free", "benefits"],
  supplier: ["suppliers", "service providers", "accredited", "distributor"],
  benta: ["sell", "sales", "customers", "products", "pos"],
  magbenta: ["sell", "sales", "products"],
  tipid: ["group order", "shared", "save", "deals", "buy together", "free", "calculators"],
  kita: ["income", "affiliate", "referral", "earn", "jobs"],
  aral: ["academy", "training", "workshops", "courses"],
  pagsasanay: ["training", "academy", "workshops"],
  tulong: ["help", "contact", "assistance", "support"],
  komunidad: ["community", "forum", "chapters"],
  padala: ["delivery", "cargo", "fulfillment"],
  tindahan: ["store", "pos", "mini-website", "sell"],
  resibo: ["pos", "records"],
  sahod: ["payroll", "employee"],
  balita: ["news"],
  kasosyo: ["partner", "joint venture"],
  // English words people type, and the menu words that answer them (menu search, Phase 6, 1 Dec 2026).
  delivery: ["fulfillment", "padala", "cargo", "courier", "logistics", "distribution"],
  pos: ["point of sale", "cashier", "inventory"],
  training: ["academy", "workshops", "webinars", "courses", "seminars", "trainee", "mentor"],
  referral: ["referrals", "affiliate", "rewards", "invite", "nominate"],
  income: ["kita", "jobs", "affiliate", "referral", "earn"],
  free: ["libre", "benefits"],
  jobs: ["trabaho", "hiring", "job"],
  sales: ["benta", "sell", "customers", "pos"],
};

/** All menu links in one flat list, with the section they belong to (for search and tests). */
export function allMenuLinks(): { link: MenuLink; section: string }[] {
  return [
    { link: HOME_LINK, section: "Home" },
    ...QUICK_SHORTCUTS.map((link) => ({ link, section: "Shortcuts" })),
    ...WORKSPACE_LINKS.map((link) => ({ link: { ...link, who: "member" as const }, section: "My FLAME Workspace" })),
    ...SECTIONS.flatMap((s) => s.links.map((link) => ({ link, section: s.label }))),
    ...PLATFORM_LINKS.map((link) => ({ link, section: "Ecosystem Platforms" })),
    ...Object.entries(GOAL_EXTRAS).flatMap(([k, links]) => links.map((link) => ({ link, section: GOAL_GROUPS.find((g) => g.key === k)?.label ?? "" }))),
    ...CREATE_ACTIONS.map((link) => ({ link: { ...link, who: "member" as const }, section: "Create" })),
  ];
}

/** Whether a row shows for this person. Restricted rows also need a matching role; pages and RLS still decide access. */
export const visibleTo = (l: MenuLink, signedIn: boolean, info?: RoleInfo) =>
  ((l.who ?? "all") === "all" || (l.who === "member" ? signedIn : !signedIn)) &&
  ((l.access ?? "public") !== "restricted" || (signedIn && !!info && roleAllows(l, info)));
export const hrefFor = (l: MenuLink, signedIn: boolean) => (signedIn && l.memberHref ? l.memberHref : l.href);
