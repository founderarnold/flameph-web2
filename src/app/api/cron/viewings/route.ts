import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { runViewingReminders } from "@/lib/viewings-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * 5 PM and 7 AM Manila: reminds the buyer and the host of a viewing the day before and the same morning (0087). Does
 * nothing before that update. Runs from Vercel Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  return NextResponse.json(await runViewingReminders(admin));
}
