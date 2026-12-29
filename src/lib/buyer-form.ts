// The buyer details form (owner, 29 Dec 2026), from Corporate H's "Buyer's Application / Reservation Form" (8 Nov 2025).
// It helps a partner see which way of paying fits a buyer. It holds private details, so it is not in FORMS: it has its own
// route, its own encrypted table (0085), and nothing typed is kept on the phone.
// Left for the paper form on purpose: TIN, 1x1 photo, IDs and signature. They are not needed to check a budget.
import type { Field, FormDef } from "@/lib/forms";

export const BUYER_FORM_PATH = "/real-estate-for-msmes/buyer-details";
export const BUYER_CONSENT = "2026-12-29";
export const BUYER_KEEP_DAYS = 180;

export const PAYMENTS = { "4ph": "Pag-IBIG 4PH housing loan", pagibig: "Regular Pag-IBIG housing loan", bank: "Bank home loan", inhouse: "In-house financing (developer)", cash: "Cash", unsure: "Not sure yet" } as const;
export type Payment = keyof typeof PAYMENTS;
export const WORKS = ["Employed in the Philippines", "OFW or working abroad", "Own business or self-employed", "Freelancer or professional", "Pension, remittance or rent", "No income now"];
export const PAGIBIG = ["24 months or more", "Less than 24 months", "Not a member yet", "Not sure"];
export const HOUSING_LOAN = ["No", "Yes, payments are up to date", "Yes, with missed payments"];
export const FILLED_BY = ["I am the buyer", "I am a partner, filling this in with the buyer beside me"];

const co = { field: "has_co", equals: "Yes" };
const work = { field: "work", equals: WORKS.slice(0, 4) };
export const BUYER_FIELDS: Field[] = [
  { name: "payment", label: "How do you plan to pay?", type: "select", required: true, options: Object.values(PAYMENTS), section: "The property" },
  // Approved partners only (buyerForm). Without an answer, the buyer is the one filling it in.
  { name: "filled_by", label: "Who is filling this in?", type: "select", options: FILLED_BY },
  { name: "subdivision", label: "Subdivision or project name", half: true },
  { name: "unit", label: "Block, lot, size or unit type", placeholder: "Example: Block 3, Lot 12, 42 sqm", half: true },
  { name: "cash_ready", label: "Money ready for the down payment", money: true, placeholder: "₱", help: "An estimate is fine." },

  { name: "name", label: "Buyer's full name", required: true, section: "About the buyer" },
  { name: "birth_date", label: "Date of birth", type: "date", required: true, half: true, help: "Loans have age limits." },
  { name: "marital_status", label: "Marital status", type: "select", required: true, options: ["Single", "Married", "Separated", "Widowed"], half: true },
  { name: "spouse", label: "Name of husband or wife", showIf: { field: "marital_status", equals: "Married" } },
  { name: "email", label: "Email", type: "email", required: true, half: true },
  { name: "mobile", label: "Mobile number", type: "tel", required: true, placeholder: "09XX XXX XXXX", half: true },
  { name: "address", label: "Home address", required: true, placeholder: "House no., street, barangay" },
  { name: "province", label: "Province", required: true, half: true }, { name: "city", label: "City / Municipality", required: true, half: true },

  { name: "work", label: "Main source of income", type: "select", required: true, options: WORKS, section: "Work and income" },
  { name: "employer", label: "Employer or business name", required: true, showIf: work, half: true },
  { name: "position", label: "Position or line of work", required: true, showIf: work, half: true },
  { name: "office_address", label: "Office or business address", showIf: work },
  { name: "income", label: "Monthly income before deductions", required: true, money: true, placeholder: "₱", half: true },
  { name: "other_income", label: "Other monthly income", money: true, placeholder: "₱", half: true },
  { name: "loans", label: "What you pay each month for other loans", required: true, money: true, placeholder: "₱0 if none", help: "Car, salary, credit card and online loans together." },
  { name: "pagibig", label: "How long have you been saving with Pag-IBIG?", type: "select", required: true, options: PAGIBIG },
  { name: "housing_loan", label: "Do you, or your husband or wife, already have a housing loan?", type: "select", required: true, options: HOUSING_LOAN },

  { name: "has_co", label: "Will someone borrow with you?", type: "select", required: true, options: ["No", "Yes"], section: "Co-borrower and permission", help: "A co-borrower's income is added to yours." },
  { name: "co_name", label: "Co-borrower's full name", required: true, showIf: co, half: true },
  { name: "co_relation", label: "How are they related to you?", required: true, showIf: co, half: true },
  { name: "co_employer", label: "Co-borrower's employer or business", showIf: co, half: true },
  { name: "co_position", label: "Co-borrower's position", showIf: co, half: true },
  { name: "co_office", label: "Co-borrower's office address", showIf: co },
  { name: "co_income", label: "Co-borrower's monthly income", required: true, money: true, placeholder: "₱", showIf: co, half: true },
  { name: "co_other", label: "Co-borrower's other monthly income", money: true, placeholder: "₱", showIf: co, half: true },
  { name: "co_ok", label: "The co-borrower knows about this form and agrees that I share their details.", type: "checkbox", required: true, showIf: co },
  { name: "share_ok", label: "", type: "checkbox", required: true },
  { name: "guide_ok", label: "I understand that this is only a guide. It is not a loan approval and it does not reserve a property.", type: "checkbox", required: true },
];

/**
 * `partner`: the name of the partner who asked for the details, so the buyer knows exactly who will read them.
 * `asPartner`: an approved partner has the form open, and may be filling it in with the buyer beside them.
 */
export function buyerForm(partner?: string | null, asPartner = false): FormDef {
  const share = `I allow ${partner ? `${partner.replace(/\.$/, "")}, ` : ""}Mapiles Realty Corporate H and FLAME PH to see these details, including my age, marital status and income, only to help me find a way to pay for a property. I can ask for them to be deleted anytime.`;
  return {
    type: "real-estate-buyer", title: "Buyer Details", endpoint: "/api/real-estate/buyer", markOptional: true, submitLabel: "Send These Details",
    intro: "About 5 minutes. Please do not type your TIN, bank account or any password here.",
    fields: BUYER_FIELDS.filter((f) => asPartner || f.name !== "filled_by").map((f) => (f.name === "share_ok" ? { ...f, label: share } : f.name === "filled_by" ? { ...f, required: true } : f)),
    success: "Your details were sent safely. You will be contacted about the ways to pay that may fit you.",
  };
}
export const paymentKey = (label?: string): Payment => (Object.keys(PAYMENTS) as Payment[]).find((k) => PAYMENTS[k] === label) ?? "unsure";
