// Book a viewing (0087): plain rules shared by the page, the server and the tests. No imports, so tests can run it.

export type ViewingStatus = "asked" | "offered" | "confirmed" | "declined" | "cancelled" | "done" | "lapsed";
export type Part = "morning" | "afternoon";
export const PARTS: Record<Part, string> = { morning: "Morning (8 AM to 12 noon)", afternoon: "Afternoon (1 PM to 5 PM)" };
export const isPart = (v: unknown): v is Part => v === "morning" || v === "afternoon";
export const OPEN: ViewingStatus[] = ["asked", "offered", "confirmed"];
export const isOpen = (s: ViewingStatus) => OPEN.includes(s);

/** A buyer may ask from tomorrow up to 60 days ahead, for 5 properties at a time. Rows are deleted 90 days after the day. */
export const AHEAD_DAYS = 60, OPEN_MAX = 5, KEEP_DAYS = 90, TEXT_MAX = 300, FIRST_TIME = "06:00", LAST_TIME = "19:00";

export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
const realDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
/** The day a buyer (from tomorrow) or a host (from today) picked, or null. */
export const pickDay = (v: unknown, today: string, from = 1): string | null => (realDay(v) && v >= addDays(today, from) && v <= addDays(today, AHEAD_DAYS) ? v : null);
export const pickTime = (v: unknown): string | null => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) && v >= FIRST_TIME && v <= LAST_TIME ? v : null);

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Saturday, 3 Jan 2027" */
export const dayName = (d: string) => `${DAYS[new Date(d).getUTCDay()]}, ${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
/** "14:30" or "14:30:00" to "2:30 PM" */
export const timeText = (t: string) => { const h = Number(t.slice(0, 2)); return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`; };
export const whenText = (v: { day: string; part: Part; at: string | null }) => `${dayName(v.day)}, ${v.at ? timeText(v.at) : v.part}`;

/** Which button does what, for whom, and from which status. The server refuses anything else. */
export type Move = "confirm" | "offer" | "decline" | "accept" | "cancel";
export const MOVES: Record<Move, { by: ("host" | "buyer")[]; from: ViewingStatus[]; to: ViewingStatus }> = {
  confirm: { by: ["host"], from: ["asked"], to: "confirmed" },
  offer: { by: ["host"], from: ["asked", "offered", "confirmed"], to: "offered" },
  decline: { by: ["host"], from: ["asked"], to: "declined" },
  accept: { by: ["buyer"], from: ["offered"], to: "confirmed" },
  cancel: { by: ["host", "buyer"], from: ["asked", "offered", "confirmed"], to: "cancelled" },
};
export const isMove = (v: unknown): v is Move => typeof v === "string" && Object.hasOwn(MOVES, v);

/** The status in plain words, for the person who reads it. */
export function statusText(s: ViewingStatus, me: "host" | "buyer", endedBy: "host" | "buyer" | null, day: string, today: string): { text: string; tone: "info" | "ok" | "warn" | "muted" } {
  if (s === "done" || (day < today && s === "confirmed")) return { text: "Viewing day passed", tone: "muted" };
  if (s === "lapsed" || (day < today && isOpen(s))) return { text: "Not confirmed in time", tone: "muted" };
  switch (s) {
    case "asked": return me === "host" ? { text: "Needs your answer", tone: "warn" } : { text: "Waiting for an answer", tone: "info" };
    case "offered": return me === "host" ? { text: "Waiting for the buyer", tone: "info" } : { text: "New day offered", tone: "warn" };
    case "confirmed": return { text: day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : "Confirmed", tone: "ok" };
    case "declined": return { text: me === "host" ? "You said no" : "Not possible", tone: "muted" };
    default: return { text: endedBy === me ? "Cancelled by you" : me === "host" ? "Cancelled by the buyer" : "Cancelled by the host", tone: "muted" };
  }
}

/** The notice the other person gets. No phone number, name or note in it. */
export function noticeText(move: Move | "ask", by: "host" | "buyer", code: string, when: string): { title: string; body: string } {
  switch (move) {
    case "ask": return { title: `Someone wants to view ${code}`, body: `${when}. Confirm it, or offer another day.` };
    case "confirm": return { title: `Your viewing of ${code} is confirmed`, body: `${when}. Open it to see where to meet.` };
    case "offer": return { title: `Another day for your viewing of ${code}`, body: `${when}. Accept it, or cancel.` };
    case "accept": return { title: `The buyer accepted: ${code}`, body: `${when}.` };
    case "decline": return { title: `Your viewing of ${code} is not possible`, body: "Open it to see why, and what you can do next." };
    case "cancel": return { title: `Viewing cancelled: ${code}`, body: `${when}. Cancelled by the ${by}.` };
  }
}

export type ReminderKind = "before" | "today" | "waiting";
/** At 5 PM: tomorrow's viewings. At 7 AM: today's viewings, and requests still waiting for an answer. */
export const reminderRun = (now: Date): "evening" | "morning" => (new Date(now.getTime() + 8 * 3600e3).getUTCHours() >= 12 ? "evening" : "morning");
export function reminderText(kind: ReminderKind, code: string, v: { day: string; part: Part; at: string | null }): { title: string; body: string } {
  if (kind === "waiting") return { title: `A buyer is waiting: ${code}`, body: `They want to view it on ${whenText(v)}. Please answer.` };
  return { title: `Viewing ${kind === "today" ? "today" : "tomorrow"}, ${timeText(v.at ?? "00:00")}: ${code}`, body: "Open it to see where to meet. If you can't go, please cancel so nobody waits." };
}

/** Who confirms when no partner does. */
export const HOST_TEAM = "The FLAME PH real estate team";

/** What a buyer should know before going. */
export const BUYER_TIPS = ["A viewing is free, and it is not a reservation.", "Do not pay or sign anything at the viewing. Ask for the papers first.", "Bring a valid ID, and someone you trust if you can."];
