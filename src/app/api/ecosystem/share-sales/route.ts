import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { log, readSiteCall, userForSub, validSub } from "@/lib/ecosystem-sso";
import { isToken } from "@/lib/share-earn";

/** Sites whose orders record completion and disputes, so sale rewards can be checked (0063: MarketplacePH only). */
const SALE_SOURCES = ["marketplaceph"];

/**
 * Share and earn sales (0063). MarketplacePH tells FLAME PH that an order which came through a member's share link was
 * completed, or that it was later disputed, refunded or cancelled. Server-to-server only, signed with the site's own key,
 * single use, at most 5 minutes old (readSiteCall).
 *   POST { client, token }   token purpose "share-sale", claims { events: [...] } (at most 10)
 *     sale  { link, sub, order, completedAt }   link: the share link code the buyer arrived with; sub: the site's private
 *                                               code for the buyer; order: the site's order id; completedAt: ISO time
 *     void  { link, order, void: true }         the order was disputed, refunded or cancelled: pending points go back
 * Answers { results: [{ order, result, points }] }. The database applies every rule (share_sale): the buyer must be a
 * confirmed member, not the sharer, not the business; the same order counts once; points wait 14 days after completion (the dispute window).
 * Logged as 'share_sale'. Before 0063 every event answers "failed" and the site keeps it to try again.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "share-sale");
  if (!call || !SALE_SOURCES.includes(call.client)) return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });

  const list = Array.isArray(call.claims.events) ? call.claims.events.slice(0, 10) : [];
  const results: { order: string; result: string; points: number }[] = [];
  for (const raw of list) {
    const e = (raw ?? {}) as Record<string, unknown>;
    const order = typeof e.order === "string" && /^[A-Za-z0-9_-]{4,60}$/.test(e.order) ? e.order : "";
    const link = isToken(e.link) ? e.link : "";
    if (!order || !link) { results.push({ order, result: "invalid", points: 0 }); continue; }
    const { data: l } = await admin.from("share_links").select("campaign_id").eq("token", link).maybeSingle();
    if (!l) { results.push({ order, result: "missing", points: 0 }); continue; }

    if (e.void === true) {
      const { data, error } = await admin.rpc("share_void", { p_key: `ss:${l.campaign_id}:${order}`, p_reason: "Order disputed, refunded or cancelled" });
      const result = error ? "failed" : String(data);
      results.push({ order, result, points: 0 });
      await log(admin, call.client, null, "share_sale", ["order"], "ok", `void ${result} ${order}`.slice(0, 200));
      continue;
    }
    const sub = typeof e.sub === "string" ? e.sub : "";
    if (!validSub(sub)) { results.push({ order, result: "invalid", points: 0 }); continue; }
    const buyer = await userForSub(admin, call.client, sub);
    if (!buyer) { results.push({ order, result: "unknown_member", points: 0 }); continue; }
    const t = Date.parse(typeof e.completedAt === "string" ? e.completedAt : "");
    const completed = new Date(Number.isFinite(t) ? Math.min(t, Date.now()) : Date.now()).toISOString();
    const { data, error } = await admin.rpc("share_sale", { p_token: link, p_buyer: buyer, p_order: order, p_completed: completed });
    const row = (Array.isArray(data) ? data[0] : data) as { result?: string; points?: number } | null;
    if (error || !row) { results.push({ order, result: "failed", points: 0 }); continue; }
    results.push({ order, result: String(row.result), points: row.result === "added" ? Number(row.points) || 0 : 0 });
    await log(admin, call.client, buyer, "share_sale", ["order"], "ok", `${row.result} ${order}`.slice(0, 200));
  }
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
