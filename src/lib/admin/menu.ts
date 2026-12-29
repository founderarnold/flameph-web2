// Admin menu (owner request 14 Dec 2026: "make the admin menu easier to navigate and easy to search").
// ONE list of every admin page, grouped by the job it helps with. The admin layout (src/app/admin/layout.tsx) builds the
// side menu and the admin search from this list, so a new admin page only needs one line here.
// Who sees a row follows the same roles the page itself checks on the server (adminContext / requireModerator). Hiding a
// row is only a convenience: every page still checks the visitor's role on its own.

import type { Role } from "@/lib/auth";
import { ADMIN_TABLES } from "@/lib/admin/config";
import { FORMS } from "@/lib/forms";

const FOUNDER: Role[] = ["super_admin"];
const ADMIN: Role[] = ["super_admin", "admin"];
const STAFF: Role[] = ["super_admin", "admin", "editor", "chapter_leader"];
const MODERATOR: Role[] = ["super_admin", "admin", "chapter_leader"];
const CHAPTER_DESK: Role[] = ["super_admin", "admin", "chapter_leader"];
const GALLERY: Role[] = ["super_admin", "admin", "editor"];
const PARTNER_DESK: Role[] = ["super_admin", "admin", "national_reviewer", "chapter_coordinator"];
const PARTNER_NATIONAL: Role[] = ["super_admin", "admin", "national_reviewer"];
const COMMISSION_DESK: Role[] = ["super_admin", "admin", "national_reviewer", "finance"];

/** A "waiting" number the layout can show next to a row (counted on the server, admins only). */
export type AdminCountKey = "submissions" | "directory" | "moderation" | "partners" | "privacy" | "ai" | "communities";

export type AdminMenuItem = {
  label: string;
  href: string;
  /** One short line in plain words: what you do on this page. Shown in search results. */
  hint?: string;
  /** Extra English and Filipino words people may type (search only). */
  keywords?: string;
  roles: Role[];
  /** Found by search, but not listed in the side menu (deeper pages and form-type shortcuts), to keep the menu short. */
  searchOnly?: boolean;
  count?: AdminCountKey;
};

export type AdminMenuGroup = { key: string; label: string; hint: string; items: AdminMenuItem[] };

