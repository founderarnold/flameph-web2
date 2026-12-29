import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { alertApplicant } from "@/lib/alerts-server";
import { isPropertyPartner, liveProperties } from "@/lib/properties-server";
import { firstName, readTag, referrerCode, shortName, type Referrer, type ReferralResult, type ReferralSource } from "@/lib/property-referral";
import { CODE_KEY, LICENSE_ANSWERS, agentCode, lastFour, ownLicense, partnerRole, sharerText, type PartnerRole } from "@/lib/real-estate-roles";

/** Referral partner statuses and career statuses that mean "approved". */
const REFERRALS = "corporate_h_referral_partners", CAREERS = "corporate_h_applications";
const REFERRAL_OK = ["approved", "active"], CAREER_OK = ["company_approved", "onboarded"];

/** Accredited with Mapiles, or a FLAME PH affiliate marketer. Null when the member has no approved record. */
async function recordedRole(db: SupabaseClient, userId: string): Promise<PartnerRole | null> {
  const [a, b] = await Promise.all([
    db.from(REFERRALS).select("id, application, created_at").eq("user_id", userId).in("status", REFERRAL_OK).order("created_at", { ascending: false }).limit(20),
    db.from(CAREERS).select("id, application, created_at").eq("user_id", userId).in("status", CAREER_OK).order("created_at", { ascending: false }).limit(5),
  ]);
  const rows = (d: unknown, table: string) => ((d ?? []) as { id: string; application: Record<string, unknown> | null; created_at: string }[]).map((r) => ({ answers: r.application, at: r.created_at ?? "", record: `${table}:${r.id}` }));
  return partnerRole(rows(a.data, REFERRALS), rows(b.data, CAREERS));
}
export async function partnerRoleOf(db: SupabaseClient, userId: string): Promise<PartnerRole | null> {
  const role = await recordedRole(db, userId);
  // An affiliate marketer without a saved code: the accredited partner whose invite they joined FLAME PH with.
  return role?.kind === "affiliate" && !role.code ? { ...role, code: await inviterCode(db, userId) } : role;
}

/**
 * May this member bring Mapiles properties in and put them on a MarketplacePH storefront? Owner, 29 Dec 2026: admins and
 * approved, accredited Mapiles sales members only. Affiliate marketers keep their own links; the public only sees and asks.
 */
export async function isAccreditedSeller(db: SupabaseClient, userId: string): Promise<boolean> {
  if (!(await isPropertyPartner(db, userId))) return false;
  const [{ data: staff }, role] = await Promise.all([db.from("roles").select("role").eq("user_id", userId).in("role", ["super_admin", "admin"]).limit(1), recordedRole(db, userId)]);
  return Boolean(staff?.length) || role?.kind === "accredited";
}

/** The Mapiles agent code of the accredited partner who invited this member to FLAME PH, if any. */
export async function inviterCode(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await db.from("profiles").select("referred_by").eq("id", userId).maybeSingle();
  if (!data?.referred_by || data.referred_by === userId || !(await isPropertyPartner(db, data.referred_by))) return null;
  const by = await recordedRole(db, data.referred_by);
  return by?.kind === "accredited" ? by.code : null;
}
/** Is another approved partner already using this Mapiles code as their own? */
export const codeInUse = async (db: SupabaseClient, code: string | undefined, userId: string) => Boolean(code) && (await membersWithCode(db, code!)).some((u) => u !== userId);

/** Approved members whose own Mapiles agent code this is. Normally one. */
export async function membersWithCode(db: SupabaseClient, code: string): Promise<string[]> {
  const [a, b] = await Promise.all([
    db.from(REFERRALS).select("user_id").eq("application->>mapiles_code", code).in("status", REFERRAL_OK).not("user_id", "is", null).order("created_at").limit(5),
    db.from(CAREERS).select("user_id").eq("application->>mapiles_code", code).in("status", CAREER_OK).not("user_id", "is", null).order("created_at").limit(5),
  ]);
  return [...new Set([...(a.data ?? []), ...(b.data ?? [])].map((r) => r.user_id as string))];
}

/**
 * The approved partner behind a link, or null: ?ref= with an accredited partner's Mapiles agent code, or ?by= with a
 * member code. An ordinary member's code, or a Mapiles code nobody here has, does nothing. `agent` is the whole Mapiles
 * code the link comes from, for our records.
 */
