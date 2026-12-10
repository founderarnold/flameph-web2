import "server-only";
import { shellSession } from "@/lib/member-shell-data";
import { createPublicClient } from "@/lib/supabase/server";

// Seats for the event cards (0045): how many are taken and waiting (numbers only, for everyone), and the signed-in
// member's own place. Before the 0045 database update both come back empty and the cards show no seat numbers.

export type SeatCounts = Record<string, { confirmed: number; waitlisted: number }>;
export type MySeats = Record<string, "confirmed" | "waitlisted">;
export type SeatView = { signedIn: boolean; counts: SeatCounts; mine: MySeats };

export async function seatView(eventIds: string[]): Promise<SeatView> {
  const ids = eventIds.slice(0, 200);
  const [{ user, supabase }, pub] = [await shellSession(), createPublicClient()];
  const counts: SeatCounts = {};
  const mine: MySeats = {};
  if (ids.length === 0) return { signedIn: Boolean(user), counts, mine };
  const [c, m] = await Promise.all([
    pub ? pub.rpc("event_seat_counts", { ids }) : Promise.resolve({ data: null }),
    user && supabase ? supabase.from("event_registrations").select("event_id, status").eq("user_id", user.id).in("event_id", ids).neq("status", "cancelled") : Promise.resolve({ data: null }),
  ]);
  for (const r of (c.data ?? []) as { event_id: string; confirmed: number; waitlisted: number }[]) counts[r.event_id] = { confirmed: r.confirmed, waitlisted: r.waitlisted };
  for (const r of (m.data ?? []) as { event_id: string; status: string }[]) {
    if (r.status === "confirmed" || (r.status === "waitlisted" && mine[r.event_id] !== "confirmed")) mine[r.event_id] = r.status;
  }
  return { signedIn: Boolean(user), counts, mine };
}