export const ADMIN_MENU: AdminMenuGroup[] = [
  {
    key: "start", label: "Start here", hint: "Dashboard and the things waiting for you",
    items: [
      { label: "Dashboard", href: "/admin", hint: "Counts of what is waiting and live site numbers", keywords: "home overview summary stats statistics", roles: STAFF },
      { label: "Form inbox", href: "/admin/submissions", hint: "Every form sent from the website: applications, inquiries, sign-ups", keywords: "applications inquiries inquiry messages submissions forms sign ups signups aplikasyon tanong mensahe bago new", roles: ADMIN, count: "submissions" },
      { label: "New form submissions", href: "/admin/submissions?status=new", hint: "Only the forms nobody has opened yet", keywords: "unread new bago hindi pa nababasa", roles: ADMIN, searchOnly: true },
      { label: "Role sign-ups waiting for a decision", href: "/admin/submissions?approval=pending", hint: "Hub operators, volunteer pros, speakers and affiliates to approve or not", keywords: "approve approval pending decision role signup aprubahan", roles: ADMIN, searchOnly: true },
    ],
  },
  {
    key: "applications", label: "Applications and reviews", hint: "Listings, partners, investors and sponsors to check",
    items: [
      { label: "Directory verification", href: "/admin/directory", hint: "Business listings waiting for review", keywords: "business listing listings approve publish verify directory negosyo", roles: ADMIN, count: "directory" },
      { label: "Partner applications", href: "/admin/partners", hint: "Supplier, service and manufacturer partner applications", keywords: "partner accreditation apply application supplier aplikasyon", roles: PARTNER_DESK, count: "partners" },
      { label: "Territory nominations", href: "/admin/partners/territories/nominations", hint: "Nominations for area rights", keywords: "nominate nomination area territory", roles: PARTNER_NATIONAL },
      { label: "Investor registrations", href: "/admin/investors", hint: "Investor and funder profiles to label", keywords: "investor funder investment puhunan", roles: ADMIN },
    ],
  },
  {
    key: "members", label: "Members and safety", hint: "Members, reports, privacy and security",
    items: [
      { label: "Members", href: "/admin/members", hint: "Find a member, change roles, suspend or restore", keywords: "users accounts people profile roles miyembro", roles: ADMIN },
      { label: "Moderation queue", href: "/admin/moderation", hint: "Reported posts, comments and listings", keywords: "reports reported abuse spam flag moderation report", roles: MODERATOR, count: "moderation" },
      { label: "Audit log", href: "/admin/moderation/log", hint: "Who did what, and when", keywords: "history log actions record", roles: MODERATOR },
      { label: "Appeals", href: "/admin/moderation/appeals", hint: "Members asking to undo a moderation action", keywords: "appeal undo", roles: FOUNDER },
      { label: "Moderation policy", href: "/admin/moderation/policy", hint: "Rules moderators follow", keywords: "rules policy community guidelines", roles: FOUNDER },
      { label: "Transaction records", href: "/admin/records", hint: "Deals members recorded together", keywords: "records deals transactions disputes", roles: ADMIN },
      { label: "Privacy requests", href: "/admin/privacy", hint: "Members asking for a copy, fix or deletion of their data", keywords: "privacy data request delete download dpo", roles: ADMIN, count: "privacy" },
      { label: "Breaches (72 hours)", href: "/admin/privacy/incidents", hint: "Data breach records and deadlines", keywords: "breach incident npc leak", roles: ADMIN },
      { label: "Security, abuse and retention", href: "/admin/privacy/security", hint: "Security signals and data clean-up", keywords: "security abuse retention attack login", roles: ADMIN },
      { label: "Chat launch", href: "/admin/chat-launch", hint: "Turn parts of chat on or off, the 2-week pilot and its numbers", keywords: "chat messages pilot switch off rollback launch kill switch measure complaints usapan", roles: ADMIN },
    ],
  },
  {
    key: "workshops", label: "Workshops and sponsors", hint: "Workshop demand, sessions, sponsors and ads",
    items: [
      { label: "Workshop demand", href: "/admin/workshops", hint: "Who wants a workshop, where, and the sessions", keywords: "workshop seminar training seats session pilot", roles: CHAPTER_DESK },
      { label: "Workshop gallery", href: "/admin/workshop-gallery", hint: "Photos and videos of past workshops", keywords: "photos videos gallery past workshop litrato", roles: GALLERY },
      { label: "Sponsors", href: "/admin/sponsors", hint: "Sponsor an Event applications, offers and approvals", keywords: "sponsor sponsorship applications application isponsor", roles: CHAPTER_DESK },
      { label: "Share and earn", href: "/admin/share-earn", hint: "Sponsor allowances, campaigns to approve and member rewards", keywords: "share earn ibahagi kumita affiliate points allowance campaign rewards", roles: ADMIN },
      { label: "Campaigns", href: "/admin/sponsors/campaigns", hint: "Sponsor campaigns and ad placements", keywords: "campaign ads advertising placement", roles: ADMIN },
      { label: "Kiosks", href: "/admin/sponsors/kiosks", hint: "Sponsor kiosks at events", keywords: "kiosk booth table", roles: CHAPTER_DESK },
      { label: "Promotion checklist", href: "/admin/sponsors/promotion", hint: "What to post for each sponsored event", keywords: "promotion promote checklist social media", roles: CHAPTER_DESK },
      { label: "Sponsor reports", href: "/admin/sponsors/reports", hint: "Privacy-safe numbers to share with sponsors", keywords: "reports report results numbers", roles: ADMIN },
    ],
  },
  {
    key: "partners", label: "Partners", hint: "Offers, territories, commissions and cases",
    items: [
      { label: "Supplier offers", href: "/admin/partners/offers", hint: "Best-offer forms from suppliers", keywords: "supplier offer price quote", roles: PARTNER_NATIONAL },
      { label: "Compare offers", href: "/admin/partners/offers/compare", hint: "Side by side scoring of offers", keywords: "compare score", roles: PARTNER_NATIONAL, searchOnly: true },
      { label: "Service offers", href: "/admin/partners/offers?kind=service", hint: "Offers from service providers", keywords: "service provider offer", roles: PARTNER_NATIONAL },
      { label: "FLAME Signature offers", href: "/admin/partners/offers?kind=manufacturer", hint: "Toll manufacturer proposals", keywords: "signature manufacturer toll proposal", roles: PARTNER_NATIONAL },
      { label: "FLAME Signature licences and batches", href: "/admin/partners/signature", hint: "Licences and product batches", keywords: "signature licence license batch", roles: PARTNER_NATIONAL },
      { label: "Signature batches", href: "/admin/partners/signature/batches", hint: "Every product batch", keywords: "batch lot", roles: PARTNER_NATIONAL, searchOnly: true },
      { label: "New Signature licence", href: "/admin/partners/signature/licences/new", hint: "Start a licence", keywords: "add create licence license", roles: PARTNER_NATIONAL, searchOnly: true },
      { label: "Territories", href: "/admin/partners/territories", hint: "Area rights given to partners", keywords: "territory area exclusive rights region province city", roles: PARTNER_NATIONAL },
      { label: "New territory", href: "/admin/partners/territories/new", hint: "Give area rights to a partner", keywords: "add create appoint", roles: PARTNER_NATIONAL, searchOnly: true },
      { label: "Commissions", href: "/admin/partners/commissions", hint: "Commissions recorded for partners", keywords: "commission earnings komisyon", roles: COMMISSION_DESK },
      { label: "Commission payouts", href: "/admin/partners/commissions/payouts", hint: "Payout batches", keywords: "payout pay bayad", roles: COMMISSION_DESK, searchOnly: true },
      { label: "Commission rules", href: "/admin/partners/commissions/rules", hint: "Rates and rules", keywords: "rate rule percent", roles: COMMISSION_DESK, searchOnly: true },
      { label: "Reconcile commissions", href: "/admin/partners/commissions/reconcile", hint: "Match records against payouts", keywords: "reconcile match check", roles: COMMISSION_DESK, searchOnly: true },
      { label: "Simulate a commission", href: "/admin/partners/commissions/simulate", hint: "Try a rule before using it", keywords: "simulate test calculator", roles: COMMISSION_DESK, searchOnly: true },
      { label: "Record a commission", href: "/admin/partners/commissions/new", hint: "Add a commission by hand", keywords: "add new create", roles: ["super_admin", "finance"], searchOnly: true },
      { label: "Sample tests", href: "/admin/partners/samples", hint: "Product samples sent for testing", keywords: "sample test quality", roles: PARTNER_DESK },
      { label: "Complaints", href: "/admin/partners/complaints", hint: "Complaints about partners", keywords: "complaint reklamo problem", roles: PARTNER_NATIONAL },
      { label: "Complaint settings", href: "/admin/partners/complaints/settings", hint: "Deadlines and categories for complaints", keywords: "settings deadline", roles: PARTNER_NATIONAL, searchOnly: true },
      { label: "Penalties", href: "/admin/partners/penalties", hint: "Penalties recorded for partners", keywords: "penalty fine multa", roles: COMMISSION_DESK },
      { label: "Sanctions", href: "/admin/partners/sanctions", hint: "Suspensions and other sanctions", keywords: "sanction suspend suspension", roles: PARTNER_NATIONAL },
      { label: "Contracts", href: "/admin/partners/contracts", hint: "Partner contracts and signatures", keywords: "contract agreement kontrata sign", roles: PARTNER_NATIONAL },
      { label: "New contract", href: "/admin/partners/contracts/new", hint: "Prepare a contract for a partner", keywords: "add create", roles: PARTNER_NATIONAL, searchOnly: true },
      { label: "Contract templates", href: "/admin/partners/contracts/templates", hint: "Standard contract wording", keywords: "template wording", roles: PARTNER_NATIONAL, searchOnly: true },
    ],
  },
  {
    key: "real-estate", label: "Real estate", hint: "Mapiles Realty Corporate H records",
    items: [
      { label: "Real Estate overview", href: "/admin/real-estate", hint: "All real estate records at a glance", keywords: "real estate property mapiles corporate h bahay lupa", roles: ADMIN },
      { label: "Real estate results", href: "/admin/real-estate/results", hint: "How many inquiries, applicants, referrals and viewings, and which partners are active", keywords: "results report numbers statistics stats count inquiries applicants referrals viewings active partners resulta bilang ulat", roles: ADMIN },
      { label: "Accreditation", href: "/admin/real-estate/accreditation", hint: "Approve Marketing Associates and Sales Managers of Mapiles Realty, and the Mapiles teams", keywords: "accreditation accredited approve approval applicant marketing associate sales manager team mapiles aprubahan", roles: ADMIN },
      { label: "Properties on the website", href: "/admin/real-estate/listings", hint: "Add, publish and check Mapiles Realty properties, and the broker details", keywords: "property properties listing listings post publish photos price broker license prc bahay lupa pwesto", roles: ADMIN },
      { label: "Add a property", href: "/admin/real-estate/listings/new", hint: "Paste a mapiles.ai link or type it in (saved as a draft first)", keywords: "add new property listing post copy paste link mapiles.ai", roles: ADMIN, searchOnly: true },
      { label: "Broker details", href: "/admin/real-estate/listings/partner", hint: "The licensed broker shown on every property, and who answers the chats", keywords: "broker license prc dhsud mapiles partner", roles: ADMIN, searchOnly: true },
      { label: "Who referred whom", href: "/admin/real-estate/referred", hint: "Which partner introduced each buyer or property owner", keywords: "referral tracking partner buyer seller introduced credit", roles: ADMIN },
      { label: "Buyer details", href: "/admin/real-estate/buyers", hint: "How buyers plan to pay, sent to our partners", keywords: "buyer details loan pag-ibig bank cash financing screening bumibili", roles: ADMIN },
      { label: "Property viewings", href: "/admin/real-estate/viewings", hint: "Who asked to see a property, when, and with whom", keywords: "viewing viewings tripping site visit schedule bisita property", roles: ADMIN },
      { label: "Affiliate marketing agreement", href: "/admin/real-estate/agreement", hint: "Upload the PDF that freelance and part-time affiliate marketers read", keywords: "agreement contract affiliate pdf upload commission pay", roles: ADMIN, searchOnly: true },
      { label: "Property inquiries", href: "/admin/real-estate/properties", hint: "People asking about a property", keywords: "property inquiry inquiries house lot bahay lupa tanong", roles: ADMIN },
      { label: "Referral partners", href: "/admin/real-estate/referrals", hint: "Referral partner applications", keywords: "referral partner agent", roles: ADMIN },
      { label: "Career applications", href: "/admin/real-estate/careers", hint: "Job applications for Corporate H", keywords: "career job application applicant trabaho", roles: ADMIN },
    ],
  },
  {
    key: "content", label: "Website content", hint: "Pages, posts, events and lists on the site",
    items: [
      { label: "Social media communities", href: "/admin/communities", hint: "Official groups, pages and channels, their counts and the total community reach", keywords: "community communities facebook group page youtube tiktok followers members subscribers reach impact statistics social media grupo", roles: ADMIN },
      { label: "Update community counts", href: "/admin/communities/update", hint: "Type the latest member and follower counts on one screen", keywords: "count counts update quick bulk followers members bilang", roles: ADMIN, searchOnly: true },
      { label: "Add a community", href: "/admin/communities/new", hint: "Add an official FLAME PH group, page or channel", keywords: "add new community group page channel", roles: ADMIN, searchOnly: true },
      { label: "Community counts waiting for approval", href: "/admin/communities/review", hint: "Approve or reject counts typed by chapter leaders", keywords: "approve approval pending waiting review counts chapter leader aprubahan", roles: ADMIN, count: "communities" },
      { label: "My area's communities", href: "/admin/communities/area", hint: "Chapter leaders: your chapter's groups and pages, and their new counts", keywords: "chapter leader my area communities group page count followers members bilang lugar", roles: CHAPTER_DESK },
      { label: "Add a community for my area", href: "/admin/communities/area/new", hint: "Chapter leaders: add a group or page for your chapter (hidden until an admin approves it)", keywords: "add new community group page chapter", roles: CHAPTER_DESK, searchOnly: true },
      ...ADMIN_TABLES.map((t) => ({ label: t.label, href: `/admin/content/${t.table}`, hint: `Add or edit ${t.label.toLowerCase()}`, keywords: `${t.singular} ${t.table.replace(/_/g, " ")} content edit add`, roles: t.roles })),
    ],
  },
  {
    key: "settings", label: "Settings and tools", hint: "Site switches, release, AI review",
    items: [
      { label: "Settings", href: "/admin/settings", hint: "Site switches (on/off) and limits", keywords: "settings switches toggle on off config limits", roles: ADMIN },
      { label: "Release", href: "/admin/release", hint: "Rollout stage and site health", keywords: "release rollout stage health errors", roles: ADMIN },
      { label: "Ka-FLAME AI review", href: "/admin/ai", hint: "AI answers members marked not helpful", keywords: "ai kaflame ka flame answers thumbs feedback", roles: ADMIN, count: "ai" },
      { label: "Design system", href: "/admin/design-system", hint: "Colours, buttons and styles used on the site", keywords: "design colors colours buttons style", roles: STAFF },
    ],
  },
];

