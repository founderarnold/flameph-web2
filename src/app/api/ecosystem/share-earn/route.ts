import { NextResponse } from "next/server";
import { allowedOrigin, isShareSite } from "@/lib/shared-stories";
import { liveOffers, loadShareConf } from "@/lib/share-earn-server";

export const dynamic = "force-dynamic";

const HUB = "https://www.flameph.org";

/**
 * Share and earn offers for one FLAME PH site to show (0063), so NegosyoDepot, MarketplacePH and Manager's Pizza replace
 * "Share and earn (coming soon)" with the live offers on their site once the owner turns it on.
 *   GET /api/ecosystem/share-earn?site=negosyodepot|marketplaceph|managerspizza
 * Public on purpose (the same facts a member sees before sharing): offer name, business name, points per verified visit
 * and per completed sale, points left in the pool, and the flameph.org page where a member gets their own link. Never a
 * sponsor, sharer or visitor. Points only, no peso values. { on: false, offers: [] } while the switch is off or before 0063.
 * Cached 2 minutes at the edge.
 */
const headers = (origin: string | null) => ({
  "cache-control": "public, max-age=60, s-maxage=120, stale-while-revalidate=600",
  vary: "Origin",
  ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-methods": "GET", "access-control-max-age": "86400" } : {}),
});

export async function OPTIONS(req: Request) {
  const site = new URL(req.url).searchParams.get("site");
  return new Response(null, { status: 204, headers: headers(isShareSite(site) ? allowedOrigin(site, req.headers.get("origin")) : null) });
}

export async function GET(req: Request) {
  const site = new URL(req.url).searchParams.get("site");
  if (!isShareSite(site)) return NextResponse.json({ error: "unknown_site" }, { status: 400 });
  const origin = allowedOrigin(site, req.headers.get("origin"));
  const conf = await loadShareConf();
  const base = { on: conf.on, url: `${HUB}/account/rewards/share`, dailyLimit: conf.daily_campaigns, offers: [] as unknown[] };
  if (!conf.on) return NextResponse.json(base, { headers: headers(origin) });
  const offers = (await liveOffers(site)).slice(0, 12).map((o) => ({
    id: o.id, title: o.title, business: o.business_name, blurb: o.blurb,
    visitPoints: o.visit_points, salePoints: o.sale_points, poolLeft: o.pool_left,
    url: `${HUB}/account/rewards/share/${o.id}`,
  }));
  return NextResponse.json({ ...base, offers }, { headers: headers(origin) });
}
