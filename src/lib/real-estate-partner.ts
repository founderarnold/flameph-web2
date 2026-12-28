// Owner, 28 Dec 2026: everyone who joins Real Estate for MSMEs is under Mapiles Realty Corporate H. One place for the
// name and the sentence, so every page, form and record says the same. No imports, so tests can run it directly.

export const RE_PARTNER = "Mapiles Realty Corporate H";
export const RE_PARTNER_LINE = `${RE_PARTNER} is the only authorized partner of FLAME PH for real estate careers and transactions.`;

/** What that means for the person reading each page. */
export const RE_PARTNER_FOR = {
  client: "Your request goes to their team.",
  owner: "Your property goes to their team for review.",
  referral: "Approved referral partners work under their team.",
  career: "Everyone who applies here is applying to their team.",
} as const;
