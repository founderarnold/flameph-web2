// A quick look at which way of paying may fit a buyer. A guide for the conversation only: never an approval, and the
// Pag-IBIG Fund, the bank or the developer always decides. Only type imports, so tests can run it directly.
import type { Payment } from "@/lib/buyer-form";

/**
 * Published guides, looked up 29 Dec 2026. Change them here when Pag-IBIG changes its rules.
 * Regular loan: 24 monthly savings, up to 65 years old when applying, paid by 70, monthly payment up to 35% of gross
 * income, up to ₱10 million (tahananmo.com, 4 Sep 2026; ren.ph, 12 Jul 2026).
 * Expanded 4PH: no housing loan yet, income limits below (OFWs have none), price ceilings (ren.ph; ezpera.ph, Jul 2026).
 * Banks: 21 years old and up, with the loan ending by about 65 to 70 (BDO, 2024). Each bank sets its own rules.
 */
export const GUIDE = { on: "29 Dec 2026", months: 24, applyAge: 65, endAge: 70, share: 0.35, max: 10_000_000, years: 30, rate: 0.07, lend: 0.9,
  fourPh: { ncr: 47_856, outside: 34_686, house: 950_000, condo: 1_800_000 }, bankAge: 21 } as const;

export type BuyerAnswers = Record<string, string | undefined>;
export type Point = { ok: true | false | null; text: string };
export type Way = { key: Exclude<Payment, "unsure">; points: Point[]; result: "ready" | "confirm" | "fix" };
export const RESULT: Record<Way["result"], { text: string; tone: string }> = {
  ready: { text: "Looks ready to apply", tone: "bg-ok-soft text-ok" }, confirm: { text: "Some things to confirm", tone: "bg-warn-soft text-warn" }, fix: { text: "Something to fix first", tone: "bg-flame-soft text-flame-strong" },
};

const num = (v?: string) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const peso = (n: number) => `₱${Math.round(n).toLocaleString("en-PH")}`;
export function ageOn(birth: string | undefined, today: string): number | null {
  if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  const n = Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0);
  return n >= 0 && n < 120 ? n : null;
}
/** The equal monthly payment for a loan. */
export const monthly = (loan: number, years: number, rate: number = GUIDE.rate) => { const r = rate / 12, n = years * 12; return n > 0 ? (loan * r) / (1 - (1 + r) ** -n) : Infinity; };

