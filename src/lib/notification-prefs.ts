// Notification choices, per type and per channel. Shared by Settings, the server notifier, the unsubscribe page and tests.
// The database table is notification_prefs (0021; records_* added in 0022; workshops_* in 0045; applications_* and
// staff_* in 0053; sites_* in 0058; rewards_* in 0063). No row means the defaults below.
// The weekly email ("digest") keeps using the existing "News and offers" consent (switch 5), as before.

export const NOTIFY_TYPES = {
  messages: { label: "Messages from members", help: "When a member sends you a message." },
  leads: { label: "Leads and inquiries", help: "When a buyer sends an inquiry from your listing or mini-website, or asks to view a property you show." },
  quotes: { label: "Quote requests", help: "When a buyer asks your business for a quote." },
  requests: { label: "Friend requests", help: "When a member asks to be your Friend." },
  records: { label: "Requests, quotes and records", help: "When a member sends you a request or a quote, accepts your quote, confirms or disputes a record." },
  workshops: { label: "Workshops and events", help: "When a workshop you signed up for opens in your area, or a seat frees up for you." },
  applications: { label: "My applications", help: "When the FLAME PH team approves, declines or asks for changes on something you applied for or sent for review, and news about a property viewing you asked for." },
  sites: { label: "Alerts from NegosyoDepot and FLAME POS", help: "When someone sends you an inquiry, RFQ, quote, offer or deal-room message on NegosyoDepot (only a short alert and a link come here; you read the message on NegosyoDepot), and the FLAME POS daily sales summary if you turned it on." },
  rewards: { label: "Rewards points", help: "When points you earned from Share and earn are approved, and when your Share and earn campaign is approved or declined." },
  staff: { label: "Admin alerts (team only)", help: "When someone sends a new application, form, offer, complaint or campaign that the team must review." },
} as const;
export type NotifyType = keyof typeof NOTIFY_TYPES;
export const NOTIFY_KEYS = Object.keys(NOTIFY_TYPES) as NotifyType[];
/** Types only the FLAME PH team sees in Settings. */
export const STAFF_ONLY_TYPES: NotifyType[] = ["staff"];
/** The types one person can choose in Settings. */
export const visibleNotifyKeys = (staff: boolean) => NOTIFY_KEYS.filter((k) => staff || !STAFF_ONLY_TYPES.includes(k));
export const isNotifyType = (v: unknown): v is NotifyType => typeof v === "string" && v in NOTIFY_TYPES;

export type Channel = "push" | "email";
export type Prefs = Record<`${NotifyType}_${Channel}`, boolean>;

/** Same defaults as the database. Email for Friend requests is off unless the member turns it on. */
export const DEFAULT_PREFS: Prefs = {
  messages_push: true, messages_email: true,
  leads_push: true, leads_email: true,
  quotes_push: true, quotes_email: true,
  requests_push: true, requests_email: false,
  records_push: true, records_email: true,
  workshops_push: true, workshops_email: true,
  applications_push: true, applications_email: true,
  // NegosyoDepot alerts (0058): a phone alert by default; email only if the member turns it on.
  sites_push: true, sites_email: false,
  // Share and earn (0063): a phone alert when points are approved; email only if the member turns it on.
  rewards_push: true, rewards_email: false,
  // Team alerts: a phone alert by default; the email already goes to the shared FLAME PH inbox, so no second copy.
  staff_push: true, staff_email: false,
};
export const PREF_COLUMNS = Object.keys(DEFAULT_PREFS) as (keyof Prefs)[];

/** The member's saved row merged over the defaults. */
export function mergePrefs(row: Partial<Record<string, unknown>> | null | undefined): Prefs {
  const out = { ...DEFAULT_PREFS };
  for (const k of PREF_COLUMNS) if (typeof row?.[k] === "boolean") out[k] = row[k] as boolean;
  return out;
}

/** What one email can be unsubscribed from: a type, the weekly email, or every FLAME PH email. */
export const UNSUB_TOPICS = { ...Object.fromEntries(NOTIFY_KEYS.map((k) => [k, NOTIFY_TYPES[k].label])), digest: "The weekly FLAME PH email", all: "All FLAME PH emails" } as Record<NotifyType | "digest" | "all", string>;
export type UnsubTopic = keyof typeof UNSUB_TOPICS;
export const isUnsubTopic = (v: unknown): v is UnsubTopic => typeof v === "string" && v in UNSUB_TOPICS;

/** The columns an unsubscribe turns off (the weekly email is handled through the consent log instead). */
export function columnsOff(topic: UnsubTopic): (keyof Prefs)[] {
  if (topic === "all") return NOTIFY_KEYS.map((k) => `${k}_email` as keyof Prefs);
  if (topic === "digest") return [];
  return [`${topic}_email` as keyof Prefs];
}
