import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { cleanPairs, type CareResult } from "@/lib/care-circle";

/**
 * FLAME PH WeCare says which of its members are in the same care circle (owner, 2 Jan 2027: no message request to accept,
 * and friends by themselves). Server-to-server only (POST, no CORS), signed with WeCare's own key, single use.
 *   POST { client: "wecare", token }   token purpose "care-connect", claims { pairs: [{ one, two, ref }], call? }
 *   one / two  WeCare's private codes for the two members (they exist only after each signed in to WeCare)
 *   ref        WeCare's own code for the pair; call: `one` just tapped Call (rings once, see take_care_call)
 *   → { results: [{ ref, result }] }
 * Nothing about health, a case or a role is ever in the call. Rules and the "once only" part: database update 0089.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "care-connect");
  if (!call || call.client !== "wecare") return NextResponse.json({ error: "bad_request" }, { status: 401 });
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${call.client}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });

  const on = await switchOn(admin, "chats");
  const results = await Promise.all(cleanPairs(call.claims.pairs).map(async (p): Promise<{ ref: string; result: CareResult }> => {
    if (!on) return { ref: p.ref, result: "off" };
    const [one, two] = await Promise.all([userForSub(admin, call.client, p.one), userForSub(admin, call.client, p.two)]);
    if (!one || !two) return { ref: p.ref, result: "unknown_member" };
    const { data, error } = await admin.rpc("connect_care_pair", { p_one: one, p_two: two, p_ref: p.ref, p_call: call.claims.call === true });
    const result = (error ? "failed" : data) as CareResult;
    // The log says that the two were connected, as for every other hand-over. An ordinary opening is not logged.
    if (result !== "unchanged") await log(admin, call.client, one, "chat_thread", result === "connected" ? ["friend", "chat"] : [], result === "connected" ? "ok" : "refused", `care ${result}`);
    return { ref: p.ref, result };
  }));
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
