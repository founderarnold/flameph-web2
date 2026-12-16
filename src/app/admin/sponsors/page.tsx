import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { SPONSOR_STATUS, SPONSOR_TIERS, statusLabel, sponsorError } from "@/lib/sponsors";
import { pilotCity } from "@/lib/workshops";

export const metadata = { title: "Sponsors", robots: { index: false } };

// Admin > Sponsors (Workshop Pilot Phase 5): every sponsor application the signed-in coordinator may review.
// Admins see all; chapter leaders see only their own chapter's cities and events (the database decides).

type Row = { id: string; kind: string; status: string; tier: string; business_name: string; event_title: string | null; event_starts_at: string | null;
  city_code: string | null; needs_booth: boolean; contact_name: string; offer_version: number | null; offer_state: string | null; kiosk_label: string | null; created_at: string };

const FILTERS = ["", "applied", "under_review", "offer_sent", "confirmed", "delivered", "declined", "cancelled", "withdrawn"];
const day = (iso: string) => new Date(iso).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" });

function next(r: Row) {
  if (r.status === "applied") return "Start review";
  if (r.status === "under_review") return "Send an offer or decline";
  if (r.status === "offer_sent") return r.offer_state === "accepted" ? "Sponsor accepted: final approval" : r.offer_state === "declined" ? "Sponsor declined: send a new offer" : "Waiting for the sponsor";
  if (r.status === "confirmed") return "Mark delivered after the event";
  return "";
}

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; err?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const status = FILTERS.includes(sp.status ?? "") ? sp.status ?? "" : "";
  const { data, error } = await ctx.supabase.rpc("sponsor_coordinator_list", { p_status: status || null });
  const rows = (data ?? []) as Row[];
  const flags = sponsorFlags((await getSettings()).sponsor_pilot);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-primary">Sponsors</h1>
      <p className="max-w-3xl text-muted">Applications from Sponsor an Event. Coordinators review and send offers; an admin gives final team approval, which is when any kiosk is given. {ctx.isAdmin ? "You see all cities." : "You see your chapter's cities and events."}</p>
      {!flags.sponsor_onboarding && <Notice tone="info">Sponsor onboarding is OFF in Admin &gt; Settings, so nobody can apply right now. Existing applications stay here.</Notice>}
      {!flags.notices && <Notice tone="info">Sponsor notices are in TEST mode: sponsors are not messaged. When you press a button, a [TEST] copy goes to your own Inbox instead.</Notice>}
      {(error || sp.err) && <Notice tone="danger">{sponsorError(sp.err ?? "not_allowed")}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/sponsors/kiosks" className="btn btn-outline btn-sm">Kiosks per event</Link>
        {ctx.isAdmin && <Link href="/admin/sponsors/campaigns" className="btn btn-outline btn-sm">Campaigns (sponsor cards and ads)</Link>}
        <Link href="/admin/sponsors/promotion" className="btn btn-outline btn-sm">Promotion checklist</Link>
        {ctx.isAdmin && <Link href="/admin/sponsors/reports" className="btn btn-outline btn-sm">Views, clicks and scans</Link>}
      </div>
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => <Link key={f || "all"} href={f ? `/admin/sponsors?status=${f}` : "/admin/sponsors"} aria-current={status === f ? "page" : undefined} className={`chip ${status === f ? "bg-primary text-primary-fg" : ""}`}>{f ? statusLabel(f) : "All"}</Link>)}
      </nav>
      {rows.length === 0 ? <p className="card p-5 text-muted">No applications{status ? ` with status ${statusLabel(status)}` : ""}.</p> : (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id}><Link href={`/admin/sponsors/${r.id}`} className="card grid gap-2 p-4 hover:bg-bg-soft sm:grid-cols-[minmax(0,1fr)_auto]">
              <span className="min-w-0">
                <strong>{r.business_name}</strong> · {SPONSOR_TIERS[r.tier as keyof typeof SPONSOR_TIERS]?.label ?? r.tier}
                <span className="block text-sm text-muted">{r.event_title ? `${r.event_title}${r.event_starts_at ? `, ${day(r.event_starts_at)}` : ""}` : `Area: ${pilotCity(r.city_code)?.label ?? r.city_code ?? ""}`} · applied {day(r.created_at)}{r.kiosk_label ? ` · ${r.kiosk_label}` : r.needs_booth ? " · wants a kiosk" : ""}</span>
                {next(r) && <span className="mt-1 block text-sm font-semibold text-flame-strong">Next: {next(r)}</span>}
              </span>
              <span className={`chip h-fit ${SPONSOR_STATUS[r.status]?.tone === "ok" ? "bg-ok-soft" : SPONSOR_STATUS[r.status]?.tone === "warn" ? "bg-warn-soft" : ""}`}>{statusLabel(r.status)}{r.offer_version ? ` · v${r.offer_version}` : ""}</span>
            </Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
