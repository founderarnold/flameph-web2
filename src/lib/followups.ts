// The follow-up list of a real estate partner (0086): who to contact today, in plain rules shared by the page, the
// server and the tests. No imports, so tests can run it directly.

/** b: a buyer who sent the buyer form. r: someone who came through the partner's link, chat or form. o: written down by the partner. */
export type FollowKind = "b" | "r" | "o";
export type FollowItem = {
  key: string; kind: FollowKind; name: string;
  /** One line: what they need, or how they came. */
  what: string;
  at: string; next_on: string | null; done: boolean; note: string;
  mobile?: string; property?: string | null;
  /** A member the partner can answer in chat. */
  chat?: string | null;
  source?: "link" | "form" | "chat";
};

export const NOTE_MAX = 500, NEW_DAYS = 14, KEEP_DAYS = 180, PEOPLE_MAX = 200;
export const QUICK_DATES = [{ days: 1, label: "Tomorrow" }, { days: 3, label: "In 3 days" }, { days: 7, label: "In a week" }, { days: 30, label: "In a month" }];

export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
export const daysLate = (next: string, today: string) => Math.round((Date.parse(today) - Date.parse(next)) / 864e5);
export const readKey = (v: unknown): { kind: FollowKind; id: string } | null => {
  const m = typeof v === "string" ? v.match(/^([bro]):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i) : null;
  return m ? { kind: m[1] as FollowKind, id: m[2] } : null;
};

/** The day a button or the date box means, or null. Never before today, and never past the day the details are deleted. */
export function pickDate(when: unknown, typed: unknown, today: string): string | null {
  const quick = QUICK_DATES.find((q) => String(q.days) === when);
  const d = quick ? addDays(today, quick.days) : when === "date" && typeof typed === "string" && /^\d{4}-\d{2}-\d{2}$/.test(typed) && !Number.isNaN(Date.parse(typed)) && new Date(typed).toISOString().startsWith(typed) ? typed : null;
  return d && d >= today && d <= addDays(today, KEEP_DAYS) ? d : null;
}

export type Groups = { today: FollowItem[]; next: FollowItem[]; undated: FollowItem[]; done: FollowItem[] };
/** Late people first, then today's, then new people nobody has a date for. */
export function groupFollowups(items: FollowItem[], today: string): Groups {
  const g: Groups = { today: [], next: [], undated: [], done: [] };
  for (const i of items) {
    if (i.done) g.done.push(i);
    else if (i.next_on) (i.next_on <= today ? g.today : g.next).push(i);
    else (isNew(i, today) ? g.today : g.undated).push(i);
  }
  const by = (a: FollowItem, b: FollowItem) => (a.next_on ?? "9999").localeCompare(b.next_on ?? "9999") || b.at.localeCompare(a.at);
  g.today.sort(by); g.next.sort(by); g.undated.sort(by); g.done.sort((a, b) => b.at.localeCompare(a.at));
  return g;
}
export const isNew = (i: Pick<FollowItem, "next_on" | "at">, today: string) => !i.next_on && Date.parse(today) - Date.parse(i.at) < NEW_DAYS * 864e5;

/** "Late by 2 days", "Today", "New". */
export function dueText(i: FollowItem, today: string): string {
  if (!i.next_on) return isNew(i, today) ? "New" : "No date yet";
  const late = daysLate(i.next_on, today);
  return late > 1 ? `Late by ${late} days` : late === 1 ? "Late by 1 day" : late === 0 ? "Today" : late === -1 ? "Tomorrow" : `In ${-late} days`;
}

/** A Philippine mobile number for the Call and Text buttons, or null. */
export const phMobile = (v: unknown): string | null => {
  const d = typeof v === "string" ? v.replace(/[\s().-]/g, "") : "";
  const m = d.match(/^(?:\+?63|0)(9\d{9})$/);
  return m ? `0${m[1]}` : null;
};
/** Fills the partner's own text app. Nothing is sent until they press send there. */
export const textMessage = (name: string) => `Hi ${name}, kumusta po? Follow up ko lang po ang hinahanap ninyong property. May tanong po ba kayo, o may gusto kayong puntahan?`;

export const reminderText = (n: number) => ({ title: n === 1 ? "1 person to follow up today" : `${n} people to follow up today`, body: "Open your follow-up list to see who, and what you wrote last time." });
