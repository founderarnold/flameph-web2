import { NextResponse } from "next/server";
import { runFollowupReminders } from "@/lib/followups-server";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily at 7 AM Manila: reminds each real estate partner who has someone to follow up, and deletes written-down people
 * past their 180 days (0086). Does nothing before that update. Runs from Vercel Cron (vercel.json), which sends
 * `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  return NextResponse.json(await runFollowupReminders(admin));
}
