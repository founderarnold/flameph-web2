// Chat launch switches (FLAME PH Chat, Launch phase, migration 0073, settings row "chat_switches").
// One switch per chat phase, each "off", "pilot" (only the pilot members) or "everyone". The admin changes them in
// Admin > Chat launch; chat pages read them on every visit, so no redeploy is needed. The database checks the same
// switches (chat_switch_on), so a switched-off feature can't be used by calling the database directly.
// Before 0073 there is no row: every phase stays on for everyone (today's chat) and measuring is off.
// No server-only imports here (used by tests and by client components).

export const CHAT_MODES = ["off", "pilot", "everyone"] as const;
/**
 * Video and group calls (0080, Step 15) have their own choices: Off, Pilot (pilot list AND paid) or "paid" (every paid
 * member, on by itself, no sign-up). "Everyone" is never possible for them; a stored "everyone" reads as "paid".
 */
export const PAID_MODES = ["off", "pilot", "paid"] as const;
export type ChatMode = (typeof CHAT_MODES)[number] | (typeof PAID_MODES)[number];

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

/**
 * Phase 7 call switches (migration 0074). All start OFF, and unknown or missing values count as OFF (the database does
 * the same). `locked` ones can't be turned on from the admin screen or by the database: video and group calls stay off
 * until the owner approves the higher-tier rules and the cost (plan Step 15); a later database update lifts the lock.
 */
export const CALL_SWITCHES = {
  voice_calls: { phase: "Phase 7 · Calls", label: "One-to-one voice calls (two people who already chat)", off: "No call button. Text chat works as usual.", note: "Built (Step 5). Use Pilot only to test with a few people first. Calls ring only while the other person has that chat open (ringing anywhere comes in Step 6).", locked: false },
  call_relay: { phase: "Phase 7 · Calls", label: "Call helper (rented relay) for phones that can't connect directly", off: "Calls only work when the two phones can reach each other directly. Nothing is spent.", note: "Built (Step 7). Uses the rented Cloudflare call helper only when two phones can't connect directly, and stops at your monthly cap (see Call helper below). Press \"Test the call helper\" before turning it on.", locked: false },
  call_browser_help: { phase: "Phase 7 · Calls", label: "Browser help card when a call can't start (Facebook/Messenger browser, microphone off, no internet)", off: "A one-line note instead: \"Calls don't work in this browser. Open FLAME PH in Chrome or Safari.\"", note: "Built (Step 9). Shows Open FLAME PH CHAT, Copy link, the app's \"Open in browser\" steps and Continue messaging, in English and Filipino. Never redirects by itself.", locked: false },
  quick_inbox: { phase: "Phase 7 · Calls", label: "Quick inbox: quick reply and Call from the Messages list, and \"Message\"/\"Call\" links from MarketplacePH, NegosyoDepot and Manager's Pizza", off: "Messages works as before. The partner sites show no FLAME PH Message or Call links.", note: "Built (Step 10). The links open the FLAME PH chat with the same person, using their FLAME PH sign-in. Calls never start by themselves.", locked: false },
  full_chat_app: { phase: "Phase 7 · Calls", label: "Full chat app at chat.flameph.org (same sign-in, same chats)", off: "chat.flameph.org shows a short \"coming soon\" page with a link back to Messages. flameph.org/messages works as before.", note: "Built (Step 11). Needs chat.flameph.org added in Vercel first (see docs/CHAT_LAUNCH.md section 11). It is the same site and the same chats, never a copy.", locked: false },
  video_calls: { phase: "Phase 7 · Paid members", label: "Video calls (camera always starts off)", off: "Voice only. The camera never turns on.", note: "Rules approved 28 Dec 2026: only for paid members (Starter to Champion), 30-minute calls (60 for Pro and Champion), monthly minutes per tier. \"Paid members\" turns it on by itself for every paid member. One-to-one video calls work from 0081 (camera starts off, time limit shown). Try it with Pilot first. Group calls come next.", locked: true, paid: true },
  group_calls: { phase: "Phase 7 · Paid members", label: "Group calls (2 to 5 people)", off: "One-to-one calls only.", note: "Same rules as video calls. Only the person who starts the call must be paid; people they invite may be on Free. The group call screen comes in a later step, so keep this Off until then.", locked: true, paid: true },
} as const;
export type CallSwitchName = keyof typeof CALL_SWITCHES;
export const CALL_SWITCH_NAMES = Object.keys(CALL_SWITCHES) as CallSwitchName[];
/** Video and group calls: paid members only (0080). */
export const isPaidSwitch = (k: SwitchName) => k in CALL_SWITCHES && "paid" in CALL_SWITCHES[k as CallSwitchName];
/**
 * Locked switches can't be turned on. Video and group calls are locked until database update 0080 is live (`paidReady`:
 * the public "paid_call_rules" settings row exists); after that they can be Off, Pilot or Paid members.
 */
