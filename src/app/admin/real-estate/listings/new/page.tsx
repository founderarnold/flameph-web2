import Link from "next/link";
import { MapilesLinkBox } from "@/components/real-estate/MapilesLinkBox";
import { adminContext } from "@/lib/admin/guard";
import { mapilesFor, mapilesLink } from "@/lib/mapiles-link";
import { agentCode } from "@/lib/real-estate-roles";
import { copyAllowed, readPartner } from "@/lib/properties";
import { PARTNER_KEY } from "@/lib/properties-server";
import { copyFromMapiles } from "../actions";
import { Notice } from "../Notice";
import { PropertyForm } from "../PropertyForm";

export const maxDuration = 60; // copying one mapiles.ai property with its photos

export default async function NewProperty({ searchParams }: { searchParams: Promise<{ err?: string; link?: string }> }) {
  const { db } = await adminContext(["super_admin", "admin"]);
  const [sp, { data }] = await Promise.all([searchParams, db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle()]);
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/real-estate/listings" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">All properties</Link>
      <h1 className="text-3xl font-extrabold text-primary">Add a property</h1>
      <Notice {...sp} />
      <MapilesLinkBox action={copyFromMapiles} link={mapilesLink(sp.link) ? mapilesFor(mapilesLink(sp.link)!, agentCode(sp.link)) : undefined} ask={!copyAllowed(readPartner(data?.value))} after="It is saved as a draft for you to check first." />
      <h2 className="pt-3 text-2xl font-extrabold text-primary">Or type it in</h2>
      <p className="text-muted">Post only properties that Mapiles Realty Corporate H gave you in writing, with permission to use the photos.</p>
      <PropertyForm />
    </div>
  );
}
