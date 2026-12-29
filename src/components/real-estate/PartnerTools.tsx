import Link from "next/link";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

/** On the property list: the buttons that bring properties in (team) and show them on a partner's own storefront. */
export async function PartnerTools() {
  const { user } = await getSession(), db = user ? createAdminClient() : null;
  const { data } = db && user ? await db.from("roles").select("role").eq("user_id", user.id).in("role", ["super_admin", "admin"]).limit(1) : { data: null };
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end" data-partner-tools>
      {data?.length ? <Link href="/admin/real-estate/listings#mapiles" className="btn btn-primary min-h-12">Update from mapiles.ai</Link> : null}
      <Link href="/account/mapiles-properties#storefront" className="btn btn-outline min-h-12">Show these on my MarketplacePH store</Link>
    </div>
  );
}
