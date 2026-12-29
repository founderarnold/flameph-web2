"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setRealEstateStatus } from "@/app/admin/actions";
import { APPLICANT_SECTIONS, TEAMS_KEY, getTeams } from "@/lib/accreditation-server";
import { adminContext } from "@/lib/admin/guard";
import { alertApplicant } from "@/lib/alerts-server";
import { codeInUse } from "@/lib/property-referral-server";
import { REAL_ESTATE_ADMIN_SECTIONS } from "@/lib/real-estate-admin";
import { FIRST_TEAM, PARTNER_TITLES, agentCode, readTeams, standingOf } from "@/lib/real-estate-roles";

// Admin > Real estate > Accreditation (owner, 29 Dec 2026). Super admins and admins only. The decision and the message to
// the person go through the same action as everywhere else (setRealEstateStatus). Every change is in the audit log.
const HERE = "/admin/real-estate/accreditation";
const text = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Approve a person as an accredited sales member: their position, Mapiles team and agent code are saved, then they are told. */
export async function accredit(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = text(fd.get("record_id"), 40), section = APPLICANT_SECTIONS.find((x) => x === fd.get("section"));
  if (!section || !/^[0-9a-f-]{36}$/i.test(id)) return redirect(HERE);
  const back = (q: string) => redirect(`${HERE}?open=${id}&${q}#r-${id}`);
  const title = text(fd.get("partner_title"), 60), team = text(fd.get("partner_team"), 80), typed = text(fd.get("partner_code"), 2000), code = agentCode(typed);
  if (!PARTNER_TITLES.includes(title) || !(await getTeams(ctx.db)).includes(team)) return back("err=choose");
  if (fd.get("agreement_ok") !== "on") return back("err=agreement");
  if (typed && !code) return back("err=code");
  const { table } = REAL_ESTATE_ADMIN_SECTIONS[section];
  const { data: was } = await ctx.db.from(table).select("application, status, user_id").eq("id", id).maybeSingle();
  if (!was) return back("err=save");
  if (code && await codeInUse(ctx.db, code, was.user_id ?? "")) return back("err=taken");
  const before = (was.application ?? {}) as Record<string, unknown>, standing = standingOf(section, was.status, before);
  const application: Record<string, unknown> = { ...before, partner_kind: "accredited", partner_title: title, partner_team: team };
  if (code) application.mapiles_code = code; else delete application.mapiles_code;
  const { error } = await ctx.db.from(table).update({ application, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return back("err=save");
  await ctx.audit("real_estate_accredit", table, id, { title, team, code, was: standing });
  revalidatePath(HERE);
  if (standing === "accredited" || standing === "affiliate") {
    if (standing === "affiliate" && was.user_id) await alertApplicant(was.user_id, { title: "You are now accredited", body: `${title}, ${team}. You can now put Mapiles properties on your own MarketplacePH storefront.`, url: "/account/mapiles-properties", tag: `accredited-${id}` }, ctx.user.id);
    return back("saved=1");
  }
  const next = new FormData();
  for (const [k, v] of [["record_id", id], ["section", section], ["from", "accreditation"], ["decide", "approve"], ["message", `You are accredited as ${title}, ${team}. You can now put Mapiles properties on your own MarketplacePH storefront: open FLAME PH, Account, then Mapiles properties on my storefront.`]]) next.set(k, v);
  return setRealEstateStatus(next);
}

/** Stop an accreditation. The person's record stays, but the storefront tool, their listing feed and their links stop working. */
export async function stopAccreditation(fd: FormData) {
  await adminContext(["super_admin", "admin"]);
  const next = new FormData(), section = String(fd.get("section") ?? "");
  for (const [k, v] of [["record_id", String(fd.get("record_id") ?? "")], ["section", section], ["from", "accreditation"], ["status", section === "careers" ? "withdrawn" : "suspended"]]) next.set(k, v);
  return setRealEstateStatus(next);
}

/** Add another Mapiles team, or remove one that was added. Members already in a team keep it on their record. */
export async function saveTeam(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const teams = await getTeams(ctx.db), add = text(fd.get("team"), 80), drop = text(fd.get("drop"), 80);
  const next = readTeams(drop ? teams.filter((t) => t !== drop) : [...teams, add]).filter((t) => t !== FIRST_TEAM);
  if (!drop && add.length < 3) return redirect(`${HERE}?err=team#teams`);
  const { error } = await ctx.db.from("settings").upsert({ key: TEAMS_KEY, value: next, is_public: false, updated_at: new Date().toISOString() });
  if (!error) await ctx.audit("mapiles_teams", "settings", TEAMS_KEY, { teams: next });
  revalidatePath(HERE);
  return redirect(`${HERE}?${error ? "err=save" : "saved=1"}#teams`);
}
