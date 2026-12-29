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

/** The first text wins on each page; keep them short enough to read on a phone. */
export const ROLE_NOTES: Record<PartnerKind, { who: string; notes: { title: string; text: string }[] }> = {
  accredited: {
    who: "You signed an accreditation agreement with Mapiles Realty Corporate H or another Mapiles team.",
    notes: [
      { title: "Commissions", text: "All the details are in the accreditation agreement you signed. They are also explained at the bootcamps and at the product or project knowledge seminars (PKS) of each developer or owner. Please refer to the agreement you signed." },
      { title: "Your role", text: "Under that agreement you are a referral sales associate, referral manager or referral director only. You are not a licensed real estate broker or a licensed real estate salesperson." },
    ],
  },
  affiliate: {
    who: "You signed up as a freelancer or part-timer, as a FLAME PH affiliate marketer only.",
    notes: [
      { title: "Commissions or pay", text: "These are to be discussed in the FLAME PH affiliate marketing agreement. Until you have read and signed it, no pay is promised." },
      { title: "Your role", text: "You share properties and introduce people. You are not a licensed real estate broker or a licensed real estate salesperson, and you are not accredited with Mapiles Realty." },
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
  "The person who shared it is a referral partner, not a licensed real estate broker or a licensed real estate salesperson.",
  `The licensed broker is ${brokerText(b)}. Confirm the price, papers, viewing and reservation with Mapiles Realty before you pay anything.`,
];

/** One line under a shared caption, so the notes travel with the post. */
export const captionNote = (b: Broker, lang: "tl" | "en") => lang === "tl"
  ? `(Para sa affiliate marketing ng Mapiles Realty. Licensed broker: ${b.broker_name}, PRC license no. ${b.prc_no}. Referral partner lang ako, hindi licensed broker o salesperson.)`
  : `(For affiliate marketing of Mapiles Realty. Licensed broker: ${b.broker_name}, PRC license no. ${b.prc_no}. I am a referral partner only, not a licensed broker or salesperson.)`;

export type PartnerRole = { kind: PartnerKind; title: string | null; team: string | null };
type Row = { answers: Record<string, unknown> | null; at: string };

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
      return { at: r.at, role: { kind, title: kind === "accredited" && title && PARTNER_TITLES.includes(title) ? title : null, team: kind === "accredited" ? say(r, "partner_team") : null } };
    }),
    ...careers.map((r) => ({ at: r.at, role: { kind: "accredited" as const, title: null, team: null } })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return all[0]?.role ?? null;
}
