import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { CopyToStorefront } from "@/components/real-estate/CopyToStorefront";
import { MapilesLinkBox } from "@/components/real-estate/MapilesLinkBox";
import { SentNotice } from "@/components/real-estate/SentNotice";
import { StorefrontTips } from "@/components/real-estate/StorefrontTips";
import { MyRoleNotes } from "@/components/real-estate/PartnerRoleNotes";
import { getAgreement, isAccreditedSeller, partnerRoleOf } from "@/lib/property-referral-server";
import { requireUser } from "@/lib/auth";
import { mediaUrl } from "@/lib/content";
import { mapilesFor, mapilesLink } from "@/lib/mapiles-link";
import { agentCode } from "@/lib/real-estate-roles";
import { PROPERTIES_PATH, PROPERTY_PROBLEMS, copyAllowed, matches, pageOf, placeText, readFilter, priceText, propertyPath, type Property } from "@/lib/properties";
import { goHref } from "@/lib/ecosystem";
import { readStorefront } from "@/lib/mapiles-storefront-server";
import { ListPager } from "@/components/real-estate/ListPager";
import { SubmitButton } from "@/components/SubmitButton";
import { getPartner, liveProperties } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";
import { forgetMine, sendMapilesProperty, switchStorefront } from "./actions";

export const metadata = { title: "Mapiles properties on my storefront", robots: { index: false } };
export const maxDuration = 60; // up to ten mapiles.ai properties

const STATE: Record<string, string> = { draft: "Waiting for our check", live: "On the website", closed: "No longer available", hidden: "Hidden" };
type Mine = Pick<Property, "id" | "code" | "title" | "status" | "photos">;

const Photo = ({ path }: { path?: string }) => path
  // eslint-disable-next-line @next/next/no-img-element
  ? <img src={mediaUrl(path)!} alt="" loading="lazy" className="h-20 w-24 shrink-0 rounded-lg object-cover" />
  : <span className="grid h-20 w-24 shrink-0 place-items-center rounded-lg bg-bg-soft text-sm text-muted">No photo</span>;

