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

/** The four steps on a property request, and on an application. */
export const REQUEST_STEPS = ["Received", "With a specialist", "Options", "Viewing"];
export const APPLICATION_STEPS = ["Received", "Review", "Orientation", "Approved"];
export const isApplication = (group: RequestGroup) => group === "referrals" || group === "careers";
export const stepsOf = (group: RequestGroup) => (isApplication(group) ? APPLICATION_STEPS : REQUEST_STEPS);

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

const app = (text: string, step: number | null, tone: RequestStatus["tone"] = "info"): RequestStatus => ({ text, tone, step });
const APPLICATION: Record<string, RequestStatus> = {
  interested: app("Received", 0), application_submitted: app("Received", 0), submitted: app("Received", 0),
  under_review: app("Under review", 1), initial_review: app("Under review", 1), document_verification: app("Documents being checked", 1),
  requirements_incomplete: app("Some requirements are still missing", 1, "warn"),
  interview: app("Next: interview", 2), for_orientation: app("Next: orientation", 2), orientation: app("Next: orientation", 2), training: app("In training", 2),
  approved: app("Approved", 3, "ok"), active: app("Active", 3, "ok"), company_approved: app("Approved by the company", 3, "ok"), onboarded: app("Onboarded", 3, "ok"),
  suspended: app("On hold", null, "warn"), inactive: app("Inactive", null, "muted"), not_selected: app("Not selected this time", null, "muted"), withdrawn: app("Withdrawn", null, "muted"),
};
/** A referral partner sign-up has no "not approved" status in the database, so the decision is kept with the answers. */
export const DECLINED_KEY = "declined";

export function requestGroup(section: string, data: unknown): RequestGroup {
  if (section === "referrals" || section === "careers") return section;
  const kind = (data as { request_kind?: unknown } | null)?.request_kind;
  return kind === "sell" || kind === "refer_seller" ? kind : "find";
}

