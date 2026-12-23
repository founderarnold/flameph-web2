// Team inbox (FLAME PH Chat, Phase 5, 0071): a business's staff share one inbox for customer chats.
// The database enforces every rule (who can read, who may answer, roles); these are the plain words and small helpers
// shared by the pages, the actions and the tests.

export type TeamRole = "owner" | "manager" | "agent";
export type ChatLabel = "new" | "quoted" | "paid" | "done";
export type TeamInbox = {
  business_id: string; name: string; slug: string | null; my_role: TeamRole; my_status: "active" | "invited";
  open_chats: number; unassigned: number; mine: number; unread: number; follow_ups: number;
};
export type TeamMember = {
  business_id: string; user_id: string; role: "manager" | "agent"; status: "invited" | "active";
  branch_id: string | null; joined_at: string | null;
};
export type Branch = { id: string; business_id: string; name: string };
export type TeamNote = { id: string; author_id: string | null; kind: "note" | "event"; body: string; created_at: string };
export type SavedReply = { id: string; title: string; body: string; shortcut: string | null };
export type InboxSettings = {
  business_id: string; greeting_on: boolean; greeting: string | null; away_on: boolean; away_message: string | null;
  hours: Partial<Record<Day, [string, string] | null>>;
};
export type RecordCard = {
  id: string; conversation_id: string; source: string; kind: "quote" | "order" | "payment"; record_id: string;
  amount: number | string | null; currency: string; reference: string; status: string; title: string | null; url: string;
  updated_at: string;
};
export type InboxReport = { chats: number; answered: number; avg_reply_minutes: number | string | null; replies: number };
export type BusinessChat = {
  id: string; member_a: string; member_b: string; created_at: string;
  last_message_at: string | null; last_sender_id: string | null; last_preview: string | null;
  a_read_at: string | null; b_read_at: string | null; started_by?: string | null;
  business_id: string | null; customer_id: string | null; assigned_to: string | null; assigned_at: string | null;
  branch_id?: string | null; label: ChatLabel | null; follow_up_at?: string | null; follow_up_note?: string | null;
};

export const TEAM_MAX = 25;
export const NOTE_MAX = 1000;
export const REPLY_TITLE_MAX = 60;
export const REPLIES_MAX = 50;
export const BRANCHES_MAX = 30;
export const AUTO_MAX = 500;
export const FOLLOW_UP_NOTE_MAX = 140;
/** An agent may take over a chat after the person handling it has been quiet this long (0071). */
export const QUIET_MINUTES = 15;

export const ROLE_LABELS: Record<TeamRole, string> = { owner: "Owner", manager: "Manager", agent: "Agent" };
export const ROLE_HELP: Record<TeamRole, string> = {
  owner: "Owns the business. Sees every chat, adds and removes anyone, makes managers.",
  manager: "Sees every chat, adds agents, sends chats to branches, sets quick replies and opening hours, sees the report.",
  agent: "Sees only chats given to them or to their branch. Answers, writes staff notes, sets labels and follow-ups.",
};
/** Owner and managers run the inbox; agents answer. */
export const runsInbox = (role: TeamRole | null | undefined) => role === "owner" || role === "manager";

export const LABELS: { key: ChatLabel; label: string; tone: string }[] = [
  { key: "new", label: "New", tone: "bg-sky-100 text-sky-900" },
  { key: "quoted", label: "Quoted", tone: "bg-amber-100 text-amber-900" },
  { key: "paid", label: "Paid", tone: "bg-emerald-100 text-emerald-900" },
  { key: "done", label: "Done", tone: "bg-slate-200 text-slate-800" },
];
export const labelInfo = (l: string | null | undefined) => LABELS.find((x) => x.key === l) ?? LABELS[0];
export const cleanLabel = (l: unknown): ChatLabel | null => (LABELS.some((x) => x.key === l) ? (l as ChatLabel) : null);

