// The two kinds of real estate users on flameph.org, and what each page tells them (owner, 28 Dec 2026):
//   accredited  signed an accreditation agreement with Mapiles Realty Corporate H or another Mapiles team
//   affiliate   signed up as a freelancer or part-timer, as a FLAME PH affiliate marketer only
// One place for the words, so every page, form, caption and record says the same. No imports, so tests can run it directly.

export const RE_BROKER = "Dr. Joliber Mapiles";
export type PartnerKind = "accredited" | "affiliate";

/** The answer on the referral partner form that means "accredited". */
export const SIGNED_ANSWER = "I already signed an accreditation agreement with Mapiles Realty";
export const PARTNER_TITLES = ["Referral sales associate", "Referral manager", "Referral director"];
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

/** The first text wins on each page; keep them short enough to read on a phone. */
export const ROLE_NOTES: Record<PartnerKind, { who: string; notes: { title: string; text: string }[] }> = {
  accredited: {
    who: "You signed an accreditation agreement with Mapiles Realty Corporate H or another Mapiles team.",
    notes: [
      { title: "Commissions", text: "All the details are in the accreditation agreement you signed. They are also explained at the bootcamps and at the product or project knowledge seminars (PKS) of each developer or owner. Please refer to the agreement you signed." },
      { title: "Your role", text: "Under that agreement you are a referral sales associate, referral manager or referral director. Not all accredited partners are licensed real estate brokers or licensed real estate salespersons. Say you are one only if you hold that license yourself, and show your own PRC details when you do." },
    ],
  },
  affiliate: {
    who: "You signed up as a freelancer or part-timer, as a FLAME PH affiliate marketer only, invited by a Mapiles Realty agent.",
    notes: [
      { title: "Commissions or pay", text: "These are to be discussed in the FLAME PH affiliate marketing agreement. Until you have read and signed it, no pay is promised." },
      { title: "Your role", text: "You share properties and introduce people for the Mapiles agent who invited you. You are a FLAME PH affiliate marketer only, not accredited with Mapiles Realty. Not all affiliate marketers are licensed real estate brokers or licensed real estate salespersons." },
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
  "The person who shared it is a referral partner. Not all referral partners are licensed real estate brokers or licensed real estate salespersons. If someone says they are, ask for their PRC details.",
  `The licensed broker is ${brokerText(b)}. Confirm the price, papers, viewing and reservation with Mapiles Realty before you pay anything.`,
];

/** Who shares: which kind of partner, and the Mapiles agent the post comes from. */
export type Sharer = { kind: PartnerKind; title?: string | null; agent?: string | null };
/** "Referral manager, accredited with Mapiles Realty (agent code 12345678)" or "FLAME PH affiliate marketer (from Mapiles agent code ending 5678)". */
export const sharerText = (s: Sharer) => s.kind === "accredited"
  ? `${s.title ?? "Referral partner"}, accredited with Mapiles Realty${s.agent ? ` (agent code ${s.agent})` : ""}`
  : `${KIND_LABEL.affiliate}${s.agent ? ` (from Mapiles agent code ending ${lastFour(s.agent)})` : ""}`;

/** Under a shared caption, so the labels travel with the post: who shares it, whose listing it is, and the licensed broker. */
export function captionNote(b: Broker, lang: "tl" | "en", by?: Sharer | null): string {
  const broker = `Licensed broker: ${b.broker_name}, PRC license no. ${b.prc_no}.`;
  return lang === "tl"
    ? `(${by ? `Shared by: ${sharerText(by)}. ` : ""}Para sa affiliate marketing ng Mapiles Realty. ${broker} Hindi lahat ng referral partner ay licensed broker o salesperson.)`
    : `(${by ? `Shared by: ${sharerText(by)}. ` : ""}For affiliate marketing of Mapiles Realty. ${broker} Not all referral partners are licensed brokers or salespersons.)`;
}

/** `code`: an accredited partner's own Mapiles agent code, or for an affiliate marketer the code of the agent who invited them. */
export type PartnerRole = { kind: PartnerKind; title: string | null; team: string | null; code: string | null; record?: string };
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
  const all = [
    ...referrals.map((r) => {
      const set = say(r, "partner_kind");
      const kind: PartnerKind = set === "accredited" || set === "affiliate" ? set : say(r, "participation") === SIGNED_ANSWER ? "accredited" : "affiliate";
      const title = say(r, "partner_title");
      return { at: r.at, role: { kind, title: kind === "accredited" && title && PARTNER_TITLES.includes(title) ? title : null, team: kind === "accredited" ? say(r, "partner_team") : null, code: agentCode(r.answers?.[CODE_KEY[kind]]), ...(r.record ? { record: r.record } : {}) } };
    }),
    ...careers.map((r) => ({ at: r.at, role: { kind: "accredited" as const, title: null, team: null, code: agentCode(r.answers?.mapiles_code), ...(r.record ? { record: r.record } : {}) } })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return all[0]?.role ?? null;
}
