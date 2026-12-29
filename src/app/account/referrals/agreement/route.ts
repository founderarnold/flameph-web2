import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAgreement } from "@/lib/property-referral-server";
import { createAdminClient } from "@/lib/supabase/server";
import { VETTING_BUCKET } from "@/lib/vetting-server";

/** The affiliate marketing agreement, for signed-in members: a private file, opened with a link that works for one minute. */
export async function GET(req: Request) {
  const { user } = await getSession();
  if (!user) return NextResponse.redirect(new URL("/login?next=/account/referrals", req.url));
  const db = createAdminClient();
  const a = db ? await getAgreement(db) : null;
  const { data } = db && a ? await db.storage.from(VETTING_BUCKET).createSignedUrl(a.path, 60) : { data: null };
  return NextResponse.redirect(data?.signedUrl ?? new URL("/account/referrals", req.url), { headers: { "Cache-Control": "no-store" } });
}
