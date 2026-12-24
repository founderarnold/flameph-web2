import { NextResponse } from "next/server";
import { relayNumbers, warnOwnerIfNeeded } from "@/lib/call-relay-server";

export const dynamic = "force-dynamic";

/**
 * Phase 7 Step 8, hourly: the call helper spending check. If this month's use passed 50%, 75% or 90% of the cap (or the
 * cap itself) and the admins were not told yet, they are told once. Numbers only (no chat or call content).
 * Runs from Vercel Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const n = await relayNumbers();
  if (!n) return NextResponse.json({ ok: false, state: "unknown" });
  const sent = await warnOwnerIfNeeded(n);
  return NextResponse.json({ ok: true, state: n.state, pct: n.pct ?? null, warned: sent });
}
