import Link from "next/link";
import { getSession } from "@/lib/auth";
import { isAccreditedSeller } from "@/lib/property-referral-server";
import { createAdminClient } from "@/lib/supabase/server";

/** On the property list: the buttons that bring properties in (team) and show them on their own storefront. Only admins and accredited sales members see these. */
export async function PartnerTools() {
  const { user } = await getSession(), db = user ? createAdminClient() : null;
  const { data } = db && user ? await db.from("roles").select("role").eq("user_id", user.id).in("role", ["super_admin", "admin"]).limit(1) : { data: null };
  const staff = Boolean(data?.length);
  if (!db || !user || !(staff || await isAccreditedSeller(db, user.id))) return null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end" data-partner-tools>
      {staff ? <Link href="/admin/real-estate/listings#mapiles" className="btn btn-primary min-h-12">Update from mapiles.ai</Link> : null}
      <Link href="/account/mapiles-properties#storefront" className="btn btn-outline min-h-12">Show these on my MarketplacePH store</Link>
    </div>
  );
}
