// The property tiles and career cards on /real-estate-for-msmes open a form with that choice already picked.
// No imports, so tests can run it directly. Every value on the right must be an option in src/lib/forms.ts.

export const PROPERTY_FORM_PATH = "/real-estate-for-msmes/find-property";
/** Mapiles Realty's own recruitment form, with the code the owner gave (29 Dec 2026). */
export const MAPILES_SIGN_UP = "https://mapiles.ai/recruitment/recruitment-form/?ref=10000395";
/** The same code, offered for the properties that follow mapiles.ai. */
export const MAPILES_CODE = "10000395";
/** The bootcamp videos in FLAME PH Academy. Links to it show only once that page is on the website. */
export const BOOTCAMP = { path: "/academy/real-estate-bootcamp", open: true };
export const CAREER_FORM_PATH = "/real-estate-for-msmes/careers";

/** Tile title -> the answers it fills in. The titles are also the ?property= values in links shared before 28 Dec 2026. */
const PROPERTY_CHOICES: Record<string, Record<string, string>> = {
  "Commercial Properties": { property_type: "Commercial space" },
  "Commercial Lots": { property_type: "Commercial lot" },
  "Office Spaces": { property_type: "Office" },
  Warehouses: { property_type: "Warehouse" },
  "Commissary / Production": { property_type: "Commissary" },
  Leasing: { transaction_type: "Lease" },
  "Residential Properties": { property_type: "Residential property" },
  "Raw Land": { property_type: "Raw land" },
  "Investment Properties": { property_type: "Investment property" },
  "Micro-Fulfillment": { property_type: "Micro-fulfillment location" },
};

const CAREER_CHOICES: Record<string, Record<string, string>> = {
  "marketing-associate": { position_applied: "Marketing Associate" },
  "sales-manager": { position_applied: "Sales Manager" },
};

const PARTNER_CHOICES: Record<string, Record<string, string>> = {
  "part-time": { participation: "Part-time or freelance referral partner only" },
  accredited: { participation: "I already signed an accreditation agreement with Mapiles Realty" },
};

const pick = (from: Record<string, Record<string, string>>, key: unknown) =>
  typeof key === "string" && Object.hasOwn(from, key) ? from[key] : undefined;

/** Answers for the property form from ?property=, or undefined when the value is missing or unknown. */
export const propertyDefaults = (property: unknown) => pick(PROPERTY_CHOICES, property);
/** Answers for the careers form from ?role=. */
export const careerDefaults = (role: unknown) => pick(CAREER_CHOICES, role);

/** Answers for the referral partner form from ?as=. */
export const partnerDefaults = (as: unknown) => pick(PARTNER_CHOICES, as);

export const partnerHref = (as: string) => `/real-estate-for-msmes/referral-partner?as=${as}#apply`;
export const propertyHref = (title: string) => `${PROPERTY_FORM_PATH}?property=${encodeURIComponent(title)}#property-form`;
export const careerHref = (role: string) => `${CAREER_FORM_PATH}?role=${role}#apply`;
