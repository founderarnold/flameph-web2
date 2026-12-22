import { getSession } from "@/lib/auth";
import { businessCard } from "@/lib/business-card";
import { digitalIdPicture } from "@/lib/digital-id-image";

export const runtime = "nodejs";

/**
 * The member's own FLAME PH digital ID as a print-ready picture (credit-card size, 600 dots per inch).
 *   GET /api/digital-id?format=png|jpg
 * Signed-in members only, and only their own ID: it can carry the mobile number they chose to show.
 */
export async function GET(req: Request) {
  const { supabase, user } = await getSession();
  if (!supabase || !user) return new Response("Please sign in.", { status: 401 });
  const card = await businessCard(supabase, user.id);
  if (!card) return new Response("Your member profile is not active yet.", { status: 404 });
  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "jpg" ? "jpg" : "png";
  const pic = await digitalIdPicture(card, url.origin, format);
  const file = `FLAME-PH-ID-${(card.member_code || "member").replace(/[^A-Za-z0-9-]/g, "")}.${pic.ext}`;
  return new Response(new Uint8Array(pic.body), {
    headers: {
      "Content-Type": pic.type,
      "Content-Disposition": `${url.searchParams.get("view") === "1" ? "inline" : "attachment"}; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
