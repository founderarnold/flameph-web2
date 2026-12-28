import { createClient } from "@/lib/supabase/server";
import { sameSite } from "@/lib/ad-metrics";
import { readOpen } from "@/lib/share-opens";
import { recordOpen } from "@/lib/share-opens-server";

export const dynamic = "force-dynamic";

/**
 * Someone opened a member's share link (0082). POST {k: "invite" | "offer", r: code} from the same site only, sent by
 * the opened page itself, so chat apps fetching a link preview never count. Always answers 204 with no body.
 */
export async function POST(req: Request) {
  const h = req.headers;
  if (sameSite(h.get("origin"), h.get("host"), h.get("sec-fetch-site"))) {
    const text = (await req.text().catch(() => "")).slice(0, 200);
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { body = null; }
    const open = readOpen(body);
    if (open) {
      const supabase = await createClient();
      const viewer = supabase ? (await supabase.auth.getUser().catch(() => null))?.data.user?.id ?? null : null;
      await recordOpen(h, open, viewer).catch(() => false);
    }
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
