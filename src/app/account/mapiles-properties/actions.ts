"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { alertStaff } from "@/lib/alerts-server";
import { storefrontHref } from "@/components/real-estate/CopyToStorefront";
import { goHref } from "@/lib/ecosystem";
import { addMapilesLinks } from "@/lib/mapiles-mine-server";
import { chooseStorefront, readStorefront, saveStorefront } from "@/lib/mapiles-storefront-server";
import { mapilesFor, mapilesLink } from "@/lib/mapiles-link";
import { isAccreditedSeller, partnerRoleOf } from "@/lib/property-referral-server";
import { agentCode } from "@/lib/real-estate-roles";
import { createAdminClient } from "@/lib/supabase/server";

const HERE = "/account/mapiles-properties";
const DAILY = 30;

/**
 * An accredited sales member brings in their own Mapiles listings, up to ten links at once. One property that is on the
 * website goes straight on to their MarketplacePH storefront; more than one stays here with a button for each.
 */
export async function sendMapilesProperty(fd: FormData) {
  const { user } = await requireUser(HERE);
  const db = createAdminClient();
  const text = fd.get("link");
  const found = mapilesLink(text), link = found && mapilesFor(found, agentCode(text));
  const back = (q: Record<string, string>) => redirect(`${HERE}?${new URLSearchParams(q)}#mine`);
  if (!db) return back({ err: "failed" });
  if (!(await isAccreditedSeller(db, user.id))) return back({ err: "mapiles_partner" });
  const { count } = await db.from("property_listings").select("id", { count: "exact", head: true }).eq("created_by", user.id).gte("created_at", new Date(Date.now() - 864e5).toISOString());
  if ((count ?? 0) >= DAILY) return back({ err: "mapiles_limit" });
  const role = await partnerRoleOf(db, user.id);
  const all = await addMapilesLinks(db, text, user.id, role?.kind === "accredited" ? role.code : null, true);
  if (!all.length) return back({ err: "mapiles_nothing" });
  for (const r of all.filter((x) => x.isNew && x.id)) {
    await db.from("audit_log").insert({ actor_id: user.id, action: "property_copy", table_name: "property_listings", row_id: r.id, detail: { code: r.code, title: r.title, status: r.status, from: r.url } });
    if (r.status === "draft") await alertStaff({ title: "A Mapiles property is waiting for your check", body: `${r.code}: ${r.title}`, url: `/admin/real-estate/listings/${r.id}`, tag: `property-${r.id}` }, user.id);
  }
  const live = all.filter((r) => r.status === "live"), waiting = all.filter((r) => r.ok && r.status === "draft"), no = all.filter((r) => !r.ok);
  if (all.length === 1 && live.length === 1) return redirect(storefrontHref(live[0].code!, HERE));
  if (all.length === 1 && no.length === 1) return back({ err: no[0].status === "closed" || no[0].status === "hidden" ? "mapiles_sold" : no[0].status, ...(link ? { link } : {}) });
  return back({ live: String(live.length), waiting: String(waiting.length), no: String(no.length) });
}

/** "Show Mapiles properties on my MarketplacePH storefront": all of them, only their own, or off. Turning it on goes on to the store, which is set up there by itself. */
export async function switchStorefront(fd: FormData) {
  const { user } = await requireUser(`${HERE}#storefront`);
  const db = createAdminClient(), pick = fd.get("switch"), on = pick === "on" || pick === "mine";
  if (!db) return redirect(`${HERE}?err=failed`);
  if (on && !(await isAccreditedSeller(db, user.id))) return redirect(`${HERE}?err=mapiles_partner`);
  const was = await readStorefront(db, user.id);
  if (!(await chooseStorefront(db, user.id, { on, only: pick === "mine" }, "flameph"))) return redirect(`${HERE}?err=failed`);
  if (on && !(was.on && was.chosen)) return redirect(goHref("marketplaceph", "/sell/mapiles", "Show Mapiles properties on my storefront", HERE));
  return redirect(`${HERE}?store=${on ? "on" : "off"}#storefront`);
}

/** Take a listing out of "my own Mapiles properties". The property itself stays on the website. */
export async function forgetMine(fd: FormData) {
  const { user } = await requireUser(`${HERE}#mine`);
  const db = createAdminClient(), code = String(fd.get("code") ?? "");
  if (!db) return redirect(`${HERE}?err=failed`);
  const was = await readStorefront(db, user.id), mine = was.mine.filter((c) => c !== code);
  await saveStorefront(db, user.id, { mine, only: was.only && mine.length > 0 });
  return redirect(`${HERE}#mine`);
}
