import { sameSite } from "@/lib/ad-metrics";
import { readClick } from "@/lib/communities";
import { recordCommunityClick } from "@/lib/community-clicks-server";

export const dynamic = "force-dynamic";

/**
 * Community Reach Phase 3 (0055): someone pressed Join / Follow / Subscribe, or copied a community's link, on the
 * homepage or /impact. POST {i: community id, p: "home" | "impact", k: "join" | "copy"} from the same site only.
 * Always answers 204 with no body, so the page never waits on it. The database counts it only for a community shown on
 * the website, once per person, community, page, button and day. Numbers only.
 */
export async function POST(req: Request) {
  const h = req.headers;
  if (sameSite(h.get("origin"), h.get("host"), h.get("sec-fetch-site"))) {
    const text = (await req.text().catch(() => "")).slice(0, 300);
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { body = null; }
    const c = readClick(body);
    if (c) await recordCommunityClick(h, c.id, c.place, c.kind).catch(() => false);
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
