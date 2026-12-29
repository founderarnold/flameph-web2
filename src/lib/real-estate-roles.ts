// The two kinds of real estate users on flameph.org, and what each page tells them (owner, 28 Dec 2026):
//   accredited  signed an accreditation agreement with Mapiles Realty Corporate H or another Mapiles team
//   affiliate   signed up as a freelancer or part-timer, as a FLAME PH affiliate marketer only
// One place for the words, so every page, form, caption and record says the same. No imports, so tests can run it directly.

export const RE_BROKER = "Dr. Joliber Mapiles";
export type PartnerKind = "accredited" | "affiliate";

/** The answer on the referral partner form that means "accredited". */
export const SIGNED_ANSWER = "I already signed an accreditation agreement with Mapiles Realty";
/** Owner, 29 Dec 2026: two positions only. Records saved before that day keep their old title and are read as the new one. */
export const PARTNER_TITLES = ["Marketing Associate", "Sales Manager"];
const OLD_TITLES: Record<string, string> = { "Referral sales associate": "Marketing Associate", "Referral manager": "Sales Manager", "Referral director": "Sales Manager" };
export const partnerTitle = (v: string | null): string | null => { const t = v ? OLD_TITLES[v] ?? v : null; return t && PARTNER_TITLES.includes(t) ? t : null; };
export const KIND_LABEL: Record<PartnerKind, string> = { accredited: "Accredited with Mapiles Realty", affiliate: "FLAME PH affiliate marketer" };

/** The answer that means "a freelancer invited by a Mapiles agent". */
export const PART_TIME_ANSWER = "Part-time or freelance referral partner only";

/**
 * A Mapiles agent code: the number in their mapiles.ai affiliate link (https://mapiles.ai/?ref=12345678), pasted as the
 * whole link or as the number alone. Null when there is none.
 */
export function agentCode(v: unknown): string | null {
  const s = typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, 2000) : "";
  return (s.match(/[?&]ref=(\d{6,12})(?!\d)/i) ?? s.match(/^(\d{6,12})$/))?.[1] ?? null;
}
export const lastFour = (code: string) => code.slice(-4);

/** Who the people sharing a property can be (owner, 29 Dec 2026). */
export const WHO_WE_ARE = "Some are accredited licensed brokers or licensed salespersons. Others are referral partners or affiliate marketers.";

/** The first text wins on each page; keep them short enough to read on a phone. */
export const ROLE_NOTES: Record<PartnerKind, { who: string; notes: { title: string; text: string }[] }> = {
  accredited: {
    who: "You signed an accreditation agreement with Mapiles Realty Corporate H or another Mapiles team.",
    notes: [
      { title: "Commissions", text: "All the details are in the accreditation agreement you signed. They are also explained at the bootcamps and at the product or project knowledge seminars (PKS) of each developer or owner. Please refer to the agreement you signed." },
      { title: "Your role", text: "Under that agreement you are a Marketing Associate or a Sales Manager. Some accredited partners are also licensed real estate brokers or licensed real estate salespersons. If you are one, add your own PRC details and your posts will show them beside the license of Dr. Joliber Mapiles." },
    ],
  },
  affiliate: {
    who: "You signed up as a freelancer or part-timer, as a FLAME PH affiliate marketer only, invited by a Mapiles Realty agent.",
    notes: [
      { title: "Commissions or pay", text: "These are to be discussed in the FLAME PH affiliate marketing agreement. Until you have read and signed it, no pay is promised." },
      { title: "Your role", text: "You share properties and introduce people for the Mapiles agent who invited you. You are a FLAME PH affiliate marketer, not accredited with Mapiles Realty. The licensed broker and the accredited team handle the viewing, papers and closing." },
    ],
  },
};

type Broker = { broker_name: string; prc_no: string };
/** "Dr. Joliber Mapiles, PRC license no. 000". Without recorded details it names the broker only: a number is never guessed. */
export const brokerText = (b?: Broker | null) => (b?.prc_no ? `${b.broker_name}, PRC license no. ${b.prc_no}` : `${RE_BROKER}, whose PRC license number is shown with every property`);

