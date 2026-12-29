import { NextResponse } from "next/server";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { publicList, storefrontFeed } from "@/lib/mapiles-storefront-server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * The Mapiles properties on an approved partner's MarketplacePH storefront, one page at a time (owner, 29 Dec 2026).
 * Server-to-server only (POST, no CORS), signed with the calling site's own key, single use (readSiteCall).
 *   POST { client, token }   token purpose "property-feed", claims { sub, page?, size?, q?, type?, offer?, province?, max?, jti }
 * { result: "off", why } when that member is not an accredited seller, or took it off at /account/mapiles-properties.
 * With the claim { all: true } and no member: every live property once, for MarketplacePH's own search and categories.
 * Read only.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "property-feed");
  if (!call) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  const answer = (body: Record<string, unknown>) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  if (!(await switchOn(admin, "sso"))) return answer({ result: "off", why: "unavailable" });
  if (call.claims.all === true) return answer({ result: "ok", ...(await publicList()) });
  const userId = await userForSub(admin, call.client, String(call.claims.sub ?? ""));
  if (!userId) return answer({ result: "off", why: "not_linked" });
  const feed = await storefrontFeed(admin, userId, call.claims);
  // Written once per visit to the list, not for every page or search in it.
  if (feed.result === "ok" && feed.page === 1 && !call.claims.q) await log(admin, call.client, userId, "business_share", ["property"], "shown", "property list for the storefront");
  return answer(feed);
}
