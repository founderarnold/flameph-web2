import "server-only";
import { shellSession } from "@/lib/member-shell-data";
import { createPublicClient } from "@/lib/supabase/server";

// Seats for the event cards (0045): how many are taken and waiting (numbers only, for everyone), and the signed-in
// member's own place. Before the 0045 database update both come back empty and the cards show no seat numbers.

// 0048 adds seat offers: "offered" holds a seat until the member answers (offer_expires_at), and counts as taken.
export type SeatCounts = Record<string, { confirmed: number; waitlisted: number; offered: number }>;
export type MySeats = Record<string, "confirmed" | "waitlisted" | "offered">;
export type SeatView = { signedIn: boolean; counts: SeatCounts; mine: MySeats; offerEnds: Record<string, string> };

export async function seatView(eventIds: string[]): Promise<SeatView> {
  const ids = eventIds.slice(0, 200);
  const [{ user, supabase }, pub] = [await shellSession(), createPublicClient()];
  const counts: SeatCounts = {};
  const mine: MySeats = {};
  const offerEnds: Record<string, string> = {};
  if (ids.length === 0) return { signedIn: Boolean(user), counts, mine, offerEnds };
  const [c, m] = await Promise.all([
    pub ? pub.rpc("event_seat_counts", { ids }) : Promise.resolve({ data: null }),
    user && supabase ? supabase.from("event_registrations").select("event_id, status, offer_expires_at").eq("user_id", user.id).in("event_id", ids).neq("status", "cancelled") : Promise.resolve({ data: null }),
  ]);
  for (const r of (c.data ?? []) as { event_id: string; confirmed: number; waitlisted: number; offered?: number }[]) counts[r.event_id] = { confirmed: r.confirmed, waitlisted: r.waitlisted, offered: r.offered ?? 0 };
  const rank = { confirmed: 3, offered: 2, waitlisted: 1 } as const;
  for (const r of (m.data ?? []) as { event_id: string; status: string; offer_expires_at: string | null }[]) {
    if (!(r.status in rank)) continue;
    const st = r.status as keyof typeof rank;
    if (!mine[r.event_id] || rank[st] > rank[mine[r.event_id]]) mine[r.event_id] = st;
    if (st === "offered" && r.offer_expires_at) offerEnds[r.event_id] = r.offer_expires_at;
  }
  return { signedIn: Boolean(user), counts, mine, offerEnds };
}