export function screen(a: BuyerAnswers, today: string, price?: number | null) {
  const own = num(a.income) + num(a.other_income), co = a.has_co === "Yes" ? num(a.co_income) + num(a.co_other) : 0, total = own + co, debts = num(a.loans), cash = num(a.cash_ready);
  const room = Math.max(0, Math.floor(total * GUIDE.share - debts)), age = ageOn(a.birth_date, today);
  const years = age === null ? 0 : Math.max(0, Math.min(GUIDE.years, GUIDE.endAge - age));
  const loan = price ? Math.max(0, price - Math.max(cash, price * (1 - GUIDE.lend))) : null, each = loan !== null && years > 0 ? monthly(loan, years) : null;
  const ncr = /metro manila|\bncr\b|national capital/i.test(a.province ?? ""), abroad = (a.work ?? "").startsWith("OFW");

  const income: Point = total > 0 ? { ok: true, text: `Income of ${peso(total)} a month${co ? ", with the co-borrower" : ""}.` } : { ok: false, text: "No monthly income was given. A co-borrower with income may help." };
  const fits: Point = each === null ? { ok: null, text: `Up to about ${peso(room)} a month fits the 35% guide. Compare it with the payment for the property they choose.` }
    : each <= room ? { ok: true, text: `About ${peso(each)} a month for this property fits their limit of about ${peso(room)}.` }
    : { ok: false, text: `About ${peso(each)} a month for this property is over their limit of about ${peso(room)}. A bigger down payment, a co-borrower or a lower price may help.` };
  const old: Point = age === null ? { ok: null, text: "Ask for their date of birth." } : age < 18 ? { ok: false, text: "The buyer must be at least 18." }
    : age > GUIDE.applyAge ? { ok: false, text: `They are ${age}. Pag-IBIG accepts up to ${GUIDE.applyAge} when applying. A younger co-borrower may apply instead.` } : { ok: true, text: `They are ${age}, so the loan can run up to ${years} ${years === 1 ? "year" : "years"}.` };
  const saved: Point = a.pagibig === "24 months or more" ? { ok: true, text: "At least 24 months of Pag-IBIG savings." } : a.pagibig === "Not sure" || !a.pagibig ? { ok: null, text: "Check their Pag-IBIG savings on Virtual Pag-IBIG. They need 24 months." }
    : { ok: false, text: `They need ${GUIDE.months} months of Pag-IBIG savings. Ask Pag-IBIG how to complete them.` };
  const missed = a.housing_loan === "Yes, with missed payments";
  const good: Point = missed ? { ok: false, text: "Bring the missed housing loan payments up to date first." } : { ok: true, text: "No missed housing loan payments." };
  const limit = ncr ? GUIDE.fourPh.ncr : GUIDE.fourPh.outside;

  const way = (key: Way["key"], points: Point[]): Way => ({ key, points, result: points.some((p) => p.ok === false) ? "fix" : points.some((p) => p.ok === null) ? "confirm" : "ready" });
  const ways: Way[] = [
    way("4ph", [old, saved,
      a.housing_loan === "No" ? { ok: true, text: "No housing loan yet. 4PH is for first-time buyers." } : { ok: false, text: "4PH is for buyers without a housing loan, and that includes the husband or wife." },
      income, abroad ? { ok: true, text: "OFWs have no income limit for 4PH." } : total <= limit ? { ok: true, text: `Within the 4PH income limit of about ${peso(limit)} a month${ncr ? " in Metro Manila" : " outside Metro Manila"}.` } : { ok: false, text: `Over the 4PH income limit of about ${peso(limit)} a month${ncr ? " in Metro Manila" : " outside Metro Manila"}. Try the regular loan.` },
      !price || price <= GUIDE.fourPh.house ? { ok: null, text: `The home must be in an accredited 4PH project: up to about ${peso(GUIDE.fourPh.house)} for a house and lot, or ${peso(GUIDE.fourPh.condo)} for a condo.` }
        : price <= GUIDE.fourPh.condo ? { ok: null, text: `At ${peso(price)}, this can be 4PH only if it is an accredited condo.` } : { ok: false, text: `At ${peso(price)}, this property is over the 4PH price limit.` }]),
    way("pagibig", [old, saved, good, income, fits, ...(loan !== null && loan > GUIDE.max ? [{ ok: false as const, text: `The loan would be over the Pag-IBIG limit of ${peso(GUIDE.max)}.` }] : [])]),
    way("bank", [age === null ? old : age < GUIDE.bankAge ? { ok: false, text: `Banks usually lend from age ${GUIDE.bankAge}.` } : age >= 65 ? { ok: false, text: "Bank loans usually end by age 65 to 70." } : { ok: true, text: `They are ${age}. Bank loans usually end by age 65 to 70.` }, good, income, fits, { ok: null, text: "Each bank checks credit history and has its own lowest income. Ask before applying." }]),
    way("inhouse", [income, fits, { ok: null, text: "The developer sets the down payment, interest and years. In-house interest is often higher than Pag-IBIG or a bank, so compare the total." }]),
    way("cash", [price && cash >= price ? { ok: true, text: `The money ready (${peso(cash)}) covers the price.` } : cash ? { ok: price ? false : null, text: price ? `The money ready is ${peso(cash)}. The price is ${peso(price)}.` : `The money ready is ${peso(cash)}. Compare it with the price.` } : { ok: null, text: "Ask how much is ready." }, { ok: null, text: "Ask for proof of funds, such as a bank certificate, before a reservation." }]),
  ];
  return { total, debts, room, age, years, each, loan, ways };
}

/** What to prepare. The usual papers; the final list comes from the lender. */
export function papers(payment: Payment, work?: string): string[] {
  const id = ["Two valid government IDs", "Birth certificate, or marriage certificate if married", "TIN"];
  if (payment === "cash") return [...id, "Proof of funds, such as a bank certificate"];
  const income = work?.startsWith("OFW") ? ["Employment contract", "Proof of remittance for the last 12 months", "Special power of attorney, if someone signs for you"]
    : work?.startsWith("Own business") || work?.startsWith("Freelancer") ? ["Business registration (DTI, SEC or Mayor's permit), or contracts", "Income tax returns for the last 2 years", "Bank statements for the last 6 months"]
    : work?.startsWith("Pension") ? ["Proof of the pension, remittance or rent", "Bank statements for the last 6 months"]
    : ["Certificate of employment with salary", "Payslips for the last 3 months", "Income tax return or BIR Form 2316"];
  return [...id, ...income, ...(payment === "4ph" || payment === "pagibig" || payment === "unsure" ? ["Pag-IBIG Member's Data Record and proof of savings"] : [])];
}
