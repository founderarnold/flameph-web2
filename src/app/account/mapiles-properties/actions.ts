"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { alertStaff } from "@/lib/alerts-server";
import { copyMapilesProperty } from "@/lib/mapiles-copy-server";
import { setStorefront } from "@/lib/mapiles-storefront-server";
import { mapilesFor, mapilesLink } from "@/lib/mapiles-link";
import { partnerRoleOf } from "@/lib/property-referral-server";
import { agentCode } from "@/lib/real-estate-roles";
import { isPropertyPartner } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";

const HERE = "/account/mapiles-properties";
const DAILY = 10;

/** An approved partner copies one mapiles.ai property. It waits as a draft until an admin puts it on the website. */
export async function sendMapilesProperty(fd: FormData) {
  const { user } = await requireUser(HERE);
  const db = createAdminClient();
  const text = fd.get("link");
  const found = mapilesLink(text), link = found && mapilesFor(found, agentCode(text));
  const back = (q: Record<string, string>) => redirect(`${HERE}?${new URLSearchParams(q)}`);
  if (!db) return back({ err: "failed" });
  if (!(await isPropertyPartner(db, user.id))) return back({ err: "mapiles_partner" });
  const { count } = await db.from("property_listings").select("id", { count: "exact", head: true }).eq("created_by", user.id).gte("created_at", new Date(Date.now() - 864e5).toISOString());
  if ((count ?? 0) >= DAILY) return back({ err: "mapiles_limit", ...(link ? { link } : {}) });
  const r = await copyMapilesProperty(db, text, user.id, (await partnerRoleOf(db, user.id))?.code);
  if (!r.ok) return back({ err: r.problem === "mapiles_twice" ? "twice" : r.problem, ...(link && r.problem !== "mapiles_twice" ? { link } : {}) });
  await db.from("audit_log").insert({ actor_id: user.id, action: "property_copy", table_name: "property_listings", row_id: r.id, detail: { code: r.code, title: r.title, photos: r.photos, from: link } });
  await alertStaff({ title: "A Mapiles property is waiting for your check", body: `${r.code}: ${r.title}`, url: `/admin/real-estate/listings/${r.id}`, tag: `property-${r.id}` }, user.id);
  return back({ done: r.code });
}

/** "Show all Mapiles properties on my MarketplacePH storefront", on or off. */
export async function switchStorefront(fd: FormData) {
  const { user } = await requireUser(`${HERE}#storefront`);
  const db = createAdminClient(), on = fd.get("switch") === "on";
  if (!db) return redirect(`${HERE}?err=failed`);
  if (on && !(await isPropertyPartner(db, user.id))) return redirect(`${HERE}?err=mapiles_partner`);
  if (!(await setStorefront(db, user.id, on))) return redirect(`${HERE}?err=failed`);
  await db.from("audit_log").insert({ actor_id: user.id, action: on ? "storefront_properties_on" : "storefront_properties_off", table_name: "settings", row_id: user.id, detail: {} });
  return redirect(`${HERE}?store=${on ? "on" : "off"}#storefront`);
}