/** For admins and accredited Mapiles sales members: Mapiles properties, their own first, on their MarketplacePH storefront. */
export default async function MapilesProperties({ searchParams }: { searchParams: Promise<{ err?: string; link?: string; store?: string; q?: string; page?: string; live?: string; waiting?: string; no?: string }> }) {
  const [{ user }, sp] = await Promise.all([requireUser("/account/mapiles-properties"), searchParams]);
  const db = createAdminClient();
  const allowed = db ? await isAccreditedSeller(db, user.id) : false;
  if (!db || !allowed) {
    const role = db ? await partnerRoleOf(db, user.id) : null;
    return (
      <div className="max-w-3xl space-y-4">
        <h1 className="text-3xl font-extrabold text-primary">Mapiles properties on my storefront</h1>
        {role
          ? <EmptyState title="This tool is for accredited Mapiles sales members." text="You are a FLAME PH affiliate marketer, so you share properties with your own link instead. If you signed an accreditation agreement with Mapiles Realty, apply for accreditation and we will check it." cta={{ href: "/account/referrals", label: "Open my links" }} />
          : <EmptyState title="This tool is for accredited Mapiles sales members." text="Apply for accreditation as a Marketing Associate or Sales Manager first. Once our team approves you, Mapiles properties go to your own MarketplacePH storefront with nothing to type again. Already approved? Log in with the account you used when you applied." cta={{ href: "/real-estate-for-msmes/referral-partner", label: "Apply for accreditation" }} />}
        <p><Link href={PROPERTIES_PATH} className="inline-flex min-h-11 items-center font-bold text-primary underline">See the properties and ask about one</Link></p>
      </div>
    );
  }
  const [partner, live, { data }, role, agreement, set] = await Promise.all([
    getPartner(), liveProperties(),
    db.from("property_listings").select("id, code, title, status, photos").eq("created_by", user.id).neq("status", "live").order("created_at", { ascending: false }).limit(50),
    partnerRoleOf(db, user.id), getAgreement(db), readStorefront(db, user.id),
  ]);
  const { on, only, chosen } = set, all = live.length.toLocaleString("en-PH");
  const f = readFilter({ q: sp.q }), { items, at, pages } = pageOf(live.filter((p) => matches(p, f)), sp.page, 12);
  const own = set.mine.flatMap((c) => live.find((p) => p.code === c) ?? []), sent = (data ?? []) as Mine[];
  const err = sp.err ? PROPERTY_PROBLEMS[sp.err] ?? PROPERTY_PROBLEMS.failed : null;
  const store = goHref("marketplaceph", "/sell/mapiles", "Open my storefront", "/account/mapiles-properties");
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold text-primary">Mapiles properties on my storefront</h1>
        <p className="mt-2 text-muted">For admins and accredited Mapiles sales members. Your name, the licensed broker and all property details come from flameph.org, so there is nothing to type again. You can change your store and your listings there any time.</p>
        <Link href="/account/referrals" className="inline-flex min-h-11 items-center font-bold text-primary underline">My partner links and people I referred</Link>
      </div>
      {(sp.store === "on" || sp.store === "off") && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">{sp.store === "on" ? "Saved. Your storefront follows within about 10 minutes." : "Turned off. They leave your storefront within about 10 minutes."}</p>}
      {err && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">{err}</p>}
      <section id="storefront" aria-labelledby="storefront-title" className={`card scroll-mt-24 border-2 p-4 sm:p-5 ${on ? "border-ok/40" : "border-primary/30"}`} data-storefront={on ? (only ? "mine" : "on") : "off"}>
        <h2 id="storefront-title" className="text-xl font-extrabold text-primary">All Mapiles properties on my MarketplacePH storefront</h2>
        <p className="mt-1">{on ? <><b className="text-ok">On.</b> Your storefront shows {only ? `your own ${own.length.toLocaleString("en-PH")}` : `all ${all}`} properties.{!chosen && " Open it once and your store is made and filled in for you."}</> : <>One button puts all {all} properties on your storefront. If you have no store yet, it is made for you.</>} New ones, new prices and sold ones follow flameph.org by themselves. Each one opens with your own link.</p>
        <form action={switchStorefront} className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {on && <Link href={store} prefetch={false} className="btn btn-primary min-h-12">Open my storefront</Link>}
          {(!on || only) && <SubmitButton name="switch" value="on" className={`btn min-h-12 ${on ? "btn-outline" : "btn-primary"}`}>{on ? `Show all ${all}` : "Show them on my storefront"}</SubmitButton>}
          {own.length > 0 && !(on && only) && <SubmitButton name="switch" value="mine" className="btn btn-outline min-h-12">Show only my own ({own.length})</SubmitButton>}
          {on && <SubmitButton name="switch" value="off" className="btn btn-outline min-h-12">Take them off my storefront</SubmitButton>}
        </form>
      </section>

      <section id="mine" aria-labelledby="mine-title" className="scroll-mt-24 space-y-3">
        <h2 id="mine-title" className="text-2xl font-extrabold text-primary">My own Mapiles listings</h2>
        <SentNotice live={sp.live} waiting={sp.waiting} no={sp.no} />
        {copyAllowed(partner)
          ? <MapilesLinkBox action={sendMapilesProperty} title="Add my own Mapiles listings" link={mapilesLink(sp.link) ? mapilesFor(mapilesLink(sp.link)!, agentCode(sp.link)) : undefined} after="One property goes straight on to your storefront. Your own listings show first there.">
              <SubmitButton pendingText="Getting the details…" className="btn btn-primary min-h-12">Add to my storefront</SubmitButton>
            </MapilesLinkBox>
          : <p className="card p-4">Adding from mapiles.ai opens here once Mapiles Realty confirms its permission. You can already use the properties below.</p>}
        {own.length > 0 && (
          <ul className="space-y-3" data-own={own.length}>{own.map((p) => (
            <li key={p.code} className="card p-3">
              <div className="flex gap-3"><Photo path={p.photos[0]} /><div className="min-w-0"><p className="text-sm text-muted">{p.code} · <b>On the website</b></p><Link href={propertyPath(p.code)} className="font-bold underline [overflow-wrap:anywhere]">{p.title}</Link><p className="text-sm text-muted">{priceText(p)} · {placeText(p)}</p></div></div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2"><CopyToStorefront code={p.code} from="/account/mapiles-properties" />
                <form action={forgetMine}><input type="hidden" name="code" value={p.code} /><SubmitButton className="btn btn-ghost min-h-12 w-full">Not my listing</SubmitButton></form></div>
            </li>
          ))}</ul>
        )}
        {sent.length > 0 && (
          <div><h3 className="font-bold">Not on the website yet, or no longer there</h3>
            <ul className="mt-2 space-y-3">{sent.map((p) => (
              <li key={p.id} className="card flex gap-3 p-3"><Photo path={p.photos[0]} /><div className="min-w-0"><p className="text-sm text-muted">{p.code} · <b>{STATE[p.status]}</b></p><p className="font-bold [overflow-wrap:anywhere]">{p.title}</p></div></li>
            ))}</ul></div>
        )}
      </section>

      <StorefrontTips />
      {role && <MyRoleNotes role={role} agreement={agreement} />}

      <section aria-labelledby="live" className="scroll-mt-24"><h2 id="live" className="text-2xl font-extrabold text-primary">Choose one property</h2><p className="mt-1 text-muted">Press the button and MarketplacePH adds it to your store by itself. It becomes your own listing that you can change there. It does not update by itself.</p>
        {live.length === 0 ? <p className="card mt-3 p-4 text-muted">No properties are on the website yet. They show here as soon as our team posts them.</p> : (
          <><form className="mt-3 flex gap-2" action="/account/mapiles-properties#live"><label className="min-w-0 flex-1"><span className="sr-only">Town, project or developer</span><input name="q" type="search" maxLength={80} defaultValue={f.q} placeholder="Town, project or developer" className="input min-h-12 w-full text-base" /></label><button className="btn btn-outline min-h-12">Search</button></form>
          <ul className="mt-3 space-y-3" data-live-properties={live.length}>{items.map((p) => (
            <li key={p.id} className="card p-3">
              <div className="flex gap-3"><Photo path={p.photos[0]} />
                <div className="min-w-0"><p className="text-sm text-muted">{p.code}</p>
                  <Link href={propertyPath(p.code)} className="font-bold underline [overflow-wrap:anywhere]">{p.title}</Link>
                  <p className="text-sm text-muted">{priceText(p)} · {placeText(p)}</p></div></div>
              <div className="mt-3"><CopyToStorefront code={p.code} from="/account/mapiles-properties" /></div>
            </li>
          ))}</ul>
          {items.length === 0 && <p className="card mt-3 p-4 text-muted">Nothing matches that.</p>}
          <ListPager at={at} pages={pages} href={(n) => `/account/mapiles-properties?${new URLSearchParams({ ...(f.q ? { q: f.q } : {}), page: String(n) })}#live`} /></>
        )}
      </section>
    </div>
  );
}
