"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { promoErrorKey, PROMO_CHANNELS } from "@/lib/promotion";

// Admin > Sponsors > Promotion checklist (Workshop Pilot Phase 8, 0052). Coordinators = admins and chapter leaders
// (their own chapter's sponsors); content approval, cancelling and adding by hand = admins only. The database checks
// all of it; these call it with the staff member's own sign-in and write the audit log. Nothing here posts anything.

const STAFF = ["super_admin", "admin", "chapter_leader"] as const;
const s = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const ymd = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const back = (fd: FormData) => { const v = s(fd.get("back"), 200); return v.startsWith("/admin/sponsors/promotion") ? v : "/admin/sponsors/promotion"; };
const go = (fd: FormData, q: string, hash = ""): never => {
  revalidatePath("/admin/sponsors/promotion");
  const b = back(fd);
  return redirect(`${b}${b.includes("?") ? "&" : "?"}${q}${hash}`);
};

export async function syncPromo(fd: FormData) {
  const ctx = await adminContext([...STAFF]);
  const { data, error } = await ctx.supabase.rpc("promo_sync_offers");
  if (error) go(fd, `err=${promoErrorKey(error.message)}`);
  await ctx.audit("promo_sync_offers", "promo_deliverables", undefined, { added: data });
  go(fd, `done=synced&n=${Number(data) || 0}`);
}

export async function addPromo(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const target = s(fd.get("target"), 60);
  const [kind, id] = target.split(":");
  const channel = s(fd.get("channel"), 40);
  if (!uuid(id ?? "") || !["app", "campaign"].includes(kind) || !(PROMO_CHANNELS as string[]).includes(channel)) go(fd, "err=bad_input", "#add");
  const { data, error } = await ctx.supabase.rpc("promo_add", {
    p_app: kind === "app" ? id : null, p_campaign: kind === "campaign" ? id : null, p_channel: channel,
    p_channel_name: s(fd.get("channel_name"), 60) || null, p_what: s(fd.get("what"), 200), p_starts: ymd(s(fd.get("starts"), 10)), p_ends: ymd(s(fd.get("ends"), 10)),
  });
  if (error) go(fd, `err=${promoErrorKey(error.message)}`, "#add");
  await ctx.audit("promo_add", "promo_deliverables", data as string, { channel });
  go(fd, "done=added", `#i-${data}`);
}

export async function planPromo(fd: FormData) {
  const ctx = await adminContext([...STAFF]);
  const id = uuid(s(fd.get("id"), 40));
  if (!id) go(fd, "err=bad_input");
  const { error } = await ctx.supabase.rpc("promo_plan", { p_id: id, p_owner_name: s(fd.get("owner_name"), 80) || null,
    p_scheduled_for: ymd(s(fd.get("scheduled_for"), 10)), p_note: s(fd.get("note"), 1000) || null });
  if (error) go(fd, `err=${promoErrorKey(error.message)}`, `#i-${id}`);
  await ctx.audit("promo_plan", "promo_deliverables", id!);
  go(fd, "done=planned", `#i-${id}`);
}

export async function approvePromo(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(s(fd.get("id"), 40));
  if (!id) go(fd, "err=bad_input");
  const on = s(fd.get("on"), 5) !== "0";
  const { error } = await ctx.supabase.rpc("promo_approve", { p_id: id, p_on: on });
  if (error) go(fd, `err=${promoErrorKey(error.message)}`, `#i-${id}`);
  await ctx.audit(on ? "promo_approve" : "promo_unapprove", "promo_deliverables", id!);
  go(fd, on ? "done=approved" : "done=unapproved", `#i-${id}`);
}

export async function setPromoStatus(fd: FormData) {
  const to = s(fd.get("to"), 20);
  const ctx = await adminContext(to === "cancelled" ? ["super_admin", "admin"] : [...STAFF]);
  const id = uuid(s(fd.get("id"), 40));
  if (!id || !["scheduled", "delivered", "promised", "cancelled"].includes(to)) go(fd, "err=bad_input");
  const { error } = await ctx.supabase.rpc("promo_set_status", { p_id: id, p_status: to, p_delivered_on: ymd(s(fd.get("delivered_on"), 10)),
    p_evidence_url: s(fd.get("evidence_url"), 500) || null, p_note: s(fd.get("note"), 1000) || null });
  if (error) go(fd, `err=${promoErrorKey(error.message)}`, `#i-${id}`);
  await ctx.audit(`promo_${to}`, "promo_deliverables", id!);
  go(fd, `done=${to}`, `#i-${id}`);
}
