import { NextResponse } from "next/server";
import { mediaUrl } from "@/lib/content";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { OFFERS, propertyPath, storefrontText } from "@/lib/properties";
import { partnerTag, withReferrer } from "@/lib/property-referral";
import { partnerRoleOf } from "@/lib/property-referral-server";
import { agentCode, sharerText } from "@/lib/real-estate-roles";
import { getPartner, isPropertyPartner, propertyByCode } from "@/lib/properties-server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * "Copy to my MarketplacePH storefront": one LIVE property, for one approved Mapiles partner (owner, 28 Dec 2026).
 * Server-to-server only (POST, no CORS), signed with the calling site's own key, single use (readSiteCall). The member is
 * identified by the site's pairwise `sub`, which exists only after they signed in there with their FLAME PH account.
 *   POST { client, token }   token purpose "property-share", claims { sub, code, jti }
 * Only what visitors of flameph.org already see leaves. Every call is written to ecosystem_access_log (as business_share).
 * Read only: nothing on flameph.org changes.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "property-share");
  if (!call) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });
  const answer = (body: Record<string, unknown>) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  if (!(await switchOn(admin, "sso"))) return answer({ result: "unavailable" });

  const code = String(call.claims.code ?? "").slice(0, 12);
  const userId = await userForSub(admin, call.client, String(call.claims.sub ?? ""));
  if (!userId || !(await isPropertyPartner(admin, userId))) {
    await log(admin, call.client, userId, "business_share", [], "refused", userId ? "property: not an approved partner" : "unknown_member");
    return answer({ result: "not_partner" });
  }
  const [p, partner] = await Promise.all([propertyByCode(code), getPartner()]);
  if (!p || p.status !== "live") return answer({ result: "not_found" });
  const [{ data: me }, role] = await Promise.all([admin.from("profiles").select("member_code").eq("id", userId).maybeSingle(), partnerRoleOf(admin, userId)]);
  // The copy says who posts it and whose listing it is, and links back with that partner's own link.
  const agent = agentCode(p.facts?.source_ref);
  const by = { text: role ? sharerText({ kind: role.kind, title: role.title, agent: role.kind === "affiliate" ? agent ?? role.code : role.code, license: role.license }) : null, agent, path: withReferrer(propertyPath(p.code), partnerTag(role, me?.member_code, agent)) };
  await log(admin, call.client, userId, "business_share", ["property"], "shown", `property ${p.code}`);
  return answer({
    result: "ok",
    property: {
      code: p.code, title: p.title, propertyType: p.property_type, offer: p.offer, offerText: OFFERS[p.offer], price: p.price, province: p.province, city: p.city,
      description: storefrontText(p, partner, by), photoUrls: p.photos.map((x) => mediaUrl(x)).filter(Boolean), url: `https://www.flameph.org${propertyPath(p.code)}`,
    },
  });
}