export async function findReferrer(db: SupabaseClient, code: unknown): Promise<(Referrer & { id: string; agent: string | null }) | null> {
  const tag = referrerCode(code);
  if (!tag) return null;
  const { member, agent, digits } = readTag(tag);
  const ids = agent ? await membersWithCode(db, agent) : [];
  if (agent && !ids.length) return null;
  const find = db.from("profiles").select("id, full_name, status");
  const { data } = await (agent ? find.eq("id", ids[0]) : find.eq("member_code", member!)).maybeSingle();
  if (!data || (data.status && data.status !== "active") || !(await isPropertyPartner(db, data.id))) return null;
  const role = await partnerRoleOf(db, data.id);
  if (agent && (role?.kind !== "accredited" || role.code !== agent)) return null;
  // The last 4 digits in an affiliate marketer's link: the agent who invited them, or the agent of a property on the website.
  let from = role?.code ?? null;
  if (digits && role?.kind !== "accredited" && (!from || lastFour(from) !== digits)) {
    const listed = [...new Set((await liveProperties()).flatMap((p) => agentCode(p.facts?.source_ref) ?? []))].filter((c) => lastFour(c) === digits);
    if (listed.length === 1) from = listed[0];
  }
  return { id: data.id, code: tag, agent: from, name: shortName(data.full_name), title: role ? sharerText({ kind: role.kind, title: role.title, agent: from, license: role.license }) : "Referral partner" };
}

/** Saves a partner's missing Mapiles code in their approved application. Once saved, only an admin changes it. */
export async function saveAgentCode(db: SupabaseClient, userId: string, pasted: unknown): Promise<"ok" | "code" | "taken" | "failed"> {
  const code = agentCode(pasted);
  if (!code) return "code";
  const role = await partnerRoleOf(db, userId);
  const [table, id] = (role?.record ?? "").split(":");
  if (!role || role.code || (table !== REFERRALS && table !== CAREERS)) return "failed";
  if (role.kind === "accredited" && (await membersWithCode(db, code)).some((u) => u !== userId)) return "taken";
  const { data } = await db.from(table).select("application").eq("id", id).maybeSingle();
  if (!data) return "failed";
  const application = { ...(data.application as Record<string, unknown> | null), [CODE_KEY[role.kind]]: code };
  const { error } = await db.from(table).update({ application, updated_at: new Date().toISOString() }).eq("id", id);
  return error ? "failed" : "ok";
}

/**
 * An accredited partner's own PRC license, beside the license of Dr. Joliber Mapiles. It shows on their posts only after
 * an admin checks it with the PRC, so every change takes the check off again. `none` removes it.
 */
export async function saveOwnLicense(db: SupabaseClient, userId: string, v: { kind: unknown; no: unknown; until: unknown }): Promise<"ok" | "license" | "failed"> {
  const role = await recordedRole(db, userId);
  const [table, id] = (role?.record ?? "").split(":");
  if (role?.kind !== "accredited" || (table !== REFERRALS && table !== CAREERS)) return "failed";
  const next = v.kind === LICENSE_ANSWERS.none ? null : ownLicense({ own_license: v.kind, own_prc_no: v.no, own_prc_until: v.until });
  if (v.kind !== LICENSE_ANSWERS.none && (!next || next.until < new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10))) return "license";
  const { data } = await db.from(table).select("application").eq("id", id).maybeSingle();
  if (!data) return "failed";
  const application = { ...(data.application as Record<string, unknown> | null), own_license: v.kind, own_prc_no: next?.no ?? null, own_prc_until: next?.until ?? null, own_prc_checked: null };
  const { error } = await db.from(table).update({ application, updated_at: new Date().toISOString() }).eq("id", id);
  return error ? "failed" : "ok";
}

const URL_MINE = "/account/referrals";

/**
 * Saves one introduction and tells the partner. The request or chat itself is already saved, so a problem here (or a
 * database without 0084) never stops the buyer or seller. `quiet`: another notice already tells the partner. Returns the result, or null when nothing was recorded.
 */
export async function recordReferral(db: SupabaseClient, r: { referrer: string; source: ReferralSource; inquiry?: string; client?: string; property?: string | null; clientName?: string | null; quiet?: boolean }): Promise<ReferralResult | null> {
  try {
    const { data, error } = await db.rpc("property_referral_add", { p_referrer: r.referrer, p_source: r.source, p_inquiry: r.inquiry ?? null, p_client: r.client ?? null, p_property: r.property ?? null });
    if (error) { console.error("[referral] not recorded:", error.message); return null; }
    const row = (Array.isArray(data) ? data[0] : data) as { id: string; result: ReferralResult } | undefined;
    if (!row?.id) return null;
    if (r.source !== "form" && !r.quiet) {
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