/** The rule both kinds follow in every post. */
export const postRule = (b?: Broker | null) => `Every property post must show the PRC license of the broker (${brokerText(b)}) and say that it is for affiliate marketing of Mapiles Realty. The Share buttons and captions here already do.`;

/** For buyers and tenants, on every property. */
export const postNotes = (b?: Broker | null) => [
  "This post is for affiliate marketing of Mapiles Realty.",
  `The people who share our properties work with Mapiles Realty. ${WHO_WE_ARE}`,
  `The licensed broker is ${brokerText(b)}. Confirm the price, papers, viewing and reservation with Mapiles Realty before you pay anything.`,
];

/** A partner's own PRC license, beside the broker's. `checked`: the day an admin checked it with the PRC, or null. */
export type OwnLicense = { kind: "broker" | "salesperson"; no: string; until: string; checked: string | null };
export const LICENSE_ANSWERS = { none: "No, I work under the license of Dr. Joliber Mapiles", broker: "Yes, I am a PRC-licensed real estate broker", salesperson: "Yes, I am a PRC-accredited real estate salesperson" } as const;
export const LICENSE_KIND: Record<OwnLicense["kind"], string> = { broker: "licensed real estate broker", salesperson: "PRC-accredited real estate salesperson" };
export const licenseText = (l: OwnLicense) => `${LICENSE_KIND[l.kind]}, PRC ${l.kind === "broker" ? "license" : "accreditation"} no. ${l.no}`;
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
export const licenseShows = (l: OwnLicense, on = today()) => Boolean(l.checked) && l.until >= on;
/** A PRC number as typed: digits, sometimes with a dash or letters in front. */
export const prcNumber = (v: unknown): string | null => { const s = typeof v === "string" ? v.trim().toUpperCase() : ""; return /^(?=.*\d{4})[A-Z0-9][A-Z0-9 -]{3,19}$/.test(s) ? s : null; };
/** The license in an application (partner or career form), or null when there is none or it is not complete. */
export function ownLicense(a: Record<string, unknown> | null): OwnLicense | null {
  const said = a?.own_license ?? (String(a?.broker_status ?? "").startsWith("Licensed") ? LICENSE_ANSWERS.broker : String(a?.salesperson_status ?? "").startsWith("Accredited") ? LICENSE_ANSWERS.salesperson : "");
  const kind = said === LICENSE_ANSWERS.broker ? "broker" : said === LICENSE_ANSWERS.salesperson ? "salesperson" : null;
  const no = prcNumber(a?.own_prc_no), day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null), until = day(a?.own_prc_until);
  return kind && no && until ? { kind, no, until, checked: day(a?.own_prc_checked) } : null;
}

/** Who shares: which kind of partner, and the Mapiles agent the post comes from. */
export type Sharer = { kind: PartnerKind; title?: string | null; agent?: string | null; license?: OwnLicense | null };
/**
 * "Referral manager, accredited with Mapiles Realty (agent code 12345678)" or "FLAME PH affiliate marketer (from Mapiles
 * agent code ending 5678)". A partner's own PRC license is named only after an admin checked it, and while it is valid.
 */
export const sharerText = (s: Sharer) => s.kind === "accredited"
  ? `${s.title ?? "Referral partner"}, accredited with Mapiles Realty${s.license && licenseShows(s.license) ? `, ${licenseText(s.license)}` : ""}${s.agent ? ` (agent code ${s.agent})` : ""}`
  : `${KIND_LABEL.affiliate}${s.agent ? ` (from Mapiles agent code ending ${lastFour(s.agent)})` : ""}`;

/** Under a shared caption, so the labels travel with the post: who shares it, whose listing it is, and the licensed broker. */
export function captionNote(b: Broker, lang: "tl" | "en", by?: Sharer | null): string {
  const broker = `Licensed broker: ${b.broker_name}, PRC license no. ${b.prc_no}.`;
  return lang === "tl"
    ? `(${by ? `Shared by: ${sharerText(by)}. ` : ""}Para sa affiliate marketing ng Mapiles Realty. ${broker})`
    : `(${by ? `Shared by: ${sharerText(by)}. ` : ""}For affiliate marketing of Mapiles Realty. ${broker})`;
}

