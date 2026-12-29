// The two positions people can choose under "Join Mapiles Realty Corporate H" (owner, 29 Dec 2026).
// No pay amounts here: commissions are in the accreditation agreement each person signs. No imports, so tests can run it.

export type Position = {
  key: string; title: string;
  /** The same position on the Mapiles recruitment form, which uses its own names. */
  mapiles: string;
  short: string; does: string[]; fits: string; earns: string;
};

export const POSITIONS: Position[] = [
  {
    key: "marketing-associate", title: "Marketing Associate", mapiles: "Agent / Broker",
    short: "You find people who need a property and introduce them to the team. This is where to start if you are new.",
    does: [
      "Share properties with people you know, on social media and in your business groups.",
      "Ask what each person needs: place, budget, and how they plan to pay.",
      "Introduce them to the team, follow up, and join the viewing when you can.",
      "Learn each project at the bootcamp and the product seminars (PKS).",
    ],
    fits: "Good for business owners, online sellers, employees with free evenings, and anyone who knows many people.",
    earns: "You earn a commission when a person you introduced completes a purchase or lease. Your accreditation agreement says how much and when it is paid.",
  },
  {
    key: "sales-manager", title: "Sales Manager", mapiles: "Manager",
    short: "You lead and coach a sales team, and you help them close properly.",
    does: [
      "Train and guide a team. The FLAME PH sign-up asks for at least 20 agents.",
      "Set weekly goals and check that every client gets an answer.",
      "Help your team with viewings, papers and difficult questions.",
      "Make sure every post shows the PRC license and follows the rules.",
    ],
    fits: "Good for people who already led a sales team, a branch or a large network.",
    earns: "You earn from the sales you help complete. Ask Mapiles Realty how the sales of your team count for you, and read it in the agreement before you sign.",
  },
];
export const positionOf = (key: unknown): Position | undefined => POSITIONS.find((p) => p.key === key);

/** Why here. Only things that are already on the website or in the owner's own words. */
export const JOIN_REASONS = [
  { title: "A licensed broker stands behind you", text: "You work under Mapiles Realty and the PRC license of Dr. Joliber Mapiles. The broker's team handles the papers and the closing." },
  { title: "You don't start from zero", text: "Properties on flameph.org come with photos, details and ready captions you can share in one tap." },
  { title: "Your introductions are recorded", text: "Your own link and QR poster show that a client came from you." },
  { title: "Buyers you already know", text: "FLAME PH is a community of small businesses, and a growing business often needs a shop, an office or a warehouse." },
  { title: "Your own time", text: "You can start part-time and keep your job or business." },
];

export const EARNING_NOTES = [
  "There is no fixed salary promised here. You earn when a sale or lease is completed.",
  "Property prices are high, so one completed sale can mean more than many small sales. It also takes longer: often weeks or months.",
  "Your income depends on how many people you help, the price, and the rate in your agreement. Some months may have none.",
  "Set aside money for fare, mobile data and taxes.",
];

export const JOIN_TIPS = [
  "List 20 people you know who rent, are growing a business, or plan to buy a home.",
  "Ask what they need first. Share a property only when it fits.",
  "Learn three properties very well before you share many.",
  "Answer on the same day, even if it is only to say you are checking.",
  "Never promise a price, a loan approval or a profit. Ask the licensed broker.",
];

/** Plain arithmetic with the visitor's own numbers. Null when a number is missing or makes no sense. */
export function ownEstimate(price: unknown, rate: unknown, sales: unknown): number | null {
  const n = (v: unknown) => (typeof v === "string" && v.trim() ? Number(v.replace(/[₱,%\s]/g, "")) : NaN);
  const p = n(price), r = n(rate), s = n(sales);
  return p > 0 && p <= 1e10 && r > 0 && r <= 100 && s > 0 && s <= 100 && Number.isInteger(s) ? Math.round(p * r / 100 * s) : null;
}
