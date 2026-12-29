import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Payment } from "@/lib/buyer-form";
import type { BuyerAnswers } from "@/lib/buyer-screening";
import { isPropertyPartner } from "@/lib/properties-server";
import { decryptDoc, encryptDoc, vettingKey } from "@/lib/vetting-crypto";

// Buyer details (0085). Encrypted here before they are saved, and opened only for the partner the buyer named, or an
// admin. Every opening is in the audit log. The daily privacy job deletes them on their date.

const TABLE = "property_buyers";
const COLS = "id, partner_id, property_code, payment, filled_by, details, key_id, consent_version, consent_at, delete_on, opened_at, created_at, property_inquiries(reference_number, status)";
export type Buyer = { id: string; partner_id: string | null; property: string | null; payment: Payment; filledBy: "buyer" | "partner"; reference: string; status: string; consentAt: string; deleteOn: string; opened: boolean; at: string; answers: BuyerAnswers | null };
type Row = { id: string; partner_id: string | null; property_code: string | null; payment: Payment; filled_by: "buyer" | "partner"; details: string; key_id: string; consent_at: string; delete_on: string; opened_at: string | null; created_at: string; property_inquiries: { reference_number: string; status: string } | null };

/** False until 0085 is applied: the form then says that it opens soon. */
export async function buyersReady(db: SupabaseClient): Promise<boolean> {
  return Boolean(vettingKey()) && !(await db.from(TABLE).select("id").limit(1)).error;
}

export function lockAnswers(a: Record<string, string>): { details: string; key_id: string } | null {
  const k = vettingKey();
  return k && { details: encryptDoc(Buffer.from(JSON.stringify(a), "utf8"), k.key).toString("base64"), key_id: k.id };
}
function openAnswers(r: Row): BuyerAnswers | null {
  const k = vettingKey();
  if (!k || k.id !== r.key_id) return null;
  try { return JSON.parse(decryptDoc(Buffer.from(r.details, "base64"), k.key).toString("utf8")) as BuyerAnswers; } catch { return null; }
}
const toBuyer = (r: Row): Buyer => ({ id: r.id, partner_id: r.partner_id, property: r.property_code, payment: r.payment, filledBy: r.filled_by, reference: r.property_inquiries?.reference_number ?? "", status: r.property_inquiries?.status ?? "new", consentAt: r.consent_at, deleteOn: r.delete_on, opened: Boolean(r.opened_at), at: r.created_at, answers: openAnswers(r) });

export async function isStaff(db: SupabaseClient, userId: string): Promise<boolean> {
  return Boolean((await db.from("roles").select("role").eq("user_id", userId).in("role", ["super_admin", "admin"]).limit(1)).data?.length);
}
/** A partner's own buyers, or everyone's for an admin (`partner` null). Null when it could not be read. */
export async function listBuyers(db: SupabaseClient, partner: string | null): Promise<Buyer[] | null> {
  let q = db.from(TABLE).select(COLS).order("created_at", { ascending: false }).limit(100);
  if (partner) q = q.eq("partner_id", partner);
  const { data, error } = await q;
  return error ? null : (data as unknown as Row[]).map(toBuyer);
}
/** One buyer, for the partner they named (while still approved) or an admin. Anyone else gets null. */
export async function openBuyer(db: SupabaseClient, id: string, userId: string): Promise<Buyer | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await db.from(TABLE).select(COLS).eq("id", id).maybeSingle();
  const row = data as unknown as Row | null;
  if (!row) return null;
  const staff = await isStaff(db, userId);
  if (!staff && (row.partner_id !== userId || !(await isPropertyPartner(db, userId)))) return null;
  if (!row.opened_at && row.partner_id === userId) await db.from(TABLE).update({ opened_at: new Date().toISOString() }).eq("id", id);
  await db.from("audit_log").insert({ actor_id: userId, action: "buyer_details_open", table_name: TABLE, row_id: id, detail: { as: row.partner_id === userId ? "partner" : "admin" } });
  return toBuyer(row);
}
