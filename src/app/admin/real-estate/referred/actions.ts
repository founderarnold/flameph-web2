"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { alertApplicant } from "@/lib/alerts-server";
import { ASK_MAX, PROGRESS, RESULT_TEXT, type ReferralResult } from "@/lib/property-referral";
import { AGREEMENT_KEY, getAgreement } from "@/lib/property-referral-server";
import { CODE_KEY, PARTNER_TITLES, agentCode, ownLicense } from "@/lib/real-estate-roles";
import { manilaToday } from "@/lib/properties";
import { VETTING_BUCKET } from "@/lib/vetting-server";

// Admin > Real estate > Who referred whom (0084). Super admins and admins only. Every change is in the audit log.
const HERE = "/admin/real-estate/referred";
const text = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);

/** Decide who a referral is recorded to, answer the partner, and (for a chat question) set the progress. */
export async function saveReferral(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(text(fd.get("referral"), 40)), result = text(fd.get("result"), 20) as ReferralResult, answer = text(fd.get("answer"), ASK_MAX), chat = text(fd.get("chat_status"), 20);
  if (!id || !(result in RESULT_TEXT)) return redirect(`${HERE}?err=1`);
  const { data: was } = await ctx.db.from("property_referrals").select("referrer_id, result, answer, source, chat_status").eq("id", id).maybeSingle();
  if (!was) return redirect(`${HERE}?err=1`);
  const now = new Date().toISOString();
  const status = was.source === "chat" && chat in PROGRESS ? chat : was.chat_status;
  const { error } = await ctx.db.from("property_referrals").update({ result, answer: answer || null, chat_status: status, decided_by: ctx.user.id, decided_at: now, updated_at: now }).eq("id", id);
  if (error) return redirect(`${HERE}?err=1`);
  await ctx.audit("property_referral", "property_referrals", id, { result, was: was.result, chat_status: status });
  if (was.result !== result || (answer && answer !== was.answer)) {
    await alertApplicant(was.referrer_id, { title: `Your referral: ${RESULT_TEXT[result].text}`, body: answer || `Our team checked one of your referrals. It is now: ${RESULT_TEXT[result].text}.`, url: "/account/referrals", tag: `property-referral-${id}` }, ctx.user.id);
  }
  revalidatePath(HERE);
  return redirect(`${HERE}?saved=1#r-${id}`);
}

/** Which kind a referral partner is. Kept in their application, so no new table is needed. */
export async function setPartnerKind(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = uuid(text(fd.get("partner_id"), 40)), kind = text(fd.get("partner_kind"), 20), title = text(fd.get("partner_title"), 60), team = text(fd.get("partner_team"), 120);
  const back = "/admin/real-estate/referrals", typed = text(fd.get("partner_code"), 2000), code = agentCode(typed);
  if (typed && !code) return redirect(`${back}?err=code`);
  if (!id || (kind !== "accredited" && kind !== "affiliate")) return redirect(back);
  const { data } = await ctx.db.from("corporate_h_referral_partners").select("application").eq("id", id).maybeSingle();
  if (!data) return redirect(back);
  const rest = { ...(data.application as Record<string, unknown> | null) };
  delete rest.partner_title; delete rest.partner_team; delete rest[CODE_KEY[kind]];
  const application: Record<string, unknown> = { ...rest, ...(code ? { [CODE_KEY[kind]]: code } : {}), partner_kind: kind, ...(kind === "accredited" && PARTNER_TITLES.includes(title) ? { partner_title: title } : {}), ...(kind === "accredited" && team ? { partner_team: team } : {}) };
  const { error } = await ctx.db.from("corporate_h_referral_partners").update({ application, updated_at: new Date().toISOString() }).eq("id", id);
  if (!error) await ctx.audit("real_estate_partner_kind", "corporate_h_referral_partners", id, { kind, title: application.partner_title ?? null, code });
  revalidatePath(back);
  return redirect(error ? back : `${back}?saved=1`);
}

/** "I checked this license with the PRC", or take that back. Only a checked, valid license shows on the partner's posts. */
export async function checkLicense(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const careers = text(fd.get("section"), 20) === "careers", table = careers ? "corporate_h_applications" : "corporate_h_referral_partners", back = `/admin/real-estate/${careers ? "careers" : "referrals"}`;
  const id = uuid(text(fd.get("partner_id"), 40)), yes = text(fd.get("license_ok"), 5) === "yes";
  const { data } = id ? await ctx.db.from(table).select("application, user_id").eq("id", id).maybeSingle() : { data: null };
  const was = data?.application as Record<string, unknown> | null | undefined, license = ownLicense(was ?? null);
  // The number on the screen must still be the number saved, in case the partner changed it meanwhile.
  if (!id || !license || license.no !== text(fd.get("license_no"), 20)) return redirect(back);
  const { error } = await ctx.db.from(table).update({ application: { ...was, own_prc_checked: yes ? manilaToday() : null }, updated_at: new Date().toISOString() }).eq("id", id);
  if (!error) {
    await ctx.audit("real_estate_license_check", table, id, { ok: yes });
    if (yes && data?.user_id) await alertApplicant(data.user_id, { title: "Your PRC license was checked", body: "It now shows on your property posts beside the license of Dr. Joliber Mapiles.", url: "/account/referrals", tag: `license-${id}` }, ctx.user.id);
  }
  revalidatePath(back);
  return redirect(error ? back : `${back}?saved=1`);
}

/** Post (or replace) the affiliate marketing agreement. Older files stay in the private store as a record. */
export async function uploadAgreement(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const here = "/admin/real-estate/agreement";
  const f = fd.get("file");
  if (!(f instanceof File) || !f.size) return redirect(`${here}?err=file`);
  if (f.size > 4 * 1024 * 1024) return redirect(`${here}?err=big`);
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return redirect(`${here}?err=file`);
  const before = await getAgreement(ctx.db);
  const path = `real-estate/affiliate-agreement-${Date.now()}.pdf`;
  const { error } = await ctx.db.storage.from(VETTING_BUCKET).upload(path, bytes, { contentType: "application/pdf" });
  if (error) return redirect(`${here}?err=failed`);
  const value = { path, name: f.name.slice(0, 120), on: manilaToday() };
  const { error: e2 } = await ctx.db.from("settings").upsert({ key: AGREEMENT_KEY, value, is_public: false, updated_at: new Date().toISOString() });
  if (e2) return redirect(`${here}?err=failed`);
  await ctx.audit("real_estate_agreement", "settings", AGREEMENT_KEY, { ...value, replaced: before?.path ?? null });
  return redirect(`${here}?done=1`);
}
