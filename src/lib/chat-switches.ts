// Chat launch switches (FLAME PH Chat, Launch phase, migration 0073, settings row "chat_switches").
// One switch per chat phase, each "off", "pilot" (only the pilot members) or "everyone". The admin changes them in
// Admin > Chat launch; chat pages read them on every visit, so no redeploy is needed. The database checks the same
// switches (chat_switch_on), so a switched-off feature can't be used by calling the database directly.
// Before 0073 there is no row: every phase stays on for everyone (today's chat) and measuring is off.
// No server-only imports here (used by tests and by client components).

export const CHAT_MODES = ["off", "pilot", "everyone"] as const;
export type ChatMode = (typeof CHAT_MODES)[number];

/** The switches, in phase order. `off` says, in plain words, what members get while it is off. */
export const CHAT_SWITCHES = {
  live: { phase: "Phase 1", label: "Live chat: new messages appear at once, and \"is typing\"", off: "Chats still work. New messages show within 20 seconds instead of at once; no \"is typing\"." },
  hub: { phase: "Phase 2", label: "One inbox: chats from MarketplacePH, Manager's Pizza and NegosyoDepot listed in Messages", off: "Those chats are hidden from Messages and its count. Each site's own inbox keeps working as before." },
  comforts: { phase: "Phase 3", label: "Photos, PDFs, voice notes, replies, reactions, pin, mute and search", off: "Text chat only. Photos and files already sent still show; reactions are hidden (not deleted) until it is back on. New ones are refused." },
  groups: { phase: "Phase 4", label: "Group chats and announcement channels", off: "Groups show \"paused\". Old group messages stay; new ones are refused." },
  team: { phase: "Phase 5", label: "Shared Business inbox (staff, assign, notes, quick replies)", off: "The owner answers business chats from Messages, as before Phase 5. Staff notes are refused." },
  languages: { phase: "Phase 6", label: "Taglish and Bisaya chat words, and the Translate button", off: "Chat words show in English; no Translate button." },
  metrics: { phase: "Pilot", label: "Pilot measuring: send-to-arrival time, failed sends, unread checks, \"Something wrong?\" form", off: "Nothing is measured." },
} as const;
export type ChatSwitchName = keyof typeof CHAT_SWITCHES;
export const CHAT_SWITCH_NAMES = Object.keys(CHAT_SWITCHES) as ChatSwitchName[];

export type ChatModes = Record<ChatSwitchName, ChatMode>;
export type ChatSwitchesOn = Record<ChatSwitchName, boolean>;

/** Today's chat: every phase for everyone, measuring off. Also what an unknown or missing value means. */
export const DEFAULT_CHAT_MODES: ChatModes = {
  live: "everyone", hub: "everyone", comforts: "everyone", groups: "everyone", team: "everyone", languages: "everyone", metrics: "off",
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isMode = (v: unknown): v is ChatMode => typeof v === "string" && (CHAT_MODES as readonly string[]).includes(v);

/** Read the stored row safely, the same way the database does (chat_switch_mode). */
export function chatModes(v: unknown): ChatModes {
  const raw = isObj(v) ? v : {};
  const out = { ...DEFAULT_CHAT_MODES };
  for (const k of CHAT_SWITCH_NAMES) if (isMode(raw[k])) out[k] = raw[k];
  return out;
}

export const anyPilot = (m: ChatModes) => CHAT_SWITCH_NAMES.some((k) => m[k] === "pilot");

/** What this member gets: "everyone" = on, "pilot" = on only for a pilot member, "off" = off. */
export function switchesFor(m: ChatModes, isPilot: boolean): ChatSwitchesOn {
  return Object.fromEntries(CHAT_SWITCH_NAMES.map((k) => [k, m[k] === "everyone" || (m[k] === "pilot" && isPilot)])) as ChatSwitchesOn;
}

/** The value saved by the admin form: only known switches and modes; anything else keeps its current value. */
export function modesFromForm(get: (name: string) => unknown, current: ChatModes): ChatModes & { version: 1 } {
  const out = { ...current };
  for (const k of CHAT_SWITCH_NAMES) { const v = get(`sw_${k}`); if (isMode(v)) out[k] = v; }
  return { version: 1, ...out };
}

// ---------------------------------------------------------------------------------------------------------------
// The pilot.
// ---------------------------------------------------------------------------------------------------------------
export const PILOT_SITES = {
  flameph: "FLAME chapter",
  marketplaceph: "MarketplacePH store",
  managerspizza: "Manager's Pizza branch",
  negosyodepot: "NegosyoDepot supplier",
} as const;
export type PilotSite = keyof typeof PILOT_SITES;
export const isPilotSite = (v: unknown): v is PilotSite => typeof v === "string" && v in PILOT_SITES;

/** "Something wrong with chat?" reasons (fixed list; the database refuses others). */
export const COMPLAINT_REASONS = {
  slow: "Messages arrive late",
  missing: "A message went missing",
  unread_wrong: "The unread number is wrong",
  failed_send: "My message didn't send",
  confusing: "I couldn't find how to do something",
  other: "Something else",
} as const;
export type ComplaintReason = keyof typeof COMPLAINT_REASONS;
export const isComplaintReason = (v: unknown): v is ComplaintReason => typeof v === "string" && v in COMPLAINT_REASONS;

/** The owner's pilot targets (23 Dec 2026). */
export const PILOT_TARGETS = {
  under2s: 0.95, // 95% of messages delivered in under 2 seconds
  lostInDropTest: 0, // zero lost messages in the drop-signal test
  tasksWithoutHelp: 0.9, // at least 9 in 10 pilot members finish the tasks without help
} as const;

/** What chat_pilot_report() returns. */
export type PilotReport = {
  members: number; arrivals: number; under_2s: number; no_echo: number; p50: number | null; p95: number | null;
  failed: number; failed_codes: Record<string, number>; unread_checks: number; unread_mismatch: number;
  complaints: number; complaint_codes: Record<string, number>;
};

/** Too few timings to judge: fewer than this many sends show "not enough data yet" instead of pass or fail. */
export const MIN_SENDS_TO_JUDGE = 200;

export type Verdict = "pass" | "fail" | "wait";
export function judgeSpeed(r: Pick<PilotReport, "arrivals" | "under_2s">): { share: number | null; verdict: Verdict } {
  if (!r.arrivals) return { share: null, verdict: "wait" };
  const share = r.under_2s / r.arrivals;
  if (r.arrivals < MIN_SENDS_TO_JUDGE) return { share, verdict: "wait" };
  return { share, verdict: share >= PILOT_TARGETS.under2s ? "pass" : "fail" };
}

/** "1.2 s", "850 ms"; 600000 (never came back live) shows as "over 60 s". */
export function msText(ms: number | null | undefined): string {
  if (ms == null) return "–";
  if (ms >= 60000) return "over 60 s";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Share as a whole percent ("96%"), or "–". */
export const pct = (x: number | null) => (x == null ? "–" : `${Math.floor(x * 1000) / 10}%`);
