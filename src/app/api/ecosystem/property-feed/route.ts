import { NextResponse } from "next/server";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { storefrontFeed } from "@/lib/mapiles-storefront-server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * The Mapiles properties on an approved partner's MarketplacePH storefront, one page at a time (owner, 29 Dec 2026).
 * Server-to-server only (POST, no CORS), signed with the calling site's own key, single use (readSiteCall).
 *   POST { client, token }   token purpose "property-feed", claims { sub, page?, size?, q?, type?, offer?, province?, max?, jti }
 * { result: "off" } unless that partner turned it on at /account/mapiles-properties. Read only.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "property-feed");
  if (!call) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  const answer = (body: Record<string, unknown>) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  const userId = (await switchOn(admin, "sso")) ? await userForSub(admin, call.client, String(call.claims.sub ?? "")) : null;
  const feed = userId ? await storefrontFeed(admin, userId, call.claims) : null;
  if (!feed) return answer({ result: "off" });
  // Written once per visit to the list, not for every page or search in it.
  if (feed.page === 1 && !call.claims.q) await log(admin, call.client, userId, "business_share", ["property"], "shown", "property list for the storefront");
  return answer({ result: "ok", ...feed });
}
