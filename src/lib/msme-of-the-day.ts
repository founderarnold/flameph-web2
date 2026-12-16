// "Featured FLAME PH MSME of the Day" on the signed-in Home (owner, 16 Dec 2026). The featured businesses change every
// 8 hours, at 12 AM, 8 AM and 4 PM Philippine time (Manila is UTC+8, so every 8 hours from midnight UTC lines up).
// Every member sees the same businesses in the same 8 hours. Pure functions, so the rotation can be tested.

export const SLOT_MS = 8 * 3600 * 1000;

/** Which 8-hour turn this is (counted from 1 Jan 1970). */
export const slotOf = (now = Date.now()) => Math.floor(now / SLOT_MS);

/** Milliseconds until the next change. */
export const msToNextSlot = (now = Date.now()) => SLOT_MS - (now % SLOT_MS);

/**
 * `count` items for this turn, in a fixed order, moving `count` places every turn, so every business gets its turn
 * before any repeats. `items` must come in a stable order (oldest listing first).
 */
export function pickForSlot<T>(items: T[], slot: number, count: number): T[] {
  if (!items.length) return [];
  const n = Math.min(count, items.length);
  const start = ((slot * n) % items.length + items.length) % items.length;
  return Array.from({ length: n }, (_, i) => items[(start + i) % items.length]);
}

/** "Changes in 3 hours" / "Changes in 45 minutes". */
export function nextChangeLabel(now = Date.now()) {
  const m = Math.ceil(msToNextSlot(now) / 60000);
  if (m >= 60) { const h = Math.round(m / 60); return `Changes in ${h} hour${h === 1 ? "" : "s"}`; }
  return `Changes in ${m} minute${m === 1 ? "" : "s"}`;
}
