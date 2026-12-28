// "My links" (/account/links): one card per link a member can share, with its results. Pure rules, no imports, so the
// tests can run them directly.

export type LinkRow = { token: string; campaign_id: string; created_at: string };
export type EventRow = { event_type: string; status: string; points: number; campaign_id: string | null };

const alive = (e: EventRow) => e.status === "pending" || e.status === "counted";
const sum = (rows: EventRow[]) => rows.reduce((s, r) => s + Number(r.points || 0), 0);

/** The results of one Share and earn link. "Opened" is null (shown as "Soon") until counting is switched on (0082). */
export function offerResults(link: LinkRow, events: EventRow[], open: { all: number; week: number } | null) {
  const mine = events.filter((e) => e.campaign_id === link.campaign_id && alive(e));
  return {
    opened: open?.all ?? null, week: open?.week ?? null,
    visited: mine.filter((e) => e.event_type === "share_visit").length,
    bought: mine.filter((e) => e.event_type === "share_sale").length,
    points: sum(mine.filter((e) => e.status === "counted")),
    reserved: sum(mine.filter((e) => e.status === "pending")),
  };
}

/** Everything together, for the three numbers at the top. */
export function linkTotals(invite: { opened: number | null; joined: number; points: number }, offers: ReturnType<typeof offerResults>[]) {
  return {
    opened: invite.opened === null ? null : invite.opened + offers.reduce((s, o) => s + (o.opened ?? 0), 0),
    acted: invite.joined + offers.reduce((s, o) => s + o.visited + o.bought, 0),
    points: invite.points + offers.reduce((s, o) => s + o.points, 0),
  };
}
