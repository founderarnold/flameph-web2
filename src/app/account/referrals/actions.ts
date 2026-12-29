"use server";
import { redirect } from "next/navigation";
import { alertStaff } from "@/lib/alerts-server";
import { requireUser } from "@/lib/auth";
import { ASK_MAX } from "@/lib/property-referral";
import { saveAgentCode, saveOwnLicense } from "@/lib/property-referral-server";
import { isPropertyPartner } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";

const HERE = "/account/referrals";

/** "I think this is wrong": one question per referral, on the member's own rows that were not recorded to them. */
export async function askToCheck(fd: FormData) {
  const { user } = await requireUser(HERE);
  const id = String(fd.get("referral") ?? "").slice(0, 40), ask = String(fd.get("ask") ?? "").trim().slice(0, ASK_MAX);
  if (!ask) return redirect(`${HERE}?err=empty`);
  const db = createAdminClient();
  if (!db || !/^[0-9a-f-]{36}$/i.test(id)) return redirect(`${HERE}?err=failed`);
  const now = new Date().toISOString();
  const { data, error } = await db.from("property_referrals").update({ ask, asked_at: now, updated_at: now })
    .eq("id", id).eq("referrer_id", user.id).neq("result", "counted").is("asked_at", null).select("id").maybeSingle();
  if (error || !data) return redirect(`${HERE}?err=failed`);
  await alertStaff({ title: "A partner asks you to check a referral", body: ask.slice(0, 200), url: "/admin/real-estate/referred", tag: `referral-ask-${id}` }, user.id);
  return redirect(`${HERE}?done=asked`);
}

/** An approved partner adds their missing Mapiles agent code (or the code of the agent who invited them), once. */
export async function addAgentCode(fd: FormData) {
  const { user } = await requireUser(HERE);
  const db = createAdminClient();
  if (!db || !(await isPropertyPartner(db, user.id))) return redirect(`${HERE}?err=failed`);
  const r = await saveAgentCode(db, user.id, fd.get("agent"));
  if (r !== "ok") return redirect(`${HERE}?err=${r}`);
  await db.from("audit_log").insert({ actor_id: user.id, action: "partner_agent_code", table_name: "corporate_h_referral_partners", row_id: user.id, detail: { by: "partner" } });
  await alertStaff({ title: "A partner added a Mapiles agent code", body: "Check that it is right in their application.", url: "/admin/real-estate/referrals", tag: `partner-code-${user.id}` }, user.id);
  return redirect(`${HERE}?done=code`);
}

/** An accredited partner adds, changes or removes their own PRC license. An admin checks it before it shows on posts. */
export async function saveLicense(fd: FormData) {
  const { user } = await requireUser(HERE);
  const db = createAdminClient();
  if (!db || !(await isPropertyPartner(db, user.id))) return redirect(`${HERE}?err=failed`);
  const r = await saveOwnLicense(db, user.id, { kind: fd.get("own_license"), no: fd.get("own_prc_no"), until: fd.get("own_prc_until") });
  if (r !== "ok") return redirect(`${HERE}?err=${r}#license`);
  await db.from("audit_log").insert({ actor_id: user.id, action: "partner_license", table_name: "corporate_h_referral_partners", row_id: user.id, detail: { by: "partner" } });
  await alertStaff({ title: "A partner changed their PRC license", body: "Check it with the PRC, then tick it in their application.", url: "/admin/real-estate/referrals", tag: `partner-license-${user.id}` }, user.id);
  return redirect(`${HERE}?done=license#license`);
}
