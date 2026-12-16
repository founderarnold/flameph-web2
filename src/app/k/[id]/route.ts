import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/ad-metrics";
import { recordMetric } from "@/lib/ad-metrics-server";

export const dynamic = "force-dynamic";

/**
 * Workshop Pilot Phase 8 (0052): the QR code printed at a sponsor's kiosk. www.flameph.org/k/<campaign>
 * Counts one scan (once per phone per day) and sends the person to the sponsor card's own link (the business's
 * public page, mini-website or product page, checked again by the database). When the card cannot be used (not
 * approved, outside its dates, kiosks switched off, a check fails), nothing is counted and the person goes to the
 * business's public FLAME PH page instead, or to the Workshops page. Nothing about the person is kept.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = new URL(req.url);
  const go = (to: string) => NextResponse.redirect(new URL(to, base), { status: 302, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  if (!isUuid(id)) return go("/workshops");
  const admin = createAdminClient();
  if (!admin) return go("/workshops");
  const { data } = await admin.rpc("ad_kiosk_qr_target", { p_campaign: id.toLowerCase() });
  const t = (Array.isArray(data) ? data[0] : null) as { ok: boolean; destination_url: string; business_slug: string | null } | null;
  if (t?.ok && /^https:\/\/[^\s]+$/.test(t.destination_url)) {
    await recordMetric(req.headers, id.toLowerCase(), "kiosk_qr", "qr_scan").catch(() => false);
    return go(t.destination_url);
  }
  return go(t?.business_slug ? `/members/${encodeURIComponent(t.business_slug)}` : "/workshops");
}