export function requestStatus(group: RequestGroup, status: string, data?: Record<string, unknown> | null): RequestStatus {
  if (group === "referrals" && status === "inactive" && data?.[DECLINED_KEY] === "yes") return app("Not approved this time", null, "muted");
  if (isApplication(group)) return APPLICATION[status] ?? app("In progress", null);
  const base = PROPERTY[status] ?? app("In progress", null);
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

// ---- What happens next (owner, 29 Dec 2026: tell each applicant what to expect and what to do) ------------------------

export type NextStep = { expect: string; todo: string; link?: { href: string; label: string } };
const PARTNER_LINKS = { href: "/account/referrals", label: "Open my partner links" };
const REVIEWING: NextStep = { expect: "The team is reading your answers. You get a notice here when it moves.", todo: "Nothing for now. Keep your phone and email open in case they have a question." };
const ORIENTATION: NextStep = { expect: "The team sends you the orientation schedule. It covers your role, the rules for posting and the agreement.", todo: "Attend the orientation and write down your questions." };
const MISSING: NextStep = { expect: "Your application continues as soon as the missing part is complete.", todo: "Read the message from the team below. If it is not clear what is missing, ask them in chat." };
const APPROVED: NextStep = { expect: "Your partner links are open. Whoever uses them is recorded to you.", todo: "Open your links, then share one property with someone who needs a place.", link: PARTNER_LINKS };
const ENDED: NextStep = { expect: "Nothing more will happen on this one.", todo: "You can still refer people and use every member feature. You may apply again later." };
const NEXT_APPLICATION: Record<string, NextStep> = {
  interested: REVIEWING, application_submitted: REVIEWING, submitted: REVIEWING, under_review: REVIEWING, initial_review: REVIEWING,
  document_verification: { expect: "The team is checking the papers you gave them.", todo: "Nothing for now. Keep the originals ready." },
  requirements_incomplete: MISSING, for_orientation: ORIENTATION, orientation: ORIENTATION,
  interview: { expect: "The team contacts you to agree on a time for the interview.", todo: "Prepare a few words about your experience, your free hours and your goals." },
  training: { expect: "You learn the projects, the rules and how to help a client.", todo: "Finish the training, then ask the team what is left before approval." },
  approved: APPROVED, active: APPROVED, company_approved: APPROVED, onboarded: APPROVED,
  suspended: { expect: "Your partner links are paused for now.", todo: "Ask the team in chat what is needed to continue." },
  inactive: ENDED, not_selected: ENDED, withdrawn: ENDED,
};
const BROWSE = { href: "/real-estate-for-msmes/properties", label: "See the properties" };
const NEXT_PROPERTY: Record<string, NextStep> = {
  new: { expect: "A property specialist reads your request and contacts you.", todo: "Keep your phone open. You can look at the posted properties while you wait.", link: BROWSE },
  reviewing: { expect: "A specialist is studying what you need and will contact you.", todo: "Add anything you forgot, like your budget or best time to call, in chat." },
  contacted: { expect: "The specialist prepares options from what you talked about.", todo: "Answer their call or message, and confirm your budget and location." },
  matching: { expect: "The specialist sends you options that may fit.", todo: "Tell them what you like and do not like, so the next options are closer." },
  site_visit: { expect: "The specialist agrees on a day and time with you.", todo: "Bring your questions. Check the papers with the licensed broker before you pay anything." },
  closed: { expect: "This request is finished.", todo: "Still looking? Send a new request any time.", link: { href: "/real-estate-for-msmes", label: "Send another request" } },
};
/** For an owner who is selling, and for the person who introduced one. */
const NEXT_SELLER: Record<string, Partial<NextStep>> = {
  new: { expect: "A property specialist reads the details and contacts you.", todo: "Prepare clear photos and a copy of the title or tax declaration.", link: undefined },
  contacted: { expect: "The specialist checks the details and papers with you before anything is posted.", todo: "Answer their call or message, and have the property papers ready." },
  matching: { expect: "The specialist looks for a buyer or tenant and tells you when someone asks.", todo: "Keep the price and papers up to date with the specialist." },
  site_visit: { expect: "The specialist agrees with you on a day and time for the viewing.", todo: "Make sure the property is open and clean on that day." },
  closed: { todo: "Another property? Send its details any time." },
};
const NEXT_REFERRED: NextStep = { expect: "The specialist talks with the owner directly. You see the progress here.", todo: "Let the owner know that a specialist will call.", link: { href: "/account/referrals", label: "See everyone I referred" } };

export function nextStep(group: RequestGroup, status: string): NextStep {
  if (isApplication(group)) return NEXT_APPLICATION[status] ?? REVIEWING;
  if (group === "refer_seller" && status !== "closed") return NEXT_REFERRED;
  const base = NEXT_PROPERTY[status] ?? NEXT_PROPERTY.new;
  return group === "sell" ? { ...base, ...NEXT_SELLER[status] } : base;
}

// ---- Messages from the team, kept with the answers so the member's own login can read them ----------------------------

export const UPDATES_KEY = "team_updates";
export const UPDATE_MAX = 600;
export type TeamUpdate = { at: string; status: string; text: string };
/** Newest first. Anything that is not an update is left out. */
export function teamUpdates(data: Record<string, unknown> | null | undefined): TeamUpdate[] {
  const list = data?.[UPDATES_KEY];
  return (Array.isArray(list) ? list : []).filter((u): u is TeamUpdate => Boolean(u) && typeof u.at === "string" && typeof u.status === "string" && typeof u.text === "string").slice(-20).reverse();
}
export const addUpdate = (data: Record<string, unknown> | null | undefined, u: TeamUpdate): Record<string, unknown> => ({ ...data, [UPDATES_KEY]: [...teamUpdates(data).reverse(), { ...u, text: u.text.slice(0, UPDATE_MAX) }].slice(-20) });
/** Kept with the answers, but not an answer: the admin screens show these in their own place. */
export const NOT_ANSWERS = [UPDATES_KEY, DECLINED_KEY];
