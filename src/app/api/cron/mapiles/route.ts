import { NextResponse } from "next/server";
import { alertStaff } from "@/lib/alerts-server";
import { syncAll } from "@/lib/mapiles-sync-server";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Every morning (5:30 AM Manila): the properties on flameph.org follow mapiles.ai, when an admin turned that on. Runs from
 * Vercel Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  const r = await syncAll(admin, 240_000);
  if (r.ok && r.next === null && r.sums.added + r.sums.closed > 0) await alertStaff({ title: "Mapiles properties updated", body: `${r.sums.added} new, ${r.sums.changed} changed, ${r.sums.closed} no longer available.`, url: "/admin/real-estate/listings", tag: "mapiles-auto" }, null);
  if (!r.ok && !["off", "busy"].includes(r.problem)) await alertStaff({ title: "Mapiles properties did not update", body: r.problem === "needs_broker" ? "The broker details are missing or expired." : "mapiles.ai did not answer. We try again tomorrow.", url: "/admin/real-estate/listings", tag: "mapiles-auto" }, null);
  return NextResponse.json(r);
}
