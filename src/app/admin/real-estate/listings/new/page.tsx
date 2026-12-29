import Link from "next/link";
import { MapilesLinkBox } from "@/components/real-estate/MapilesLinkBox";
import { adminContext } from "@/lib/admin/guard";
import { mapilesFor, mapilesLink } from "@/lib/mapiles-link";
import { agentCode } from "@/lib/real-estate-roles";
import { copyAllowed, readPartner } from "@/lib/properties";
import { SentNotice } from "@/components/real-estate/SentNotice";
import { StorefrontTips } from "@/components/real-estate/StorefrontTips";
import { SubmitButton } from "@/components/SubmitButton";
import { readAuto } from "@/lib/mapiles-sync";
import { AUTO_KEY } from "@/lib/mapiles-sync-server";
import { liveProperties } from "@/lib/properties-server";
import { PARTNER_KEY } from "@/lib/properties-server";
import { copyFromMapiles } from "../actions";
import { Notice } from "../Notice";
import { PropertyForm } from "../PropertyForm";

export const maxDuration = 60; // up to ten mapiles.ai properties, with photos when automatic posting is off

export default async function NewProperty({ searchParams }: { searchParams: Promise<{ err?: string; link?: string; live?: string; waiting?: string; no?: string }> }) {
  const { db } = await adminContext(["super_admin", "admin"]);
  const [sp, { data }, { data: row }, live] = await Promise.all([searchParams, db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle(), db.from("settings").select("value").eq("key", AUTO_KEY).maybeSingle(), liveProperties()]);
  const auto = readAuto(row?.value).on;
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/real-estate/listings" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">All properties</Link>
      <h1 className="text-3xl font-extrabold text-primary">Add a property</h1>
      <Notice {...sp} />
      <SentNotice {...sp} />
      <section className="card border-2 border-ok/40 p-4 sm:p-5" data-storefront-way>
        <h2 className="text-xl font-extrabold text-primary">Put properties on my MarketplacePH storefront</h2>
        <p className="mt-1">{auto ? <>Mapiles properties are posted here by themselves every day. {live.length.toLocaleString("en-PH")} are on the website now, so there is nothing to add one by one.</> : <>{live.length.toLocaleString("en-PH")} properties are on the website now.</>} Show all of them on your own storefront, or choose the ones you want. Your store and the broker details are filled in for you.</p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Link href="/account/mapiles-properties#storefront" className="btn btn-primary min-h-12">Show all on my storefront</Link>
          <Link href="/account/mapiles-properties#live" className="btn btn-outline min-h-12">Choose one property</Link>
        </div>
      </section>
      <MapilesLinkBox action={copyFromMapiles} title="Add from a mapiles.ai link" link={mapilesLink(sp.link) ? mapilesFor(mapilesLink(sp.link)!, agentCode(sp.link)) : undefined} ask={!copyAllowed(readPartner(data?.value))} after={auto ? "A clear page goes on the website at once. A page with something unclear is saved as a draft for you to check." : "It is saved as a draft for you to check first."}>
        <SubmitButton name="then" value="store" pendingText="Getting the details…" className="btn btn-primary min-h-12">Add, then put on my storefront</SubmitButton>
        <SubmitButton name="then" value="site" pendingText="Getting the details…" className="btn btn-outline min-h-12">Add to the website only</SubmitButton>
      </MapilesLinkBox>
      <StorefrontTips />
      <h2 className="pt-3 text-2xl font-extrabold text-primary">Or type it in</h2>
      <p className="text-muted">Post only properties that Mapiles Realty Corporate H gave you in writing, with permission to use the photos.</p>
      <PropertyForm />
    </div>
  );
}
