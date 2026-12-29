import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { mediaUrl } from "@/lib/content";
import { CHECK_DAYS, PROPERTY_COLS, PROPERTY_STATUS, dayText, manilaToday, needsCheck, partnerReady, placeText, priceText, readPartner, type Property, type PropertyStatus } from "@/lib/properties";
import { ListPager } from "@/components/real-estate/ListPager";
import { NO_DEVELOPER } from "@/lib/mapiles-sync";
import { readAutoRow, waitingDevelopers } from "@/lib/mapiles-sync-server";
import { PARTNER_KEY } from "@/lib/properties-server";
import { MapilesAuto } from "./MapilesAuto";
import { markPropertyChecked } from "./actions";
import { Notice } from "./Notice";

export const maxDuration = 60; // one step of the update from mapiles.ai

const BASE = "/admin/real-estate/listings", SIZE = 50;
const TABS: [PropertyStatus, string][] = [["draft", "Waiting"], ["live", "On the website"], ["closed", "No longer available"], ["hidden", "Hidden"]];

export default async function AdminProperties({ searchParams }: { searchParams: Promise<{ done?: string; err?: string; show?: string; page?: string; auto?: string }> }) {
  const { db } = await adminContext(["super_admin", "admin"]);
  const sp = await searchParams, counts = await Promise.all(TABS.map(async ([k]) => { const r = await db.from("property_listings").select("id", { count: "exact", head: true }).eq("status", k); return r.error ? null : r.count ?? 0; }));
  const error = counts.some((c) => c === null);
  // Without a choice: what waits for the team, else what is on the website.
  const show = TABS.find(([k]) => k === sp.show)?.[0] ?? (counts[0] || !counts[1] ? "draft" : "live");
  const total = counts[TABS.findIndex(([k]) => k === show)] ?? 0, pages = Math.max(1, Math.ceil(total / SIZE)), at = Math.min(pages, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const { auto } = await readAutoRow(db);
  const [{ data }, developers, { data: setting }] = await Promise.all([
    db.from("property_listings").select(PROPERTY_COLS).eq("status", show).order("created_at", { ascending: false }).order("code").range((at - 1) * SIZE, at * SIZE - 1),
    error ? [] : waitingDevelopers(db, auto.developers),
    db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle(),
  ]);
  const rows = (data ?? []) as unknown as Property[];
  const partner = readPartner(setting?.value);
  const today = manilaToday();
  const ready = partnerReady(partner, today);
  const soon = ready && Date.parse(partner.valid_until) - Date.parse(today) <= 30 * 864e5;
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin/real-estate" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">Real Estate overview</Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-extrabold text-primary">Properties on the website</h1>
          {!error && <Link href={`${BASE}/new`} className="btn btn-outline min-h-12 w-full sm:w-auto">Add one by hand</Link>}
        </div>
      </div>
      <Notice done={sp.done} err={sp.err} />
      {error ? (
        <p className="card p-5">Properties open after the next database update. Nothing is wrong.</p>
      ) : (
        <>
          {ready && <MapilesAuto auto={auto} partner={partner} developers={developers} start={sp.auto === "start" && auto.on} />}
          <section className={`card p-4 ${ready ? "" : "bg-warn-soft"}`} data-partner-state={ready ? "ready" : "missing"}>
            <h2 className="font-bold">{ready ? "Broker details" : partner.valid_until && partner.valid_until < today ? "Broker details have expired" : "First: fill in the broker details"}</h2>
            <p className="mt-1 text-[15px]">{ready
              ? `${partner.broker_name}, PRC ${partner.prc_no}. Valid until ${dayText(partner.valid_until)}.${soon ? " This ends soon. Ask Mapiles for the renewed details." : ""}`
              : "No property shows on the website until Mapiles confirms the broker's name and license number."}</p>
            {ready && !partner.business_id && <p className="mt-1 text-[15px] font-semibold">No Mapiles business page is chosen yet, so questions go to the property form and not to chat.</p>}
            <Link href={`${BASE}/partner`} className="inline-flex min-h-11 items-center font-bold text-primary underline">{ready ? "Change broker details" : "Fill in broker details"}</Link>
          </section>
          <nav aria-label="Which properties" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" id="list" data-tabs>{TABS.map(([k, label], i) => <Link key={k} href={`${BASE}?show=${k}#list`} aria-current={k === show ? "page" : undefined} className={`btn min-h-12 ${k === show ? "btn-primary" : "btn-outline"}`}>{label} ({(counts[i] ?? 0).toLocaleString("en-PH")})</Link>)}</nav>
          {rows.length === 0 && <p className="card p-5 text-muted">{show === "draft" ? "Nothing waits for you." : "Nothing here yet."}</p>}
          <ul className="grid gap-3 xl:grid-cols-2">
            {rows.map((p) => {
              const late = p.status === "live" && needsCheck(p.checked_on, today);
              return (
                <li key={p.id} className="card flex gap-3 p-3" data-row={p.code}>
                  {p.photos[0]
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={mediaUrl(p.photos[0])!} alt="" className="h-24 w-28 shrink-0 rounded-lg object-cover" />
                    : <span className="grid h-24 w-28 shrink-0 place-items-center rounded-lg bg-bg-soft text-sm text-muted">No photo</span>}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-muted">{p.code} · <b className={p.status === "live" ? "text-ok" : ""}>{PROPERTY_STATUS[p.status]}</b></p>
                    <p className="font-bold leading-snug [overflow-wrap:anywhere]">{p.title}</p>
                    <p className="text-sm text-muted">{priceText(p)} · {placeText(p)}</p>
                    {p.status === "draft" && p.facts?.source && <p className="mt-1 text-sm font-semibold text-warn">{p.facts.presell && !auto.developers.includes(p.facts.developer || NO_DEVELOPER) ? `Pre-selling by ${p.facts.developer || "an unnamed developer"}. Waits for its License to Sell.` : "From mapiles.ai. Open it to see what to check."}</p>}
                    {late && <p className="mt-1 text-sm font-semibold text-danger">Not checked in the last {CHECK_DAYS} days. Share is off until it is checked.</p>}
                    <div className="flex flex-wrap items-center gap-x-4">
                      <Link href={`${BASE}/${p.id}`} className="inline-flex min-h-11 items-center font-bold text-primary underline" aria-label={`Open ${p.title}`}>Open</Link>
                      {p.status === "live" && <form action={markPropertyChecked}><input type="hidden" name="id" value={p.id} /><button className="min-h-11 font-bold text-primary underline">Checked today, still right</button></form>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <ListPager at={at} pages={pages} href={(n) => `${BASE}?show=${show}&page=${n}#list`} />
        </>
      )}
    </div>
  );
}
