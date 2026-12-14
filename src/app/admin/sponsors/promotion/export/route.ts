import { adminContext } from "@/lib/admin/guard";
import { csv } from "@/lib/ad-metrics";
import { promoChannelLabel, promoGroup, promoStatusLabel, type PromoItem } from "@/lib/promotion";

export const dynamic = "force-dynamic";

/** The promotion checklist as a CSV file (Workshop Pilot Phase 8). Business and event names only; no contacts. */
export async function GET() {
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const { data } = await ctx.supabase.rpc("promo_list", { p_status: null, p_channel: null });
  const rows = (data ?? []) as PromoItem[];
  await ctx.audit("promo_export", "promo_deliverables", undefined, { rows: rows.length });
  const body = csv([
    ["status", "website or channel", "channel", "what", "business", "type", "event", "agreed from", "agreed until", "deliverable owner", "date", "content approved", "delivered on", "evidence link", "note"],
    ...rows.map((i) => [promoStatusLabel(i.status), promoGroup(i.channel).label, promoChannelLabel(i.channel, i.channel_name), i.what, i.business_name,
      i.kind === "paid_ad" ? "Advertisement" : "Workshop Sponsor", i.event_title ?? "", i.window_starts ?? "", i.window_ends ?? "", i.owner_name ?? "",
      i.scheduled_for ?? "", i.content_approved_at ? "yes" : "no", i.delivered_on ?? "", i.evidence_url ?? "", i.note ?? ""]),
  ]);
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "private, no-store",
    "content-disposition": 'attachment; filename="flameph-promotion-checklist.csv"' } });
}