/** `code`: an accredited partner's own Mapiles agent code, or for an affiliate marketer the code of the agent who invited them. */
export type PartnerRole = { kind: PartnerKind; title: string | null; team: string | null; code: string | null; license?: OwnLicense; record?: string };
/** Where that code is kept in the application record. */
export const CODE_KEY: Record<PartnerKind, string> = { accredited: "mapiles_code", affiliate: "invited_by_code" };
/** `record` says which row it is, so a missing code can be saved there. */
type Row = { answers: Record<string, unknown> | null; at: string; record?: string };

/**
 * Which kind a partner is, from their approved records: an admin's choice first, then their own answer on the form. An
 * approved Corporate H career application is accredited. The newest approved record wins.
 */
export function partnerRole(referrals: Row[], careers: Row[]): PartnerRole | null {
  const say = (r: Row, k: string) => { const v = r.answers?.[k]; return typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null; };
  const own = (r: Row) => { const l = ownLicense(r.answers); return l ? { license: l } : {}; };
  const all = [
    ...referrals.map((r) => {
      const set = say(r, "partner_kind");
      const kind: PartnerKind = set === "accredited" || set === "affiliate" ? set : say(r, "participation") === SIGNED_ANSWER ? "accredited" : "affiliate";
      const title = partnerTitle(say(r, "partner_title"));
      return { at: r.at, role: { kind, title: kind === "accredited" ? title : null, team: kind === "accredited" ? say(r, "partner_team") : null, code: agentCode(r.answers?.[CODE_KEY[kind]]), ...(kind === "accredited" ? own(r) : {}), ...(r.record ? { record: r.record } : {}) } };
    }),
    ...careers.map((r) => ({ at: r.at, role: { kind: "accredited" as const, title: partnerTitle(say(r, "partner_title") ?? say(r, "position_applied")), team: say(r, "partner_team"), code: agentCode(r.answers?.mapiles_code), ...own(r), ...(r.record ? { record: r.record } : {}) } })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return all[0]?.role ?? null;
}

// ---- Accreditation (owner, 29 Dec 2026) ---------------------------------------------------------------------------------

/** The only team for now. An admin can add other Mapiles teams (settings row "mapiles_teams"). */
export const FIRST_TEAM = "Mapiles Realty Corporate H";
export function readTeams(v: unknown): string[] {
  const more = Array.isArray(v) ? v.flatMap((x) => (typeof x === "string" && x.trim().length >= 3 ? [x.trim().replace(/\s+/g, " ").slice(0, 80)] : [])) : [];
  return [FIRST_TEAM, ...more].filter((t, i, all) => all.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i).slice(0, 40);
}

export type Standing = "waiting" | "accredited" | "affiliate" | "stopped";
export const STANDING: Record<Standing, string> = { waiting: "Waiting for approval", accredited: "Accredited", affiliate: "Affiliate marketers", stopped: "Not approved or stopped" };
const APPROVED = ["approved", "active", "company_approved", "onboarded"], STOPPED = ["suspended", "inactive", "not_selected", "withdrawn"];
/** Where one application stands, from its status and the kind of partner on record. */
export const standingOf = (section: "referrals" | "careers", status: string, answers: Record<string, unknown> | null): Standing =>
  STOPPED.includes(status) ? "stopped" : !APPROVED.includes(status) ? "waiting"
    : section === "careers" || partnerRole([{ answers, at: "" }], [])?.kind === "accredited" ? "accredited" : "affiliate";

/** What a MarketplacePH store and listing say about the person who posts. A license counts only once an admin checked it. */
export function sellerAs(role: PartnerRole | null): { postedBy: "broker" | "salesperson" | "referral"; sellerType: "real_estate_broker" | "real_estate_salesperson" | "referral_partner" } {
  const l = role?.kind === "accredited" && role.license && licenseShows(role.license) ? role.license.kind : null;
  return l === "broker" ? { postedBy: "broker", sellerType: "real_estate_broker" } : l === "salesperson" ? { postedBy: "salesperson", sellerType: "real_estate_salesperson" } : { postedBy: "referral", sellerType: "referral_partner" };
}
