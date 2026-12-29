import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { CopyToStorefront } from "@/components/real-estate/CopyToStorefront";
import { MapilesLinkBox } from "@/components/real-estate/MapilesLinkBox";
import { MyRoleNotes } from "@/components/real-estate/PartnerRoleNotes";
import { getAgreement, partnerRoleOf } from "@/lib/property-referral-server";
import { requireUser } from "@/lib/auth";
import { mediaUrl } from "@/lib/content";
import { mapilesFor, mapilesLink } from "@/lib/mapiles-link";
import { agentCode } from "@/lib/real-estate-roles";
import { PROPERTY_CODE, PROPERTY_PROBLEMS, copyAllowed, matches, pageOf, placeText, readFilter, priceText, propertyPath, type Property } from "@/lib/properties";
import { goHref } from "@/lib/ecosystem";
import { storefrontOn } from "@/lib/mapiles-storefront-server";
import { ListPager } from "@/components/real-estate/ListPager";
import { SubmitButton } from "@/components/SubmitButton";
import { getPartner, isPropertyPartner, liveProperties } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";
import { sendMapilesProperty, switchStorefront } from "./actions";

export const metadata = { title: "Mapiles properties for partners", robots: { index: false } };
export const maxDuration = 60; // copying one mapiles.ai property with its photos

const STATE: Record<string, string> = { draft: "Waiting for our check", live: "On the website", closed: "No longer available", hidden: "Hidden" };
type Mine = Pick<Property, "id" | "code" | "title" | "status" | "photos">;

const Photo = ({ path }: { path?: string }) => path
  // eslint-disable-next-line @next/next/no-img-element
  ? <img src={mediaUrl(path)!} alt="" loading="lazy" className="h-20 w-24 shrink-0 rounded-lg object-cover" />
  : <span className="grid h-20 w-24 shrink-0 place-items-center rounded-lg bg-bg-soft text-sm text-muted">No photo</span>;

/** For approved Mapiles partners: copy a mapiles.ai property to flameph.org, and a property on flameph.org to their own MarketplacePH storefront. */
export default async function MapilesProperties({ searchParams }: { searchParams: Promise<{ done?: string; err?: string; link?: string; store?: string; q?: string; page?: string }> }) {
  const [{ user }, sp] = await Promise.all([requireUser("/account/mapiles-properties"), searchParams]);
  const db = createAdminClient();
  const allowed = db ? await isPropertyPartner(db, user.id) : false;
  if (!db || !allowed) {
    return (
      <div className="max-w-3xl space-y-4">
        <h1 className="text-3xl font-extrabold text-primary">Mapiles properties for partners</h1>
        <EmptyState title="This page is for approved Mapiles partners." text="Apply as a referral partner first. Once you are approved, you can copy Mapiles properties here and to your own MarketplacePH storefront. Already approved? Log in with the account you used when you applied." cta={{ href: "/real-estate-for-msmes/referral-partner", label: "Apply as a referral partner" }} />
      </div>
    );
  }
  const [partner, live, { data }, role, agreement, on] = await Promise.all([
    getPartner(), liveProperties(),
    db.from("property_listings").select("id, code, title, status, photos").eq("created_by", user.id).order("created_at", { ascending: false }).limit(50),
    partnerRoleOf(db, user.id), getAgreement(db), storefrontOn(db, user.id),
  ]);
  const f = readFilter({ q: sp.q }), { items, at, pages } = pageOf(live.filter((p) => matches(p, f)), sp.page, 12);
  const mine = ((data ?? []) as Mine[]).filter((p) => p.status !== "live");
  const err = sp.err === "twice" ? "That property was already copied. If it is not in the list below yet, it is waiting for our check." : sp.err ? PROPERTY_PROBLEMS[sp.err] ?? PROPERTY_PROBLEMS.failed : null;
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold text-primary">Mapiles properties for partners</h1>
        <p className="mt-2 text-muted">Show the Mapiles properties of flameph.org on your own MarketplacePH storefront. No retyping, and they update by themselves.</p>
        <Link href="/account/referrals" className="inline-flex min-h-11 items-center font-bold text-primary underline">My partner links and people I referred</Link>
      </div>
      {(sp.store === "on" || sp.store === "off") && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">{sp.store === "on" ? "Turned on. Your storefront shows them within about 10 minutes." : "Turned off. They leave your storefront within about 10 minutes."}</p>}
      <section id="storefront" aria-labelledby="storefront-title" className={`card scroll-mt-24 border-2 p-4 sm:p-5 ${on ? "border-ok/40" : "border-primary/30"}`} data-storefront={on ? "on" : "off"}>
        <h2 id="storefront-title" className="text-xl font-extrabold text-primary">All Mapiles properties on my MarketplacePH storefront</h2>
        <p className="mt-1">{on ? <><b className="text-ok">On.</b> Your storefront shows all {live.length.toLocaleString("en-PH")} properties.</> : <>One button puts all {live.length.toLocaleString("en-PH")} properties on your storefront.</>} New ones, new prices and sold ones follow flameph.org by themselves. Each one opens with your own partner link.</p>
        <form action={switchStorefront} className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <SubmitButton name="switch" value={on ? "off" : "on"} className={`btn min-h-12 ${on ? "btn-outline sm:order-2" : "btn-primary"}`}>{on ? "Take them off my storefront" : "Show them on my storefront"}</SubmitButton>
          {on && <Link href={goHref("marketplaceph", "/my/store", "See my storefront", "/account/mapiles-properties")} prefetch={false} className="btn btn-primary min-h-12">Open my storefront</Link>}
        </form>
        <p className="mt-3 text-[15px] text-muted">You need a free storefront on MarketplacePH. If you have none yet, <Link href={goHref("marketplaceph", "/my/store", "Set up my storefront", "/account/mapiles-properties")} prefetch={false} className="font-semibold text-primary underline">set it up here</Link> with your FLAME PH account.</p>
      </section>
      {err && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">{err}</p>}
      {sp.done && PROPERTY_CODE.test(sp.done) && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">Copied as {sp.done}. Our team checks it with Mapiles first, then it shows on the website and in the list below.</p>}
      {copyAllowed(partner)
        ? <MapilesLinkBox action={sendMapilesProperty} link={mapilesLink(sp.link) ? mapilesFor(mapilesLink(sp.link)!, agentCode(sp.link)) : undefined} after="Our team checks it before it shows on the website." />
        : <p className="card p-4">Copying from mapiles.ai opens here once Mapiles Realty confirms its permission. You can already copy the properties below.</p>}

      {mine.length > 0 && (
        <section aria-labelledby="mine"><h2 id="mine" className="text-xl font-extrabold text-primary">Properties you sent</h2>
          <ul className="mt-3 space-y-3">{mine.map((p) => (
            <li key={p.id} className="card flex gap-3 p-3"><Photo path={p.photos[0]} /><div className="min-w-0"><p className="text-sm text-muted">{p.code} · <b>{STATE[p.status]}</b></p><p className="font-bold [overflow-wrap:anywhere]">{p.title}</p></div></li>
          ))}</ul>
        </section>
      )}

      {role && <MyRoleNotes role={role} agreement={agreement} />}

      <section aria-labelledby="live" className="scroll-mt-24"><h2 id="live" className="text-xl font-extrabold text-primary">Or copy one property</h2><p className="mt-1 text-muted">This makes your own MarketplacePH listing that you can edit. It does not update by itself.</p>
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
