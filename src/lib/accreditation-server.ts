import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REAL_ESTATE_ADMIN_SECTIONS } from "@/lib/real-estate-admin";
import { readTeams, standingOf } from "@/lib/real-estate-roles";

/** Other Mapiles teams an admin added. Mapiles Realty Corporate H is always first and can't be removed. */
export const TEAMS_KEY = "mapiles_teams";
export async function getTeams(db: SupabaseClient): Promise<string[]> {
  const { data } = await db.from("settings").select("value").eq("key", TEAMS_KEY).maybeSingle();
  return readTeams(data?.value);
}

/** The two application tables and the statuses in them that still need a decision. */
export const APPLICANT_SECTIONS = ["referrals", "careers"] as const;
export const waitingStatuses = (section: (typeof APPLICANT_SECTIONS)[number]) => REAL_ESTATE_ADMIN_SECTIONS[section].statuses.filter((s) => standingOf(section, s, null) === "waiting");
export async function waitingApplicants(db: SupabaseClient): Promise<number> {
  const all = await Promise.all(APPLICANT_SECTIONS.map((x) => db.from(REAL_ESTATE_ADMIN_SECTIONS[x].table).select("id", { count: "exact", head: true }).in("status", waitingStatuses(x))));
  return all.reduce((n, r) => n + (r.count ?? 0), 0);
}
