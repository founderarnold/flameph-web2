"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { PROPERTY_TYPES } from "@/lib/forms";
import { storefrontHref } from "@/components/real-estate/CopyToStorefront";
import { addMapilesLinks } from "@/lib/mapiles-mine-server";
import { mapilesFor, mapilesLink } from "@/lib/mapiles-link";
import { agentCode } from "@/lib/real-estate-roles";
import { PHOTOS_MAX, PROPERTIES_PATH, cleanProperty, copyAllowed, isDate, manilaToday, propertyProblem, readPartner, type PropertyStatus } from "@/lib/properties";
import { PARTNER_KEY } from "@/lib/properties-server";
import { savePropertyPhoto } from "@/lib/property-photo-server";

// Admin > Real estate > Properties on the website (0083). Super admins and admins only. The database checks again that a
// property is complete and that the broker's details are confirmed before it can go live. Every change is in the audit log.

const BASE = "/admin/real-estate/listings";
const s = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const go = (to: string, q: string): never => {
  revalidateTag("properties");
  for (const p of [BASE, PROPERTIES_PATH, "/real-estate-for-msmes"]) revalidatePath(p);
  return redirect(`${to}?${q}`);
};

async function savePhoto(ctx: Awaited<ReturnType<typeof adminContext>>, f: File): Promise<string> {
  if (f.size > 8 * 1024 * 1024) throw new Error("upload");
  return savePropertyPhoto(ctx.db, new Uint8Array(await f.arrayBuffer()));
}

/**
 * Properties from mapiles.ai links. A clear page goes on the website at once while automatic posting is on, else it is a
 * draft. "Add to my storefront" then goes on to the admin's own MarketplacePH store. The first time, it also records who
 * at Mapiles allowed copying.
 */
export async function copyFromMapiles(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const here = `${BASE}/new`, link = s(fd.get("link"), 20000), by = s(fd.get("copy_by"), 120);
  if (fd.get("copy_ok") === "on" && by.length >= 3) {
    const { data } = await ctx.db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle();
    const before = readPartner(data?.value);
    if (!copyAllowed(before)) {
      const { error } = await ctx.db.from("settings").upsert({ key: PARTNER_KEY, value: { ...before, copy_by: by, copy_on: manilaToday() }, is_public: false, updated_at: new Date().toISOString() });
      if (error) return go(here, "err=failed");
      await ctx.audit("mapiles_copy_allowed", "settings", PARTNER_KEY, { copy_by: by, copy_on: manilaToday() });
    }
  }
  const all = await addMapilesLinks(ctx.db, link, ctx.user.id, null, false), then = fd.get("then") === "store";
  if (!all.length) return go(here, "err=mapiles_nothing");
  for (const r of all.filter((x) => x.isNew && x.id)) await ctx.audit("property_copy", "property_listings", r.id!, { code: r.code, title: r.title, status: r.status, from: r.url });
  const count = (f: (r: (typeof all)[number]) => boolean) => String(all.filter(f).length);
  if (all.length > 1) return go(here, new URLSearchParams({ live: count((r) => r.status === "live"), waiting: count((r) => r.status === "draft"), no: count((r) => !r.ok) }).toString());
  const [r] = all;
  if (!r.id) return go(here, new URLSearchParams({ err: r.status, ...(mapilesLink(link) ? { link: mapilesFor(mapilesLink(link)!, agentCode(link)) } : {}) }).toString());
  if (then && r.status === "live") return toStore(r.code!, r.id);
  return go(`${BASE}/${r.id}`, `done=${r.status === "draft" ? "copied" : r.isNew ? "posted" : "already"}`);
}

/** On to this admin's own MarketplacePH store, which adds the property by itself. */
function toStore(code: string, id: string): never {
  revalidateTag("properties");
  return redirect(storefrontHref(code, `${BASE}/${id}`));
}