export const TEAM_ERRORS: Record<string, string> = {
  assigned_to_other: "Someone else on the team is handling this chat. Ask them, or take it over first, so the customer doesn't get two answers.",
  own_business: "This is your business (or you answer for it). Open it from your Team inbox instead.",
  not_on_team: "That person isn't on this business's team.",
  not_allowed: "Only the owner or a manager can do that.",
  bad_shortcut: "A shortcut starts with / and uses small letters, numbers or dashes, like /price.",
  shortcut_taken: "Another quick reply already uses that shortcut.",
  branch_taken: "There is already a branch with that name.",
  too_many_branches: "A business can have up to 30 branches.",
  bad_date: "Please pick a follow-up time within the next year.",
  too_long: "That's too long. Please shorten it.",
  already_on_team: "That person is already on the team or has an invitation waiting.",
  team_full: "A team can have up to 25 people.",
  too_many_replies: "A business can keep up to 50 quick replies. Change or delete one first.",
  blocked: "You can't add or message this member. One of you has blocked the other.",
  empty: "Please write something first.",
  blocked_words: "That has words FLAME PH doesn't allow. Please change it and try again.",
  message_rate_limit: "That's a lot very fast. Please wait a few minutes.",
  not_found: "We couldn't find that chat, business or member.",
  unavailable: "The Team inbox opens after FLAME PH finishes a database update. Please try again later.",
  failed: "That didn't work. Please try again.",
};
export const teamErrorCode = (message?: string | null) => {
  const m = message ?? "";
  return Object.keys(TEAM_ERRORS).sort((a, b) => b.length - a.length).find((k) => m.includes(k))
    ?? (/schema cache|does not exist|function public\.|Could not find/.test(m) ? "unavailable" : "failed");
};

export const TEAM_NOTES: Record<string, string> = {
  invited: "Invitation sent. They see it in their Team inbox.",
  joined: "You joined the team. Customer chats for this business are below.",
  declined: "Invitation declined.",
  removed: "Removed from the team. Their chats are back to unassigned.",
  left: "You left the team.",
  role: "Role changed.",
  saved: "Quick reply saved.",
  deleted: "Quick reply deleted.",
  noted: "Note added. Only staff can see it, never the customer.",
  assigned: "Chat assigned.",
  routed: "Chat sent to the branch.",
  labelled: "Label changed.",
  done: "Labelled Done. A new message from the customer labels it New again.",
  follow_up: "Follow-up saved. It shows in Follow-ups.",
  follow_up_cleared: "Follow-up cleared.",
  branch: "Branch saved.",
  moved: "Branch changed.",
  settings: "Greeting, away message and hours saved.",
};

/** The customer of a business chat, and whether the signed-in member is on the business side. */
export const isBusinessChat = (c: Pick<BusinessChat, "business_id" | "customer_id"> | null | undefined) => Boolean(c?.customer_id);
export const onTeamSide = (c: Pick<BusinessChat, "customer_id">, me: string) => Boolean(c.customer_id) && c.customer_id !== me;

/** When the business last read the chat (anyone on the team reading counts), and when the customer did. */
export const businessReadAt = (c: BusinessChat) => (c.member_a === c.customer_id ? c.b_read_at : c.a_read_at);
export const customerReadAt = (c: BusinessChat) => (c.member_a === c.customer_id ? c.a_read_at : c.b_read_at);
/** The column the team watches for "Seen" (the customer's side). */
export const customerSide = (c: Pick<BusinessChat, "member_a" | "customer_id">): "a" | "b" => (c.member_a === c.customer_id ? "a" : "b");

/** New for the team: the customer wrote last and nobody on the team has opened it since. */
export function teamUnread(c: BusinessChat): boolean {
  if (!c.last_message_at || !c.customer_id || c.last_sender_id !== c.customer_id) return false;
  const read = businessReadAt(c);
  return !read || new Date(c.last_message_at) > new Date(read);
}

