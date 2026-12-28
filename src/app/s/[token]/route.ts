import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { destinationFor, isToken } from "@/lib/share-earn";
import { deviceHash } from "@/lib/share-earn-server";
import { recordOpen } from "@/lib/share-opens-server";

export const dynamic = "force-dynamic";

/**
 * A Share and earn link (0063): https://www.flameph.org/s/<code>.
 *   Signed in to FLAME PH: the visit is checked by share_visit() (once per person per campaign per week, not the sharer,
 *     not the business, not the same device) and the sharer's points start reserved; then straight to the offer.
 *   Signed out: a short page with the offer and a choice to sign in first (so the friend who shared it can earn) or to
 *     open the offer right away. Chat apps' link previews land there too, and see only the offer.
 *   Ended or paused offers: the same short page says the offer is over and shows similar ones. Unknown links open the home page.
 *   Nothing about the sharer or visitor is shown. Opens are counted here for members, and by the short page for visitors (0082).
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const home = new URL("/", req.url);
  if (!isToken(token)) return NextResponse.redirect(home);
  const admin = createAdminClient();
  if (!admin) return NextResponse.redirect(home);

  const supabase = await createClient();
  const { data: auth } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const user = auth.user;

  if (user) {
    const { data } = await admin.rpc("share_visit", { p_token: token, p_visitor: user.id, p_device: await deviceHash(false) });
    const row = (Array.isArray(data) ? data[0] : data) as { result?: string; dest_url?: string | null; site?: string | null } | null;
    if (!row?.dest_url) return NextResponse.redirect(home);
    await recordOpen(req.headers, { kind: "offer", ref: token }, user.id).catch(() => false);
    if (row.result === "inactive") return noStore(NextResponse.redirect(new URL(`/s/${token}/open`, req.url)));
    return noStore(NextResponse.redirect(destinationFor(row.dest_url, String(row.site), token)));
  }

  const { data: link } = await admin.from("share_links").select("campaign_id").eq("token", token).maybeSingle();
  if (!link) return NextResponse.redirect(home);
  return noStore(NextResponse.redirect(new URL(`/s/${token}/open`, req.url)));
}

const noStore = (r: NextResponse) => { r.headers.set("cache-control", "private, no-store"); r.headers.set("referrer-policy", "no-referrer"); return r; };
