import { readBeacon, sameSite } from "@/lib/ad-metrics";
import { recordMetric } from "@/lib/ad-metrics-server";

export const dynamic = "force-dynamic";

/**
 * Workshop Pilot Phase 8 (0052): a sponsor / ad card was seen or pressed on a FLAMEPH.org page.
 * POST {c: campaign id, p: placement, k: "view" | "click"} from the same site only. Always answers 204 with no body,
 * so the page never waits on it and learns nothing. The database counts it only if the card is approved, inside its
 * dates, has that place, and the place is switched on; the same person counts once per card, place and day.
 */
export async function POST(req: Request) {
  const h = req.headers;
  if (sameSite(h.get("origin"), h.get("host"), h.get("sec-fetch-site"))) {
    const text = (await req.text().catch(() => "")).slice(0, 400);
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { body = null; }
    const b = readBeacon(body);
    if (b) await recordMetric(h, b.campaign, b.placement, b.kind).catch(() => false);
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
