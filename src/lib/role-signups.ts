/**
 * Role dashboards for people who signed up through an existing Get Involved form (1 Dec 2026):
 * fulfillment hub operators, volunteer professionals, resource speakers and affiliates.
 *
 * There is NO role for these groups in the roles table, and this file creates none. What the database already records
 * is the sign-up itself: a row in `submissions` (the existing form inbox) with the form type and, for forms sent while
 * signed in, the member's user_id. A member's own sign-ups decide which of these dashboards appear in My Workspaces.
 * The dashboards only show the member their OWN sign-ups and features every member can already use; they give no
 * permission. Admins keep handling sign-ups in Admin > Form inbox, as before.
 */

export type SignupKey = "fulfillment_hub" | "volunteer_pro" | "resource_speaker" | "affiliate";

/** A form type, and (for forms that ask "I am joining as…") the answers that mean this role. */
type Rule = { type: string; role?: RegExp };

export const SIGNUP_RULES: Record<SignupKey, Rule[]> = {
  fulfillment_hub: [
    { type: "fulfillment" }, // Apply as a fulfillment partner (produce, pack or deliver)
    { type: "fulfillment-waitlist", role: /^(Fulfillment hub operator|Both)/ },
  ],
  volunteer_pro: [
    { type: "professional-services" },
    { type: "mentor" },
    { type: "volunteer" },
    { type: "speaker-mentor-waitlist", role: /^(Mentor|Both)$/ },
    { type: "workshop-join", role: /^Mentor$/ },
  ],
  resource_speaker: [
    { type: "resource-speaker" },
    { type: "speaker-mentor-waitlist", role: /^(Resource speaker|Both)$/ },
    { type: "workshop-join", role: /^Speaker/ },
  ],
  affiliate: [{ type: "affiliate" }],
};

/** Every form type that can open one of these dashboards (the only types the server reads). */
export const SIGNUP_TYPES = [...new Set(Object.values(SIGNUP_RULES).flatMap((rules) => rules.map((r) => r.type)))];

/** Which dashboards one sign-up opens (none for, say, a workshop participant). */
export function signupKeysOf(type: string, data?: Record<string, unknown> | null): SignupKey[] {
  const role = typeof data?.role === "string" ? data.role : "";
  return (Object.keys(SIGNUP_RULES) as SignupKey[]).filter((k) => SIGNUP_RULES[k].some((r) => r.type === type && (!r.role || r.role.test(role))));
}

/** One of the member's own sign-ups, as the dashboards show it. Internal notes and the IP fingerprint are never read. */
export type MySignup = { id: string; type: string; status: string; approval: Approval; created_at: string; details: [string, string][]; keys: SignupKey[] };

/** The team's decision on a sign-up (submissions.approval, migration 0044). "pending" until an admin decides in Admin > Form inbox. */
export type Approval = "pending" | "approved" | "not_approved";
export const APPROVALS: Approval[] = ["pending", "approved", "not_approved"];
export const APPROVAL_LABEL: Record<Approval, string> = { pending: "Not decided yet", approved: "Approved", not_approved: "Not approved" };
export const asApproval = (v: unknown): Approval => (APPROVALS.includes(v as Approval) ? (v as Approval) : "pending");

/** True for the form inbox rows that belong to one of the four role dashboards (the only rows that get Approved / Not approved). */
export const isRoleSignup = (type: string, data?: Record<string, unknown> | null) => signupKeysOf(type, data).length > 0;

/** The answers worth showing back to the member (what they told us), in this order. */
export const DETAIL_FIELDS: [string, string][] = [
  ["role", "Joining as"], ["business", "Business"], ["service", "Main skill"], ["expertise", "Areas"], ["topics", "Topics"], ["skills", "Skills"],
  ["capability", "What you can do"], ["space_type", "Space"], ["space_size", "Size"], ["delivery", "Delivery"], ["channels", "Where you promote"],
  ["format", "Format"], ["work_setup", "Work set-up"], ["hours", "Hours"], ["city", "City"], ["province", "Province"],
];

export function signupDetails(data?: Record<string, unknown> | null): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, label] of DETAIL_FIELDS) {
    const v = data?.[k];
    if (typeof v === "string" && v.trim()) out.push([label, v.length > 160 ? `${v.slice(0, 157)}…` : v]);
  }
  return out;
}

export type Tone = "warn" | "info" | "ok" | "bad";

/** The form inbox work statuses (submissions.status), in plain words for the member, used while nothing is decided yet. */
export const SIGNUP_STATUS: Record<string, { text: string; tone: Tone }> = {
  new: { text: "Received. Waiting for our team to review it.", tone: "warn" },
  contacted: { text: "Our team has contacted you.", tone: "info" },
  done: { text: "Reviewed. Waiting for the final decision.", tone: "info" },
};

/** The team's decision, in plain words for the member. */
export const APPROVAL_STATUS: Record<Exclude<Approval, "pending">, { text: string; tone: Tone }> = {
  approved: { text: "Approved", tone: "ok" },
  not_approved: { text: "Not approved", tone: "bad" },
};

/** What the member's dashboard says about one sign-up: the decision once there is one, else the work status. */
export function signupStatusOf(s: { status: string; approval?: Approval | null }): { text: string; tone: Tone; key: string } {
  if (s.approval === "approved" || s.approval === "not_approved") return { ...APPROVAL_STATUS[s.approval], key: s.approval };
  const st = SIGNUP_STATUS[s.status] ? s.status : "new";
  return { ...SIGNUP_STATUS[st], key: st };
}

/** Where each group signs up (shown on its dashboard when the member has not signed up yet). */
export const SIGNUP_FORMS: Record<SignupKey, { href: string; label: string }[]> = {
  fulfillment_hub: [{ href: "/fulfillment/waitlist", label: "Join the Micro Fulfillment waitlist as a hub operator" }, { href: "/fulfillment", label: "Apply as a fulfillment partner (on the Fulfillment page)" }],
  volunteer_pro: [{ href: "/get-involved/professional-services", label: "Volunteer your professional services" }, { href: "/get-involved/mentor", label: "Apply as a volunteer mentor" }],
  resource_speaker: [{ href: "/get-involved/resource-speaker", label: "Volunteer as a resource speaker" }, { href: "/workshops/join", label: "Join FLAME PH workshops as a speaker" }],
  affiliate: [{ href: "/get-involved/affiliate", label: "Tell us you want to be an affiliate" }],
};

/** The dashboards' addresses. */
export const SIGNUP_DASHBOARDS: Record<SignupKey, string> = {
  fulfillment_hub: "/workspace/fulfillment-hub",
  volunteer_pro: "/workspace/volunteer",
  resource_speaker: "/workspace/speaker",
  affiliate: "/workspace/affiliate",
};

/** The dashboards this member's sign-ups open, once each. */
export const signupKeys = (list: { keys: SignupKey[] }[]): SignupKey[] => [...new Set(list.flatMap((s) => s.keys))];

/** Escapes % and _ so an email address can be matched exactly (case-insensitive) with ilike. */
export const exactLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
