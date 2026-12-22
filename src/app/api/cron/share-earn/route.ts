import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import { canMessageMembers } from "@/lib/workshops-server";
import { pts } from "@/lib/share-earn";

export const dynamic = "force-dynamic";

/**
 * Hourly (0063): approves Share and earn points whose hold has passed (share_release), ends last month's campaigns, and
 * tells each member once per run: "+N points, approved". Preview builds approve but send no notice. Runs from Vercel
 * Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`. Before 0063 it answers "not ready" and does nothing.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  const { data, error } = await admin.rpc("share_release");
  if (error) return NextResponse.json({ ready: false }, { status: 200 });
  const rows = (data ?? []) as { user_id: string; points: number; events: number }[];
  const send = canMessageMembers();
  for (const r of rows) {
    if (!send) continue;
    await notify(r.user_id, "rewards", {
      title: `+${pts(r.points)} points, kumpirmado na`,
      body: "Bayad na, kumpirmado: magagamit mo na ang points mo mula sa Ibahagi at kumita.",
      url: "/account/rewards/share#history",
      tag: "share-earn-approved",
      email: { subject: `+${pts(r.points)} FLAME PH points are ready`, text: `Your Share and earn points are approved: +${pts(r.points)} points are now in your FLAME PH balance.` },
    });
  }
  return NextResponse.json({ approved: rows.reduce((s, r) => s + r.points, 0), members: rows.length, notified: send ? rows.length : 0 });
}
