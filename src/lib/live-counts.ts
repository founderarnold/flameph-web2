// Live message and inbox counts (owner, 23 Dec 2026: "users have replied already but the unread messages are still up").
// The header, phone menu and bottom bar are drawn once by the site's layout, and a layout is not drawn again when a
// member moves between pages, so their numbers stayed as they were when the site was first opened. Now the alert strip
// (src/components/shell/AlertStrip.tsx) reads the counts again whenever something changes, and shares them here;
// every badge listens (useLiveCount in src/components/shell/LiveCount.tsx).

export type ShellCounts = { unread: number; inbox: number };
export const COUNTS_EVENT = "flame:counts";
export const RECOUNT_EVENT = "flame:recount";

type Win = Window & { __flameCounts?: ShellCounts & { at: number } };

/** Ask for fresh counts now (after reading a chat, sending, accepting a request…). Safe on the server: does nothing. */
export function askRecount() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(RECOUNT_EVENT));
}

/** Newest counts read in this tab, if any. */
export function lastCounts(): (ShellCounts & { at: number }) | null {
  return typeof window === "undefined" ? null : (window as Win).__flameCounts ?? null;
}

/** Share fresh counts with every badge on the page. */
export function shareCounts(c: ShellCounts, at = Date.now()) {
  if (typeof window === "undefined") return;
  const prev = (window as Win).__flameCounts;
  if (prev && prev.at > at) return; // an older answer that arrived late
  (window as Win).__flameCounts = { ...c, at };
  window.dispatchEvent(new CustomEvent<ShellCounts>(COUNTS_EVENT, { detail: c }));
}

/** Pages restored from the browser's memory (Back button) keep their old list; this tells them apart from a fresh one. */
const seen = new Set<string>();
export function isRestoredRender(renderId: string): boolean {
  if (seen.has(renderId)) return true;
  seen.add(renderId);
  return false;
}
