import { NextResponse } from "next/server";
import { inboxCount, shellSession, unreadMessages } from "@/lib/member-shell-data";

export const dynamic = "force-dynamic";

/**
 * The signed-in member's alert counts for the top alert strip (owner, 14 Dec 2026): unread messages, and new items in the
 * business inbox (inquiries, quote requests, Friend requests, records waiting, notices). Read with the member's own session,
 * so row level security limits it to their own rows. Signed out: zeros. Never cached.
 */
export async function GET() {
  const { user } = await shellSession();
  if (!user) return NextResponse.json({ unread: 0, inbox: 0 }, { headers: { "cache-control": "no-store" } });
  const [unread, inbox] = await Promise.all([unreadMessages(), inboxCount()]);
  return NextResponse.json({ unread, inbox }, { headers: { "cache-control": "no-store" } });
}
