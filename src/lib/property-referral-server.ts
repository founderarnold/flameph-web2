import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { alertApplicant } from "@/lib/alerts-server";
import { isPropertyPartner } from "@/lib/properties-server";
import { firstName, referrerCode, shortName, type Referrer, type ReferralResult, type ReferralSource } from "@/lib/property-referral";
import { KIND_LABEL, partnerRole, type PartnerRole } from "@/lib/real-estate-roles";

/** Referral partner statuses and career statuses that mean "approved". */
const REFERRAL_OK = ["approved", "active"], CAREER_OK = ["company_approved", "onboarded"];

/** Accredited with Mapiles, or a FLAME PH affiliate marketer. Null when the member has no approved record. */
export async function partnerRoleOf(db: SupabaseClient, userId: string): Promise<PartnerRole | null> {
  const [a, b] = await Promise.all([
    db.from("corporate_h_referral_partners").select("application, created_at").eq("user_id", userId).in("status", REFERRAL_OK).order("created_at", { ascending: false }).limit(20),
    db.from("corporate_h_applications").select("application, created_at").eq("user_id", userId).in("status", CAREER_OK).order("created_at", { ascending: false }).limit(5),
  ]);
  const rows = (d: unknown) => ((d ?? []) as { application: Record<string, unknown> | null; created_at: string }[]).map((r) => ({ answers: r.application, at: r.created_at ?? "" }));
  return partnerRole(rows(a.data), rows(b.data));
}

/** The approved partner behind a link code, or null. An ordinary member's code does nothing on real estate pages. */
export async function findReferrer(db: SupabaseClient, code: unknown): Promise<(Referrer & { id: string }) | null> {
  const by = referrerCode(code);
  if (!by) return null;
  const { data } = await db.from("profiles").select("id, full_name, status").eq("member_code", by).maybeSingle();
  if (!data || (data.status && data.status !== "active") || !(await isPropertyPartner(db, data.id))) return null;
  const role = await partnerRoleOf(db, data.id);
  return { id: data.id, code: by, name: shortName(data.full_name), title: role?.title ?? (role ? KIND_LABEL[role.kind] : "Referral partner") };
}

const URL_MINE = "/account/referrals";

/**
 * Saves one introduction and tells the partner. The request or chat itself is already saved, so a problem here (or a
 * database without 0084) never stops the buyer or seller. Returns the result, or null when nothing was recorded.
 */
export async function recordReferral(db: SupabaseClient, r: { referrer: string; source: ReferralSource; inquiry?: string; client?: string; property?: string | null; clientName?: string | null }): Promise<ReferralResult | null> {
  try {
    const { data, error } = await db.rpc("property_referral_add", { p_referrer: r.referrer, p_source: r.source, p_inquiry: r.inquiry ?? null, p_client: r.client ?? null, p_property: r.property ?? null });
    if (error) { console.error("[referral] not recorded:", error.message); return null; }
    const row = (Array.isArray(data) ? data[0] : data) as { id: string; result: ReferralResult } | undefined;
    if (!row?.id) return null;
    if (r.source !== "form") {
      const text = row.result === "counted" ? `${firstName(r.clientName)} asked about a property from your link. It is recorded to you.` : `${firstName(r.clientName)} asked about a property from your link, but was introduced to us earlier.`;
      await alertApplicant(r.referrer, { title: "Someone used your property link", body: text, url: URL_MINE, tag: `property-referral-${row.id}` }, null);
    }
    return row.result;
  } catch (e) { console.error("[referral] not recorded:", e instanceof Error ? e.message : "unknown"); return null; }
}

/** When the team moves a referred request, the partner hears the progress words only. */
export async function tellReferrer(db: SupabaseClient, inquiry: string, progress: string, actorId: string): Promise<void> {
  const { data } = await db.from("property_referrals").select("id, referrer_id, source, result").eq("inquiry_id", inquiry).maybeSingle();
  // The sender of a "refer an owner" form already gets the notice for their own request.
  if (!data || data.result !== "counted" || data.source === "form") return;
  await alertApplicant(data.referrer_id, { title: `Your referral: ${progress}`, body: `A person you referred is now: ${progress}.`, url: URL_MINE, tag: `property-referral-${data.id}` }, actorId);
}

export type MyReferral = { id: string; who: "buyer" | "seller"; source: ReferralSource; name: string; property: string | null; result: ReferralResult; status: string; at: string; asked: boolean; answer: string | null };
/** People this member referred, newest first: a first name and the progress. Null when it could not be read (or before 0084). */
export async function myReferrals(db: SupabaseClient, userId: string): Promise<MyReferral[] | null> {
  const { data, error } = await db.from("property_referrals")
    .select("id, who, source, client_id, property_code, result, chat_status, asked_at, answer, created_at, property_inquiries(name, status, requirement)")
    .eq("referrer_id", userId).order("created_at", { ascending: false }).limit(200);
  if (error) return null;
  type Row = { id: string; who: "buyer" | "seller"; source: ReferralSource; client_id: string | null; property_code: string | null; result: ReferralResult; chat_status: string; asked_at: string | null; answer: string | null; created_at: string;
    property_inquiries: { name: string | null; status: string; requirement: Record<string, unknown> | null } | null };
  const rows = (data ?? []) as unknown as Row[];
  const ids = [...new Set(rows.flatMap((r) => (r.client_id ? [r.client_id] : [])))];
  const { data: people } = ids.length ? await db.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const names = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));
  return rows.map((r) => {
    const q = r.property_inquiries, owner = q?.requirement?.owner_name;
    // A partner who sent the owner's form typed that name; everyone else shows by first name only.
    const name = r.source === "form" && typeof owner === "string" && owner ? owner : firstName(q ? q.name : names.get(r.client_id ?? ""));
    return { id: r.id, who: r.who, source: r.source, name, property: r.property_code, result: r.result, status: q?.status ?? r.chat_status, at: r.created_at, asked: Boolean(r.asked_at), answer: r.answer };
  });
}

// ---- The affiliate marketing agreement --------------------------------------------------------------------------------

export const AGREEMENT_KEY = "real_estate_affiliate_agreement";
export type Agreement = { path: string; name: string; on: string };
/** The PDF an admin uploaded for affiliate marketers, or null while none is posted. */
export async function getAgreement(db: SupabaseClient): Promise<Agreement | null> {
  const { data } = await db.from("settings").select("value").eq("key", AGREEMENT_KEY).maybeSingle();
  const v = (data?.value ?? null) as Partial<Agreement> | null;
  return v && typeof v.path === "string" && /^real-estate\/[a-z0-9-]+\.pdf$/.test(v.path) && typeof v.on === "string" ? { path: v.path, name: typeof v.name === "string" ? v.name : "Affiliate marketing agreement", on: v.on } : null;
}
