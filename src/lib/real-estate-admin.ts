export const REAL_ESTATE_ADMIN_SECTIONS = {
  properties: {
    table: "property_inquiries",
    label: "Property inquiries",
    singular: "property inquiry",
    dataColumn: "requirement",
    exportKind: "real-estate-properties",
    statuses: ["new", "reviewing", "contacted", "matching", "site_visit", "closed"],
  },
  referrals: {
    table: "corporate_h_referral_partners",
    label: "Referral partners",
    singular: "referral partner",
    dataColumn: "application",
    exportKind: "real-estate-referrals",
    statuses: ["interested", "application_submitted", "for_orientation", "requirements_incomplete", "under_review", "approved", "active", "suspended", "inactive"],
  },
  careers: {
    table: "corporate_h_applications",
    label: "Career applications",
    singular: "career application",
    dataColumn: "application",
    exportKind: "real-estate-careers",
    statuses: ["submitted", "initial_review", "interview", "orientation", "training", "document_verification", "company_approved", "requirements_incomplete", "onboarded", "not_selected", "withdrawn"],
  },
} as const;

/** Real estate form type -> the table where its reference number is made (trigger in 0013). */
export const REAL_ESTATE_REFERENCE_TABLES: Record<string, string> = {
  "real-estate-property": REAL_ESTATE_ADMIN_SECTIONS.properties.table,
  "real-estate-referral-partner": REAL_ESTATE_ADMIN_SECTIONS.referrals.table,
  "real-estate-career": REAL_ESTATE_ADMIN_SECTIONS.careers.table,
};

/** What a property request is about. Requests without a kind are from people looking for a property. */
export const PROPERTY_REQUEST_KINDS: Record<string, string> = { find: "Needs a property", sell: "Selling or leasing out", refer_seller: "Refers a property owner" };
export const propertyRequestKind = (data: unknown): string => {
  const kind = (data as { request_kind?: unknown } | null)?.request_kind;
  return PROPERTY_REQUEST_KINDS[typeof kind === "string" ? kind : "find"] ?? PROPERTY_REQUEST_KINDS.find;
};

export type RealEstateAdminSection = keyof typeof REAL_ESTATE_ADMIN_SECTIONS;

export function getRealEstateAdminSection(section: string) {
  return REAL_ESTATE_ADMIN_SECTIONS[section as RealEstateAdminSection];
}

export function humanizeRealEstateField(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
