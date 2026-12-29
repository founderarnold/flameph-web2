import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/paging";
import { shortName } from "@/lib/property-referral";
import { PROPERTY_REQUEST_KINDS, propertyRequestKind } from "@/lib/real-estate-admin";
import type { Act, Dated } from "@/lib/real-estate-results";
import { standingOf, type Standing } from "@/lib/real-estate-roles";

/** Every row of a list, or null when any part of it could not be read, so a problem never looks like a zero. */
async function readAll<T>(page: Parameters<typeof fetchAll<T>>[0], what: string): Promise<T[] | null> {
  let failed = false;
  const rows = await fetchAll<T>(async (from, to) => { const r = await page(from, to); if (r.error) { failed = true; console.error(`[results] ${what} not read:`, r.error.message); } return r; });
  return failed ? null : rows;
}

type Application = { id: string; user_id: string | null; status: string; created_at: string; partner_kind: string | null; participation: string | null };
export type ApplicationRow = Dated & { section: "referrals" | "careers"; standing: Standing; user: string | null; status: string };
export type ResultRows = {
  inquiries: (Dated & { kind: string; status: string })[] | null;
  applications: ApplicationRow[] | null;
  referrals: (Act & { who: "buyer" | "seller"; result: "counted" | "earlier" | "removed"; asks: boolean })[] | null;
  viewings: (Act & { status: string })[] | null;
  admins: string[];
};

/** Dates, kinds and statuses only. No name, email, number or note of a client is read. */
export async function resultRows(db: SupabaseClient): Promise<ResultRows> {
  const [inquiries, partners, careers, referrals, waiting, viewings, staff] = await Promise.all([
    readAll<{ created_at: string; status: string; request_kind: string | null }>((a, b) => db.from("property_inquiries").select("id, created_at, status, request_kind:requirement->>request_kind").order("created_at").order("id").range(a, b), "inquiries"),
    readAll<Application>((a, b) => db.from("corporate_h_referral_partners").select("id, user_id, status, created_at, partner_kind:application->>partner_kind, participation:application->>participation").order("created_at").order("id").range(a, b), "partner applications"),
    readAll<Omit<Application, "partner_kind" | "participation">>((a, b) => db.from("corporate_h_applications").select("id, user_id, status, created_at").order("created_at").order("id").range(a, b), "career applications"),
    readAll<{ id: string; referrer_id: string; who: "buyer" | "seller"; result: "counted" | "earlier" | "removed"; created_at: string }>((a, b) => db.from("property_referrals").select("id, referrer_id, who, result, created_at").order("created_at").order("id").range(a, b), "referrals"),
    readAll<{ id: string }>((a, b) => db.from("property_referrals").select("id").not("asked_at", "is", null).is("answer", null).order("id").range(a, b), "referral questions"),
    readAll<{ host_id: string; status: string; created_at: string }>((a, b) => db.from("property_viewings").select("id, host_id, status, created_at").order("created_at").order("id").range(a, b), "viewings"),
    db.from("roles").select("user_id").in("role", ["super_admin", "admin"]),
  ]);
  const asking = new Set(waiting?.map((r) => r.id));
  const application = (section: "referrals" | "careers") => (r: Omit<Application, "partner_kind" | "participation"> & Partial<Application>): ApplicationRow =>
    ({ at: r.created_at, section, status: r.status, user: r.user_id, standing: standingOf(section, r.status, { partner_kind: r.partner_kind, participation: r.participation }) });
  return {
    inquiries: inquiries?.map((r) => ({ at: r.created_at, status: r.status, kind: propertyRequestKind({ request_kind: r.request_kind ?? undefined }) })) ?? null,
    applications: partners && careers && [...partners.map(application("referrals")), ...careers.map(application("careers"))],
    referrals: referrals?.map((r) => ({ at: r.created_at, by: r.referrer_id, who: r.who, result: r.result, asks: asking.has(r.id) })) ?? null,
    viewings: viewings?.map((r) => ({ at: r.created_at, by: r.host_id, status: r.status })) ?? null,
    admins: ((staff.data ?? []) as { user_id: string }[]).map((r) => r.user_id),
  };
}
export const INQUIRY_KINDS = Object.values(PROPERTY_REQUEST_KINDS);

/** Members approved now and which kind they are. A suspended partner is not approved, the same as everywhere else. */
export function approvedNow(applications: ApplicationRow[]): Map<string, "accredited" | "affiliate"> {
  const out = new Map<string, "accredited" | "affiliate">();
  for (const r of [...applications].sort((a, b) => a.at.localeCompare(b.at))) if (r.user && (r.standing === "accredited" || r.standing === "affiliate")) out.set(r.user, r.standing);
  for (const r of applications) if (r.user && r.section === "referrals" && r.status === "suspended") out.delete(r.user);
  return out;
}

/** Partner names for the list, as "Ana R.". */
export async function partnerNames(db: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => db.from("profiles").select("id, full_name").in("id", ids.slice(i * 100, i * 100 + 100))));
  return new Map(parts.flatMap((p) => ((p.data ?? []) as { id: string; full_name: string | null }[]).map((x) => [x.id, x.full_name ? shortName(x.full_name) : "Member"] as const)));
}
