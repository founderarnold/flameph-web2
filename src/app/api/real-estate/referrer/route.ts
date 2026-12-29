import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { referrerIn } from "@/lib/property-referral";
import { findReferrer } from "@/lib/property-referral-server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";

/** Who shared a property link (?ref=<Mapiles agent code> or ?by=FP-…): a short name and a title, for approved partners only. Anyone else's code answers "nobody". */
export async function GET(req: Request) {
  const db = createAdminClient();
  if (!db) return NextResponse.json({});
  const limit = await checkRateLimit(req, "ecosystem_api");
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  const q = new URL(req.url).searchParams;
  const [r, { user }] = await Promise.all([findReferrer(db, referrerIn({ ref: q.get("ref"), by: q.get("by") })), getSession()]);
  // A partner opening their own link is not a referral.
  return NextResponse.json(r && r.id !== user?.id ? { name: r.name, title: r.title } : {}, { headers: { "Cache-Control": "no-store" } });
}