// Every form type also opens the Form inbox already filtered to it, so "chapter builder" or "nominate" finds those forms.
ADMIN_MENU[0].items.push(
  ...Object.values(FORMS).map((f) => ({
    label: `Form inbox: ${f.title}`, href: `/admin/submissions?type=${encodeURIComponent(f.type)}`,
    hint: "Form inbox, showing only this form", keywords: `${f.type.replace(/-/g, " ")} applications inquiries form`, roles: ADMIN, searchOnly: true,
  })),
  { label: "Form inbox: Business listing reports", href: "/admin/submissions?type=business-report", hint: "Form inbox, showing only this form", keywords: "business report listing complaint", roles: ADMIN, searchOnly: true },
);

/** The menu one person may see: groups with at least one row for their roles. */
export function adminMenuFor(roles: Role[]): AdminMenuGroup[] {
  return ADMIN_MENU
    .map((g) => ({ ...g, items: g.items.filter((i) => i.roles.some((r) => roles.includes(r))) }))
    .filter((g) => g.items.length);
}

/** Which "waiting" numbers this person may see (the layout counts only these). */
export function countKeysFor(groups: AdminMenuGroup[]): AdminCountKey[] {
  return [...new Set(groups.flatMap((g) => g.items.map((i) => i.count).filter(Boolean) as AdminCountKey[]))];
}