export type TeamView = "mine" | "waiting" | "open" | "follow" | "done";
export const TEAM_VIEWS: { key: TeamView; label: string }[] = [
  { key: "mine", label: "Mine" },
  { key: "waiting", label: "Unassigned" },
  { key: "open", label: "All open" },
  { key: "follow", label: "Follow-ups" },
  { key: "done", label: "Done" },
];
export const cleanView = (v?: string): TeamView => (TEAM_VIEWS.some((x) => x.key === v) ? (v as TeamView) : "mine");
/** A follow-up is "due" from a day before its time (the same rule as the Follow-ups count). */
export const followUpDue = (c: Pick<BusinessChat, "follow_up_at">, now = Date.now()) =>
  Boolean(c.follow_up_at) && Date.parse(c.follow_up_at as string) <= now + 24 * 60 * 60 * 1000;
export function inView(c: BusinessChat, view: TeamView, me: string): boolean {
  if (view === "follow") return Boolean(c.follow_up_at);
  const done = c.label === "done";
  if (view === "done") return done;
  if (done) return false;
  if (view === "mine") return c.assigned_to === me;
  if (view === "waiting") return !c.assigned_to;
  return true;
}

/** What the team panel shows, as one string: when another device changes any part, the page reloads. */
export const teamState = (c: Partial<Pick<BusinessChat, "assigned_to" | "branch_id" | "label" | "follow_up_at">>) =>
  [c.assigned_to ?? "", c.branch_id ?? "", c.label ?? "", c.follow_up_at ? Date.parse(c.follow_up_at) : ""].join("|");

/** "Ana is handling this", "You're handling this", "Unassigned". */
export function handlerText(c: Pick<BusinessChat, "assigned_to">, me: string, names: Map<string, string>): string {
  if (!c.assigned_to) return "Unassigned";
  if (c.assigned_to === me) return "You're handling this";
  return `${names.get(c.assigned_to) ?? "A teammate"} is handling this`;
}

/** May I take over now? Managers and the owner always; agents after QUIET_MINUTES without a word from the assignee. */
export function canTakeOver(role: TeamRole, c: Pick<BusinessChat, "assigned_to" | "assigned_at">, assigneeLastSent: string | null, me: string, now = Date.now()): boolean {
  if (!c.assigned_to || c.assigned_to === me) return false;
  if (runsInbox(role)) return true;
  const last = Math.max(c.assigned_at ? Date.parse(c.assigned_at) : 0, assigneeLastSent ? Date.parse(assigneeLastSent) : 0);
  return now - last >= QUIET_MINUTES * 60 * 1000;
}

/**
 * Handover events are saved as "took over this chat" or "handed this chat over:<member id>". This turns them into
 * "Ana took over this chat" / "Ana handed this chat over to Ben".
 */
export function eventText(n: Pick<TeamNote, "author_id" | "body">, me: string, names: Map<string, string>): string {
  const who = (id: string | null) => (!id ? "Someone" : id === me ? "You" : names.get(id) ?? "A teammate");
  // Only a member id after the last ":" is a person ("set a follow-up for Dec 23, 02:30 PM" keeps its colon).
  const m = /^(.*):([0-9a-f-]{36})$/i.exec(n.body);
  const what = m ? m[1] : n.body;
  const to = m ? who(m[2]) : null;
  if (what === "handed this chat over" && to) return `${who(n.author_id)} handed this chat over to ${to === "You" ? "you" : to}`;
  if (what.startsWith("unassigned this chat (left the team)") && to) return `${to} left the team, so this chat is unassigned`;
  return `${who(n.author_id)} ${what}`;
}

/** Ids worth looking up for names on the chat screen. */
export function peopleIn(c: Pick<BusinessChat, "assigned_to" | "customer_id">, notes: TeamNote[], team: { user_id: string }[], owner: string | null): string[] {
  const ids = new Set<string>();
  if (c.assigned_to) ids.add(c.assigned_to);
  if (c.customer_id) ids.add(c.customer_id);
  if (owner) ids.add(owner);
  for (const t of team) ids.add(t.user_id);
  for (const n of notes) {
    if (n.author_id) ids.add(n.author_id);
    const t = /:([0-9a-f-]{36})$/i.exec(n.body)?.[1];
    if (t) ids.add(t);
  }
  return [...ids];
}

