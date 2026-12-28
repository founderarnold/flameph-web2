// What a member sees on "My property requests": plain words for the statuses the team sets in Admin > Real Estate.
// Pure (no imports), so tests run it directly and the admin action uses the same words in its notice.

export type RequestGroup = "find" | "sell" | "refer_seller" | "referrals" | "careers";
export type RequestStatus = {
  text: string;
  tone: "info" | "ok" | "warn" | "muted";
  /** 0-3 on the four-step line; null when there is no line to show. */
  step: number | null;
};

export const REQUEST_TITLE: Record<RequestGroup, string> = {
  find: "Looking for a property",
  sell: "Selling or leasing out a property",
  refer_seller: "Property owner you referred",
  referrals: "Referral partner application",
  careers: "Real estate career application",
};

/** The four steps on a property request. */
export const REQUEST_STEPS = ["Received", "With a specialist", "Options", "Viewing"];

const PROPERTY: Record<string, RequestStatus> = {
  new: { text: "Received", tone: "info", step: 0 },
  reviewing: { text: "With a specialist for review", tone: "info", step: 1 },
  contacted: { text: "A specialist has reached out", tone: "ok", step: 1 },
  matching: { text: "Looking for matching options", tone: "info", step: 2 },
  site_visit: { text: "Viewing being arranged", tone: "ok", step: 3 },
  closed: { text: "Closed", tone: "muted", step: null },
};
/** Same statuses, worded for an owner who is selling. */
const SELLER: Record<string, string> = { matching: "Looking for a buyer or tenant" };
/** Worded for the person who made the introduction: progress only, no private details of the owner's deal. */
const REFERRED: Record<string, string> = {
  contacted: "A specialist has reached out to the owner",
  matching: "In progress with the owner",
  site_visit: "In progress with the owner",
};

const app = (text: string, tone: RequestStatus["tone"] = "info"): RequestStatus => ({ text, tone, step: null });
const APPLICATION: Record<string, RequestStatus> = {
  interested: app("Received"), application_submitted: app("Received"), submitted: app("Received"),
  for_orientation: app("Next: orientation"), orientation: app("Next: orientation"),
  requirements_incomplete: app("Some requirements are still missing", "warn"),
  under_review: app("Under review"), initial_review: app("Under review"),
  interview: app("Next: interview"), training: app("In training"), document_verification: app("Documents being checked"),
  approved: app("Approved", "ok"), active: app("Active", "ok"), company_approved: app("Approved by the company", "ok"), onboarded: app("Onboarded", "ok"),
  suspended: app("On hold", "warn"), inactive: app("Inactive", "muted"), not_selected: app("Not selected this time", "muted"), withdrawn: app("Withdrawn", "muted"),
};

export function requestGroup(section: string, data: unknown): RequestGroup {
  if (section === "referrals" || section === "careers") return section;
  const kind = (data as { request_kind?: unknown } | null)?.request_kind;
  return kind === "sell" || kind === "refer_seller" ? kind : "find";
}

export function requestStatus(group: RequestGroup, status: string): RequestStatus {
  if (group === "referrals" || group === "careers") return APPLICATION[status] ?? app("In progress");
  const base = PROPERTY[status] ?? app("In progress");
  const own = group === "sell" ? SELLER[status] : group === "refer_seller" ? REFERRED[status] : undefined;
  return { ...base, text: own ?? base.text, step: group === "refer_seller" ? null : base.step };
}

/** One line about the request, from the sender's own answers. Never the referred owner's phone number. */
export function requestSummary(group: RequestGroup, data: Record<string, unknown> | null): string {
  const say = (k: string) => (typeof data?.[k] === "string" ? (data[k] as string) : "");
  const place = [say("city"), say("province")].filter(Boolean).join(", ");
  const parts: Record<RequestGroup, string[]> = {
    find: [say("property_type"), say("transaction_type"), place, say("budget")],
    sell: [say("property_type"), say("offer_type"), place, say("asking_price")],
    refer_seller: [say("owner_name"), say("property_type"), place],
    referrals: [say("participation"), place],
    careers: [say("position_applied"), place],
  };
  return parts[group].filter(Boolean).join(" · ");
}