export async function saveProperty(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(s(fd.get("id"), 40));
  const here = id ? `${BASE}/${id}` : `${BASE}/new`;
  const input = cleanProperty(Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")), PROPERTY_TYPES);
  if (!input.ok) return go(here, `err=${input.problem}`);
  const typed = s(fd.get("source_ref"), 2000), agent = agentCode(typed);
  if (typed && !agent) return go(here, "err=agent_code");
  if (agent) input.value.facts.source_ref = agent;
  let photos: string[] = [];
  if (id) {
    const { data, error } = await ctx.db.from("property_listings").select("photos, facts").eq("id", id).maybeSingle();
    if (error || !data) return go(BASE, `err=${error ? propertyProblem(error.message) : "not_found"}`);
    // The mapiles.ai page it was copied from stays with the property.
    const source = mapilesLink((data.facts as Record<string, unknown> | null)?.source);
    if (source) input.value.facts.source = source;
    const remove = fd.getAll("remove_photo").map(String);
    photos = (data.photos as string[]).filter((p) => !remove.includes(p));
    const first = s(fd.get("first_photo"), 200);
    if (photos.includes(first)) photos = [first, ...photos.filter((p) => p !== first)];
  }
  const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length + files.length > PHOTOS_MAX) return go(here, "err=too_many_photos");
  try { for (const f of files) photos.push(await savePhoto(ctx, f)); } catch { return go(here, "err=upload"); }
  const row = { ...input.value, photos, updated_by: ctx.user.id };
  const { data, error } = id
    ? await ctx.db.from("property_listings").update(row).eq("id", id).select("id, code").single()
    : await ctx.db.from("property_listings").insert({ ...row, created_by: ctx.user.id }).select("id, code").single();
  if (error || !data) return go(here, `err=${propertyProblem(error?.message)}`);
  await ctx.audit(id ? "property_edit" : "property_add", "property_listings", data.id, { code: data.code, title: row.title, price: row.price, photos: photos.length });
  return go(`${BASE}/${data.id}`, `done=${id ? "saved" : "added"}`);
}

const TO: Record<string, PropertyStatus> = { publish: "live", publish_checked: "live", close: "closed", hide: "hidden" };

/** Put on the website, mark as no longer available, or hide. */
export async function setPropertyStatus(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(s(fd.get("property_id"), 40));
  const to = s(fd.get("to"), 20), status = TO[to];
  if (!id || !status) return go(BASE, "err=not_found");
  const { data, error } = await ctx.db.from("property_listings").update({ status, updated_by: ctx.user.id, ...(to === "publish_checked" ? { checked_on: manilaToday() } : {}) }).eq("id", id).select("code").maybeSingle();
  if (error || !data) return go(`${BASE}/${id}`, `err=${error ? propertyProblem(error.message) : "not_found"}`);
  await ctx.audit("property_status", "property_listings", id, { code: data.code, status });
  if (status === "live" && fd.get("then") === "store") return toStore(data.code, id);
  return go(`${BASE}/${id}`, `done=${status}`);
}

/** Mapiles confirmed today that the property is still available and the details are right. */
export async function markPropertyChecked(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(s(fd.get("id"), 40));
  if (!id) return go(BASE, "err=not_found");
  const today = manilaToday();
  const { data, error } = await ctx.db.from("property_listings").update({ checked_on: today, updated_by: ctx.user.id }).eq("id", id).select("code").maybeSingle();
  if (error || !data) return go(BASE, `err=${error ? propertyProblem(error.message) : "not_found"}`);
  await ctx.audit("property_checked", "property_listings", id, { code: data.code, checked_on: today });
  return go(BASE, `done=checked`);
}

/** The broker details shown on every property, and the business page that answers the chats. */
export async function savePartner(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const here = `${BASE}/partner`;
  const v = readPartner(Object.fromEntries([...fd.entries()].filter(([, x]) => typeof x === "string")));
  if (!v.broker_name || !v.prc_no || !v.confirmed_by || !isDate(v.confirmed_on) || !isDate(v.valid_until)) return go(here, "err=partner");
  if (v.confirmed_on > manilaToday()) return go(here, "err=date_in_future");
  v.business_name = "";
  if (v.business_id) {
    const { data: b } = await ctx.db.from("businesses").select("name").eq("id", v.business_id).eq("published", true).maybeSingle();
    if (!b) return go(here, "err=business");
    v.business_name = b.name;
  }
  const { data: before } = await ctx.db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle();
  // This form doesn't show the permission to copy from mapiles.ai, so it is kept as it was.
  ({ copy_by: v.copy_by, copy_on: v.copy_on } = readPartner(before?.value));
  // Not public: it says who confirmed the details. Pages show only the broker's name and numbers.
  const { error } = await ctx.db.from("settings").upsert({ key: PARTNER_KEY, value: v, is_public: false, updated_at: new Date().toISOString() });
  if (error) return go(here, "err=failed");
  await ctx.audit("real_estate_partner", "settings", PARTNER_KEY, { before: before?.value ?? null, after: v });
  return go(here, "done=partner");
}
