import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { sponsorFlags } from "@/lib/sponsor-flags";
import { SPONSOR_TIERS } from "@/lib/sponsors";
import { PROMO_CHANNELS, PROMO_GROUPS, PROMO_STATUS, PROMO_STATUSES, promoChannelLabel, promoError, promoGroup, promoNext, windowLabel, ymdLabel,
  type PromoItem, type PromoStatus } from "@/lib/promotion";
import { addPromo, approvePromo, planPromo, setPromoStatus, syncPromo } from "./actions";

export const metadata = { title: "Promotion checklist", robots: { index: false } };

// Admin > Sponsors > Promotion checklist (Workshop Pilot Phase 8, 0052): every promised sponsor and ad deliverable on
// the four websites (FLAMEPH.org, MarketplacePH.com, NegosyoDepot.com, ManagersPizza.com), FLAME PH Facebook, Negosyo TV
// on YouTube and other official channels, with its deliverable owner, date and evidence link. Promised, Scheduled and
// Delivered are always shown apart. The website never posts anything: a person posts by hand after an admin approves.

const DONE: Record<string, string> = {
  synced: "Brought in the promised items from confirmed sponsors' accepted offers.", added: "Item added as Promised.", planned: "Plan saved.",
  approved: "Content approved. Nothing was posted: the deliverable owner posts it by hand.", unapproved: "Approval removed.",
  scheduled: "Marked Scheduled.", delivered: "Marked Delivered with its evidence link.", promised: "Taken off the schedule (back to Promised).", cancelled: "Cancelled. The reason is saved.",
};
type Target = { id: string; business_name: string; tier?: string; event_title?: string | null; headline?: string; kind?: string };

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; group?: string; done?: string; err?: string; n?: string }> }) {
  const sp = await searchParams;
  const ctx = await adminContext(["super_admin", "admin", "chapter_leader"]);
  const status = (PROMO_STATUSES as string[]).includes(sp.status ?? "") ? (sp.status as PromoStatus) : null;
  const group = PROMO_GROUPS.find((g) => g.key === sp.group) ?? null;
  const [{ data, error }, apps, camps] = await Promise.all([
    ctx.supabase.rpc("promo_list", { p_status: status, p_channel: null }),
    ctx.isAdmin ? ctx.supabase.rpc("sponsor_coordinator_list", { p_status: "confirmed" }) : Promise.resolve({ data: [] }),
    ctx.isAdmin ? ctx.supabase.rpc("campaign_admin_list", { p_status: "approved" }) : Promise.resolve({ data: [] }),
  ]);
  const all = ((data ?? []) as PromoItem[]);
  const items = group ? all.filter((i) => (group.channels as readonly string[]).includes(i.channel)) : all;
  const flags = sponsorFlags((await getSettings()).sponsor_pilot);
  const qs = (o: Record<string, string | null>) => { const p = new URLSearchParams(); Object.entries({ status: status, group: group?.key ?? null, ...o }).forEach(([k, v]) => v && p.set(k, v)); const t = p.toString(); return `/admin/sponsors/promotion${t ? `?${t}` : ""}`; };
  const here = qs({});
  const targets = [
    ...((apps.data ?? []) as Target[]).map((a) => ({ value: `app:${a.id}`, label: `Sponsor: ${a.business_name}${a.event_title ? ` · ${a.event_title}` : ""} (${SPONSOR_TIERS[a.tier as keyof typeof SPONSOR_TIERS]?.label ?? a.tier})` })),
    ...((camps.data ?? []) as Target[]).filter((c) => c.kind === "paid_ad").map((c) => ({ value: `campaign:${c.id}`, label: `Advertisement: ${c.business_name} · ${c.headline}` })),
  ];
  return (
    <div className="space-y-4">
      <p><Link href="/admin/sponsors" className="font-semibold text-primary underline">← Sponsors</Link></p>
      <h1 className="text-2xl font-extrabold text-primary">Promotion checklist</h1>
      <p className="max-w-3xl text-muted">Every promotion promised to a sponsor or advertiser, on FLAMEPH.org, MarketplacePH.com, NegosyoDepot.com, ManagersPizza.com, FLAME PH Facebook, Negosyo TV on YouTube and other official channels. <strong>This website never posts anything.</strong> An admin approves the content, the deliverable owner posts it by hand, then adds the link to the live post as evidence.</p>
      {sp.done && DONE[sp.done] && <Notice tone="ok">{DONE[sp.done]}{sp.done === "synced" ? ` New items: ${Number(sp.n) || 0}.` : ""}</Notice>}
      {sp.err && <Notice tone="danger">{promoError(sp.err)}</Notice>}
      {error && <Notice tone="danger">Could not load the checklist. If database change 0052 is not applied yet, this page stays empty.</Notice>}
      <div className="flex flex-wrap gap-2">
        <form action={syncPromo}><input type="hidden" name="back" value={here} /><button className="btn btn-primary btn-sm min-h-11">Bring in promised items from confirmed offers</button></form>
        <a href="/admin/sponsors/promotion/export" download className="btn btn-outline btn-sm min-h-11">Download checklist CSV</a>
        <a href="/api/sponsors/feed" className="btn btn-outline btn-sm min-h-11" target="_blank" rel="noopener">Ecosystem feed {flags.public_feed ? "(on)" : "(switch off: empty)"}</a>
        {ctx.isAdmin && <Link href="/admin/sponsors/reports" className="btn btn-outline btn-sm min-h-11">Views, clicks and scans</Link>}
      </div>
      <p className="text-sm text-muted">Ecosystem feed: approved cards for the other FLAME PH websites and the social media team, public fields only (<a className="underline" href="/api/sponsors/feed?format=csv">CSV</a>). An admin shares each card by hand on its campaign page; any change to the card takes it out until it is shared again.</p>

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        <Link href={qs({ status: null })} aria-current={!status ? "page" : undefined} className={`chip min-h-11 ${!status ? "bg-primary text-primary-fg" : ""}`}>All</Link>
        {PROMO_STATUSES.map((k) => <Link key={k} href={qs({ status: k })} aria-current={status === k ? "page" : undefined} className={`chip min-h-11 ${status === k ? "bg-primary text-primary-fg" : ""}`}>{PROMO_STATUS[k].label}</Link>)}
      </nav>
      <nav aria-label="Filter by website or channel" className="flex flex-wrap gap-2">
        <Link href={qs({ group: null })} aria-current={!group ? "page" : undefined} className={`chip min-h-11 ${!group ? "bg-primary text-primary-fg" : ""}`}>Every channel</Link>
        {PROMO_GROUPS.map((g) => <Link key={g.key} href={qs({ group: g.key })} aria-current={group?.key === g.key ? "page" : undefined} className={`chip min-h-11 ${group?.key === g.key ? "bg-primary text-primary-fg" : ""}`}>{g.label}</Link>)}
      </nav>

      {(status ? [status] : (["promised", "scheduled", "delivered", "cancelled"] as PromoStatus[])).map((st) => {
        const list = items.filter((i) => i.status === st);
        if (st === "cancelled" && !status && list.length === 0) return null;
        return (
          <section key={st} aria-labelledby={`h-${st}`} className="space-y-3">
            <h2 id={`h-${st}`} className="text-xl font-extrabold">{PROMO_STATUS[st].label} <span className="text-base font-semibold text-muted">({list.length})</span></h2>
            <p className="text-sm text-muted">{PROMO_STATUS[st].text}</p>
            {list.length === 0 ? <p className="card p-4 text-muted">Nothing here.</p> : (
              <ul className="grid gap-3">{list.map((i) => <Item key={i.id} i={i} isAdmin={ctx.isAdmin} back={here} />)}</ul>
            )}
          </section>
        );
      })}

      {ctx.isAdmin && (
        <form id="add" action={addPromo} className="card scroll-mt-24 space-y-3 p-5">
          <input type="hidden" name="back" value={here} />
          <h2 className="text-lg font-extrabold">Add an item by hand</h2>
          <p className="text-sm text-muted">For something agreed outside the offer form, or a paid advertiser&apos;s item. Sponsors&apos; offer items come in with the button above, so they are never typed twice.</p>
          {targets.length === 0 ? <p className="text-sm text-muted">No confirmed sponsors or approved advertisements yet.</p> : (
            <>
              <label className="block"><span className="font-semibold">For</span>
                <select name="target" required className="input mt-1 w-full">{targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block"><span className="font-semibold">Website or channel</span>
                  <select name="channel" required className="input mt-1 w-full">{PROMO_CHANNELS.map((c) => <option key={c} value={c}>{promoChannelLabel(c)}</option>)}</select></label>
                <label className="block"><span className="font-semibold">Channel name (only for Other)</span><input name="channel_name" maxLength={60} className="input mt-1 w-full" placeholder="FLAME PH TikTok" /></label>
              </div>
              <label className="block"><span className="font-semibold">What exactly</span><input name="what" required minLength={2} maxLength={200} className="input mt-1 w-full" placeholder="1 Facebook post with the sponsor's photo and link" /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block"><span className="font-semibold">From (optional)</span><input type="date" name="starts" className="input mt-1 w-full" /></label>
                <label className="block"><span className="font-semibold">Until (optional)</span><input type="date" name="ends" className="input mt-1 w-full" /></label>
              </div>
              <button className="btn btn-primary">Add as Promised</button>
            </>
          )}
        </form>
      )}
    </div>
  );
}

function Item({ i, isAdmin, back }: { i: PromoItem; isAdmin: boolean; back: string }) {
  const g = promoGroup(i.channel);
  const open = i.status === "promised" || i.status === "scheduled";
  const next = promoNext(i);
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  return (
    <li id={`i-${i.id}`} className="card min-w-0 scroll-mt-24 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-extrabold uppercase tracking-wide text-flame-strong">{g.label}</p>
          <p className="font-bold [overflow-wrap:anywhere]">{promoChannelLabel(i.channel, i.channel_name)}: {i.what}</p>
          <p className="text-sm text-muted">{i.business_name} · {i.kind === "paid_ad" ? "Advertisement" : `Workshop Sponsor${i.tier ? ` (${SPONSOR_TIERS[i.tier as keyof typeof SPONSOR_TIERS]?.label ?? i.tier})` : ""}`}
            {i.event_title ? ` · ${i.event_title}` : ""}{windowLabel(i.window_starts, i.window_ends) ? ` · agreed ${windowLabel(i.window_starts, i.window_ends)}` : ""}{i.source === "manual" ? " · added by hand" : ""}</p>
        </div>
        <span className={`chip h-fit ${i.status === "delivered" ? "bg-ok-soft" : i.status === "scheduled" ? "bg-warn-soft" : ""}`}>{PROMO_STATUS[i.status]?.label ?? i.status}</span>
      </div>
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div><dt className="font-semibold">Deliverable owner</dt><dd>{i.owner_name ?? "–"}</dd></div>
        <div><dt className="font-semibold">Date</dt><dd>{i.status === "delivered" ? ymdLabel(i.delivered_on) : ymdLabel(i.scheduled_for) || "–"}</dd></div>
        <div><dt className="font-semibold">Content approval</dt><dd>{i.content_approved_at ? "Approved" : "Not yet"}</dd></div>
        <div><dt className="font-semibold">Evidence</dt><dd>{i.evidence_url ? <a href={i.evidence_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-primary underline [overflow-wrap:anywhere]">Open the live post<span className="sr-only"> (opens in a new tab)</span></a> : "–"}</dd></div>
      </dl>
      {i.note && <p className="mt-1 text-sm"><span className="font-semibold">Note:</span> {i.note}</p>}
      {next && <p className="mt-1 text-sm font-semibold text-flame-strong">Next: {next}</p>}
      {open && (
        <details className="mt-3">
          <summary className="cursor-pointer font-semibold text-primary">Update</summary>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <form action={planPromo} className="space-y-2 rounded-xl bg-bg-soft p-3">
              <input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} />
              <p className="font-semibold">Plan</p>
              <label className="block text-sm">Deliverable owner (the person who posts it)<input name="owner_name" defaultValue={i.owner_name ?? ""} maxLength={80} className="input mt-1 w-full" /></label>
              <label className="block text-sm">Date<input type="date" name="scheduled_for" defaultValue={i.scheduled_for ?? ""} className="input mt-1 w-full" /></label>
              <label className="block text-sm">Note (optional)<input name="note" maxLength={1000} className="input mt-1 w-full" /></label>
              <button className="btn btn-outline btn-sm min-h-11">Save plan</button>
            </form>
            <div className="space-y-3">
              {i.status === "promised" && isAdmin && (
                <form action={approvePromo} className="rounded-xl bg-bg-soft p-3">
                  <input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="on" value={i.content_approved_at ? "0" : "1"} />
                  <p className="text-sm">{i.content_approved_at ? "The content is approved." : "Check the post, picture and link against the accepted offer and the approved card. Approving never posts anything."}</p>
                  <button className="btn btn-outline btn-sm mt-2 min-h-11">{i.content_approved_at ? "Remove approval" : "Approve the content"}</button>
                </form>
              )}
              {i.status === "promised" && (
                <form action={setPromoStatus} className="rounded-xl bg-bg-soft p-3">
                  <input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="to" value="scheduled" />
                  <p className="text-sm">Needs a deliverable owner, a date and the admin&apos;s approval.</p>
                  <button className="btn btn-primary btn-sm mt-2 min-h-11">Mark Scheduled</button>
                </form>
              )}
              {i.status === "scheduled" && (
                <form action={setPromoStatus} className="space-y-2 rounded-xl bg-bg-soft p-3">
                  <input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="to" value="delivered" />
                  <p className="font-semibold">Delivered</p>
                  <label className="block text-sm">Evidence link (the live post, page or video)<input type="url" name="evidence_url" required pattern="https://.+" placeholder="https://www.facebook.com/…" maxLength={500} className="input mt-1 w-full" /></label>
                  <label className="block text-sm">Date it went live<input type="date" name="delivered_on" required max={today} defaultValue={i.scheduled_for && i.scheduled_for <= today ? i.scheduled_for : today} className="input mt-1 w-full" /></label>
                  <button className="btn btn-primary btn-sm min-h-11">Mark Delivered</button>
                </form>
              )}
              {i.status === "scheduled" && (
                <form action={setPromoStatus}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="to" value="promised" />
                  <button className="btn btn-outline btn-sm min-h-11">Take off the schedule</button></form>
              )}
              {isAdmin && (
                <form action={setPromoStatus} className="space-y-2 rounded-xl bg-bg-soft p-3">
                  <input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="to" value="cancelled" />
                  <label className="block text-sm">Reason for cancelling<input name="note" required maxLength={1000} className="input mt-1 w-full" /></label>
                  <button className="btn btn-outline btn-sm min-h-11">Cancel this item</button>
                </form>
              )}
            </div>
          </div>
        </details>
      )}
    </li>
  );
}
