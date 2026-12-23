import { NextResponse } from "next/server";
import { requestClient } from "@/lib/auth";
import { isChatLang, makeLimiter, translateText } from "@/lib/chat-translate";
import { myChatSwitches } from "@/lib/chat-switches-server";

// "Translate" on one message (FLAME PH Chat, Phase 6). Business chats only (a conversation with a business_id, 0071).
// - The message and its chat are read as the signed-in member, so row level security decides: the customer and the
//   business's team can translate a message they can already read; nobody else gets anything. No service role key.
// - The member must have said yes on their phone (consent: true). Nothing is saved: not the text, not the result.
// - Personal chats and group chats are never sent. Amounts, numbers, references, links and emails stay here.

const limit = makeLimiter();
const no = (code: string, status: number) => NextResponse.json({ ok: false, code }, { status, headers: { "cache-control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { id?: unknown; target?: unknown; consent?: unknown } | null;
  if (!b || typeof b.id !== "string" || !UUID.test(b.id) || !isChatLang(b.target) || b.consent !== true) return no("bad_request", 400);
  const key = process.env.GOOGLE_TRANSLATE_API_KEY;
  if (!key) return no("off", 503);

  const supabase = await requestClient();
  const { data: auth } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!supabase || !auth.user) return no("signed_out", 401);
  // Launch switch (0073): with Phase 6 off (or on for the pilot only and this member is not in it), no Translate.
  if (!(await myChatSwitches(supabase, auth.user.id)).on.languages) return no("off", 503);
  const { data: m } = await supabase.from("direct_messages")
    .select("id, conversation_id, body, hidden_at, removed_at").eq("id", b.id).maybeSingle();
  const msg = m as { conversation_id: string; body: string | null; hidden_at: string | null; removed_at?: string | null } | null;
  if (!msg || msg.hidden_at || msg.removed_at || !msg.body) return no("not_found", 404);
  const { data: c } = await supabase.from("conversations").select("business_id").eq("id", msg.conversation_id).maybeSingle();
  if (!(c as { business_id?: string | null } | null)?.business_id) return no("not_business", 403);
  if (!limit(auth.user.id)) return no("limit", 429);

  const r = await translateText(msg.body, b.target, key, { endpoint: process.env.NODE_ENV === "production" ? undefined : process.env.TRANSLATE_TEST_ENDPOINT });
  if (!r.ok) return no(r.code, r.code === "too_long" ? 413 : r.code === "unsafe" ? 422 : 502);
  return NextResponse.json(r, { headers: { "cache-control": "no-store" } });
}
