import { NextResponse } from "next/server";
import { checkRateLimit, retryAfterHeaders } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { log, readSiteCall, switchOn, userForSub } from "@/lib/ecosystem-sso";
import { cleanThread, isChatSource, lowersUnread, type ThreadResult } from "@/lib/linked-threads";

/**
 * Chats on the other FLAME PH sites, listed in flameph.org/messages next to FLAME PH's own messages (Phase 2, one inbox).
 * Server-to-server only (POST, no CORS), signed with the calling site's own key, single use, at most 5 minutes old
 * (readSiteCall).
 *   POST { client, token }   token purpose "chat-thread", claims { threads: [{ sub, ref, kind, title, other?, path,
 *                            business?, unread, last_at }] }
 *   sub      the site's private code for the member whose list this is (exists only after they signed in to the site)
 *   ref      the site's own id for the chat (one row per member, site and ref)
 *   kind     what sort of chat (a fixed list per site, see CHAT_KINDS)
 *   title / other  the listing, shop or order name, and the other side's name. Plain words only: never message text.
 *   path     the chat's page on that site, from a fixed pattern per site (see CHAT_PATHS)
 *   unread   how many messages this member has not read there; last_at when the chat last changed
 *   add      optional: unread is "this many more" (1-20), for a site that reports each new message as it happens
 * An update older than the saved one is ignored (calls can arrive out of order). A newer one shows a chat the member had
 * hidden again. Respects the "chats" off switch; at most 20 chats a call and 120 calls a minute per site.
 * Every call that changes a row, and every refusal (switch off, unknown member, not active, read/save failed: reason
 * "<why> <ref>"), is written to ecosystem_access_log (purpose 'chat_thread'). A bad signature goes to the server log only.
 * Needs database update 0067; before it, every chat answers "failed" and the site keeps it to try again.
 */
const FIELDS = ["title", "other_name", "unread"];

export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const call = await readSiteCall(admin, req, "chat-thread");
  if (!call || !isChatSource(call.client)) {
    // Not written to the access log (anyone can send junk here); the server log shows it, without the token.
    console.error("chat-thread call refused: bad or reused signature");
    return NextResponse.json({ error: "bad_request" }, { status: 401 });
  }
  const source = call.client;
  const limit = await checkRateLimit(req, "ecosystem_api", { identifier: `site:${source}` });
  if (limit && !limit.allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: retryAfterHeaders(limit.retryAfter) });

  const list = Array.isArray(call.claims.threads) ? call.claims.threads.slice(0, 20) : [];
  const on = await switchOn(admin, "chats");
  const results: { ref: string; result: ThreadResult }[] = [];

  for (const raw of list) {
    const t = cleanThread(source, raw);
    const ref = t.ok ? t.ref : String((raw as { ref?: unknown })?.ref ?? "").slice(0, 100);
    if (!t.ok) { results.push({ ref, result: "invalid" }); await log(admin, source, null, "chat_thread", [], "refused", `invalid ${t.reason}`); continue; }
    if (!on) { results.push({ ref, result: "off" }); await log(admin, source, null, "chat_thread", [], "refused", `off ${ref}`); continue; }
    const userId = await userForSub(admin, source, t.sub);
    if (!userId) { results.push({ ref, result: "unknown_member" }); await log(admin, source, null, "chat_thread", [], "refused", `unknown_member ${ref}`); continue; }
    const { data: profile } = await admin.from("profiles").select("status").eq("id", userId).maybeSingle();
    if (profile?.status !== "active") { results.push({ ref, result: "skipped" }); await log(admin, source, userId, "chat_thread", [], "refused", `not_active ${ref}`); continue; }

    const { data: saved, error: readError } = await admin.from("linked_threads").select("id, last_at, unread, title, other_name, is_business, hidden_at")
      .eq("user_id", userId).eq("source", source).eq("ref", t.ref).maybeSingle();
    if (readError) { results.push({ ref, result: "failed" }); await log(admin, source, userId, "chat_thread", [], "refused", `read_failed ${ref}`); continue; }
    // "add": the site reports new messages one by one; keep the other side's name and Business mark already saved.
    const unread = t.add ? Math.min(999, (saved?.unread ?? 0) + t.unread) : t.unread;
    const keep = t.add && saved ? { other_name: saved.other_name, is_business: saved.is_business } : { other_name: t.other, is_business: t.business };
    const row = {
      kind: t.kind, title: t.title, ...keep, path: t.path, unread,
      last_at: t.last_at, updated_at: new Date().toISOString(),
    };
    let error: unknown = null;
    if (!saved) {
      ({ error } = await admin.from("linked_threads").insert({ ...row, user_id: userId, source, ref: t.ref }));
    } else {
      const savedAt = Date.parse(saved.last_at as string);
      const incoming = Date.parse(t.last_at);
      // A site's exact count that is a little older than what is saved still lowers the unread number (23 Dec 2026):
      // NegosyoDepot reports each new message with the time its alert went out (up to minutes after the message), then
      // the exact count with the message's own time, so the read was ignored and the chat stayed unread for good.
      if (!t.add && incoming < savedAt && lowersUnread(saved.unread as number, unread, savedAt, incoming)) {
        const { error: lowerError } = await admin.from("linked_threads").update({ unread, updated_at: new Date().toISOString() }).eq("id", saved.id);
        if (lowerError) { results.push({ ref, result: "failed" }); await log(admin, source, userId, "chat_thread", [], "refused", `save_failed ${ref}`); continue; }
        await log(admin, source, userId, "chat_thread", ["unread"], "ok", t.ref);
        results.push({ ref, result: "saved" });
        continue;
      }
      if (incoming < savedAt || (t.add && incoming === savedAt)) { results.push({ ref, result: "unchanged" }); continue; }
      const same = incoming === savedAt && saved.unread === unread && saved.title === t.title && saved.other_name === keep.other_name;
      if (same) { results.push({ ref, result: "unchanged" }); continue; }
      // A newer message shows a chat the member had hidden again; a read receipt alone keeps it hidden.
      const unhide = incoming > savedAt && unread > 0 ? { hidden_at: null } : {};
      ({ error } = await admin.from("linked_threads").update({ ...row, ...unhide }).eq("id", saved.id));
    }
    if (error) { results.push({ ref, result: "failed" }); await log(admin, source, userId, "chat_thread", [], "refused", `save_failed ${ref}`); continue; }
    await log(admin, source, userId, "chat_thread", FIELDS, "ok", t.ref);
    results.push({ ref, result: "saved" });
  }
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