export const isLockedSwitch = (k: SwitchName, paidReady = false) =>
  k in CALL_SWITCHES && CALL_SWITCHES[k as CallSwitchName].locked && !(paidReady && isPaidSwitch(k));
/** True once 0080 is live: the settings include the "paid_call_rules" row. */
export const paidRulesReady = (settings: Record<string, unknown> | null | undefined) => isObj(settings?.paid_call_rules);
/** The choices the admin screen shows for a switch. */
export const modesFor = (k: SwitchName): readonly ChatMode[] => (isPaidSwitch(k) ? PAID_MODES : CHAT_MODES);

/** Every switch on the admin screen: the chat phases, then the calls. */
export type SwitchName = ChatSwitchName | CallSwitchName;
export const SWITCH_NAMES: SwitchName[] = [...CHAT_SWITCH_NAMES, ...CALL_SWITCH_NAMES];

export type ChatModes = Record<SwitchName, ChatMode>;
export type ChatSwitchesOn = Record<SwitchName, boolean>;

/** Today's chat: every phase for everyone, measuring off, every call switch off. Also what an unknown or missing value means. */
export const DEFAULT_CHAT_MODES: ChatModes = {
  live: "everyone", hub: "everyone", comforts: "everyone", groups: "everyone", team: "everyone", languages: "everyone", metrics: "off",
  voice_calls: "off", call_relay: "off", call_browser_help: "off", quick_inbox: "off", full_chat_app: "off", video_calls: "off", group_calls: "off",
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** A stored value as this switch's mode, the same way the database reads it (chat_switch_mode); null = not a mode. */
function modeOf(k: SwitchName, v: unknown): ChatMode | null {
  if (typeof v !== "string") return null;
  if (isPaidSwitch(k)) return v === "everyone" ? "paid" : (PAID_MODES as readonly string[]).includes(v) ? (v as ChatMode) : null;
  return (CHAT_MODES as readonly string[]).includes(v) ? (v as ChatMode) : null;
}

/** Read the stored row safely, the same way the database does (chat_switch_mode). Locked switches always read "off".
 * Pass `paidReady` (see paidRulesReady) so video and group calls can be read once 0080 is live. */
export function chatModes(v: unknown, paidReady = false): ChatModes {
  const raw = isObj(v) ? v : {};
  const out = { ...DEFAULT_CHAT_MODES };
  for (const k of SWITCH_NAMES) { const m = modeOf(k, raw[k]); if (m && !isLockedSwitch(k, paidReady)) out[k] = m; }
  return out;
}

export const anyPilot = (m: ChatModes) => SWITCH_NAMES.some((k) => m[k] === "pilot");

/** True when a switch needs to know whether the member is paid (video or group calls set to Pilot or Paid members). */
export const anyPaid = (m: ChatModes) => SWITCH_NAMES.some((k) => isPaidSwitch(k) && m[k] !== "off");

/** What this member gets: "everyone" = on, "pilot" = on only for a pilot member, "off" = off. Video and group calls
 * also need a paid member ("paid" = every paid member; "pilot" = pilot AND paid), as the database checks. */
export function switchesFor(m: ChatModes, isPilot: boolean, isPaid = false): ChatSwitchesOn {
  return Object.fromEntries(SWITCH_NAMES.map((k) => {
    if (isPaidSwitch(k)) return [k, isPaid && (m[k] === "paid" || (m[k] === "pilot" && isPilot))];
    return [k, m[k] === "everyone" || (m[k] === "pilot" && isPilot)];
  })) as ChatSwitchesOn;
}

/** The value saved by the admin form: only known switches and modes; anything else keeps its current value. Locked
 * switches are always saved as "off", whatever the form sends. */
export function modesFromForm(get: (name: string) => unknown, current: ChatModes, paidReady = false): ChatModes & { version: 1 } {
  const out = { ...current };
  for (const k of SWITCH_NAMES) {
    const v = get(`sw_${k}`);
    const m = v === "everyone" && isPaidSwitch(k) ? null : modeOf(k, v); // never save "everyone" for a paid switch
    if (m) out[k] = m;
    if (isLockedSwitch(k, paidReady)) out[k] = "off";
  }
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