export const firstName = (name: string | undefined | null) => (name ?? "").trim().split(/\s+/)[0] || "Teammate";

/** Quick replies: "/pr" in the write box suggests "/price". Exact shortcut first, then those that start with it. */
export function matchShortcut(text: string, replies: SavedReply[]): SavedReply[] {
  const m = /^\/([a-z0-9-]*)$/i.exec(text.trim());
  if (!m) return [];
  const q = "/" + m[1].toLowerCase();
  return replies.filter((r) => r.shortcut && r.shortcut.startsWith(q))
    .sort((a, b) => Number(b.shortcut === q) - Number(a.shortcut === q) || (a.shortcut as string).localeCompare(b.shortcut as string))
    .slice(0, 5);
}
/** "{name}" in a quick reply becomes the customer's first name. */
export const fillReply = (body: string, customerName: string | null | undefined) => body.replaceAll("{name}", firstName(customerName ?? "") === "Teammate" ? "" : firstName(customerName));

/** Opening hours: Monday first, as people read them. Saved in Manila time. */
export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export const DAYS: { key: Day; label: string }[] = [
  { key: "mon", label: "Monday" }, { key: "tue", label: "Tuesday" }, { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" }, { key: "fri", label: "Friday" }, { key: "sat", label: "Saturday" }, { key: "sun", label: "Sunday" },
];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const CLOSE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
/** The hours a form sends, kept only when both times are real and closing is after opening. */
export function cleanHours(input: Partial<Record<Day, [string, string] | null>>): Partial<Record<Day, [string, string]>> {
  const out: Partial<Record<Day, [string, string]>> = {};
  for (const { key } of DAYS) {
    const v = input[key];
    if (v && HHMM.test(v[0]) && CLOSE.test(v[1]) && v[0] < v[1]) out[key] = [v[0], v[1]];
  }
  return out;
}
/** Same rule as business_open_now in the database: open when Manila time is within today's hours. */
export function openNow(hours: Partial<Record<Day, [string, string] | null>> | null | undefined, at = new Date()): boolean {
  if (!hours || Object.keys(hours).length === 0) return true; // No hours saved: never "away".
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = get("weekday").toLowerCase().slice(0, 3) as Day;
  const now = `${get("hour")}:${get("minute")}`;
  const h = hours[day];
  return Boolean(h) && now >= (h as [string, string])[0] && ((h as [string, string])[1] === "24:00" || now < (h as [string, string])[1]);
}

/** "₱3,250.00" — the exact amount from the record, never rounded. */
export function money(amount: number | string | null | undefined, currency = "PHP"): string {
  if (amount === null || amount === undefined || amount === "") return "";
  const n = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(n)) return "";
  try { return new Intl.NumberFormat("en-PH", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n); }
  catch { return `${currency} ${n.toFixed(2)}`; }
}
export const CARD_KIND: Record<RecordCard["kind"], string> = { quote: "Quote", order: "Order", payment: "Payment" };
export const CARD_STATUS: Record<string, string> = {
  sent: "Waiting for answer", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn",
  in_progress: "In progress", pending: "Waiting to confirm", confirmed: "Confirmed", disputed: "Disputed",
  voided: "Voided", cancelled: "Cancelled", paid: "Paid", refunded: "Refunded",
};
/** A card's button only ever opens a page on this site. */
export const safeCardUrl = (url: string) => (/^\/[a-z0-9/_-]*$/i.test(url) && !url.startsWith("//") ? url : null);

/** "4.5 min", "1 h 20 min" for the report. Says "No replies yet" instead of a made-up number. */
export function minutesText(m: number | string | null | undefined): string {
  if (m === null || m === undefined || m === "") return "No replies yet";
  const n = Number(m);
  if (!Number.isFinite(n)) return "No replies yet";
  if (n < 60) return `${n.toFixed(1).replace(/\.0$/, "")} min`;
  const h = Math.floor(n / 60);
  return `${h} h ${Math.round(n - h * 60)} min`;
}
