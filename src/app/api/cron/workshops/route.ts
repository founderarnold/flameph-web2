import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { runSeatJobs } from "@/lib/workshops-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Hourly (minute 10), Workshop Pilot Phase 4 (0048): ends seat offers that ran out and offers the seat to the next
 * person in line, then sends what is due: seat offers, schedule changes (moved or cancelled sessions) and the
 * day-before reminders. Actions on the site run the same steps at once; this catches anything left over.
 * Runs from Vercel Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`. Preview copies never message.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await runSeatJobs();
  if (result.moved) revalidateTag("content");
  return NextResponse.json(result);
}
