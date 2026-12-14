import { NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/server";
import { mediaUrl } from "@/lib/content";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { FEED_NOTE, feedCsv, toFeedItem, type FeedItem, type FeedRow } from "@/lib/sponsor-feed";

export const dynamic = "force-dynamic";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.flameph.org").replace(/\/+$/, "").replace("://flameph.org", "://www.flameph.org");

/**
 * Workshop Pilot Phase 8 (0052): approved sponsor and ad cards for other FLAME PH websites and the social media team.
 * GET only, read only, public card fields only (?format=csv for a spreadsheet). Empty while the "public_feed" switch
 * is off. Only cards an admin shared by hand, still approved, inside their dates and passing every check.
 * No owner, contact, attendee or number is ever in it. Cached for 5 minutes.
 */
export async function GET(req: Request) {
  const flags = sponsorFlags((await getSettings()).sponsor_pilot);
  let items: FeedItem[] = [];
  if (flags.public_feed) {
    const supabase = createPublicClient();
    const { data, error } = supabase ? await supabase.rpc("ad_public_feed") : { data: null, error: true };
    if (!error && Array.isArray(data)) items = (data as FeedRow[]).map((r) => toFeedItem(r, SITE, (p) => mediaUrl(p)));
  }
  const headers = { "cache-control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600", "access-control-allow-origin": "*" };
  if (new URL(req.url).searchParams.get("format") === "csv") {
    return new Response(feedCsv(items), { headers: { ...headers, "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="flameph-sponsor-feed.csv"' } });
  }
  return NextResponse.json({ enabled: flags.public_feed, note: FEED_NOTE, count: items.length, items }, { headers });
}
