import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PAYMENTS } from "@/lib/buyer-form";
import { listBuyers } from "@/lib/buyers-server";
import { KEEP_DAYS, NOTE_MAX, PEOPLE_MAX, addDays, phMobile, readKey, reminderText, type FollowItem } from "@/lib/followups";
import { notify } from "@/lib/notify";
import { manilaToday } from "@/lib/properties";
import { isPropertyPartner } from "@/lib/properties-server";
import { PROGRESS, SOURCE_TEXT, firstName, type ReferralSource } from "@/lib/property-referral";
import { decryptDoc, encryptDoc, vettingKey } from "@/lib/vetting-crypto";
import { canMessageMembers } from "@/lib/workshops-server";

// A partner's follow-up list (0086). It adds a date and a note to people the partner already sees: buyers (0085) and
// introductions (0084), and lets them write down a person who agreed. Notes and written-down people are encrypted here.

const TABLE = "partner_followups", CLOSED = "closed";
export const FOLLOW_PATH = "/account/follow-ups";
type Details = { note?: string; name?: string; mobile?: string; need?: string };
type Row = { id: string; buyer_id: string | null; referral_id: string | null; details: string | null; key_id: string | null; next_on: string | null; done_at: string | null; created_at: string };

function lock(d: Details): { details: string; key_id: string } | null {
  const k = vettingKey();
  return k && { details: encryptDoc(Buffer.from(JSON.stringify(d), "utf8"), k.key).toString("base64"), key_id: k.id };
}
function open(r: Pick<Row, "details" | "key_id"> | null | undefined): Details {
  const k = vettingKey();
  if (!r?.details || !k || k.id !== r.key_id) return {};
  try { return JSON.parse(decryptDoc(Buffer.from(r.details, "base64"), k.key).toString("utf8")) as Details; } catch { return {}; }
}

/** Everyone this partner can follow up. `ready` is false until 0086 is applied: the list shows, without dates. Null when it could not be read. */
export async function listFollowups(db: SupabaseClient, partner: string): Promise<{ ready: boolean; items: FollowItem[] } | null> {
  const [saved, buyers, refs] = await Promise.all([
    db.from(TABLE).select("id, buyer_id, referral_id, details, key_id, next_on, done_at, created_at").eq("partner_id", partner).limit(1000),
    listBuyers(db, partner),
    db.from("property_referrals").select("id, source, client_id, inquiry_id, property_code, chat_status, created_at, property_inquiries(name, status, requirement)")
      .eq("referrer_id", partner).eq("result", "counted").order("created_at", { ascending: false }).limit(200),
  ]);
  if (!buyers || refs.error) return null;
  const rows = (saved.data ?? []) as Row[];
  const plan = (r: Row | undefined, status: string) => ({ next_on: r?.next_on ?? null, done: Boolean(r?.done_at) || (status === CLOSED && !r?.next_on), note: open(r).note ?? "" });

  const items: FollowItem[] = buyers.map((b) => ({ key: `b:${b.id}`, kind: "b", name: firstName(b.answers?.name), what: `Sent the buyer form · ${PAYMENTS[b.payment]}`, at: b.at, property: b.property, ...plan(rows.find((r) => r.buyer_id === b.id), b.status) }));
  type Ref = { id: string; source: ReferralSource; client_id: string | null; inquiry_id: string | null; property_code: string | null; chat_status: string; created_at: string; property_inquiries: { name: string | null; status: string; requirement: Record<string, unknown> | null } | null };
  const list = (refs.data ?? []) as unknown as Ref[];
  // A buyer form that came through the partner's link is one person, not two.
  const { data: forms } = list.length ? await db.from("property_buyers").select("inquiry_id").eq("partner_id", partner) : { data: [] };
  const shown = new Set((forms ?? []).map((f) => f.inquiry_id as string));
  const ids = [...new Set(list.flatMap((r) => (r.client_id ? [r.client_id] : [])))];
  const { data: people } = ids.length ? await db.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const names = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));
  for (const r of list) {
    if (r.inquiry_id && shown.has(r.inquiry_id)) continue;
    const q = r.property_inquiries, owner = q?.requirement?.owner_name, status = q?.status ?? r.chat_status;
    items.push({
      key: `r:${r.id}`, kind: "r", source: r.source, chat: r.source === "chat" ? r.client_id : null, property: r.property_code, at: r.created_at,
      name: r.source === "form" && typeof owner === "string" && owner ? owner : firstName(q ? q.name : names.get(r.client_id ?? "")),
      what: `${SOURCE_TEXT[r.source]} · ${PROGRESS[status] ?? "In progress"}`, ...plan(rows.find((x) => x.referral_id === r.id), status),
    });
  }
  for (const r of rows) {
    if (r.buyer_id || r.referral_id) continue;
    const d = open(r);
    items.push({ key: `o:${r.id}`, kind: "o", name: d.name || "Someone", what: d.need || "Written down by you", mobile: d.mobile, at: r.created_at, next_on: r.next_on, done: Boolean(r.done_at), note: d.note ?? "" });
  }
  return { ready: !saved.error && Boolean(vettingKey()), items };
}

/** Is this buyer, introduction or person really on this partner's list? */
async function mine(db: SupabaseClient, partner: string, key: { kind: string; id: string }): Promise<{ ok: boolean; row: Row | null }> {
  const cols = "id, buyer_id, referral_id, details, key_id, next_on, done_at, created_at";
  if (key.kind === "o") {
    const { data } = await db.from(TABLE).select(cols).eq("id", key.id).eq("partner_id", partner).is("buyer_id", null).is("referral_id", null).maybeSingle();
    return { ok: Boolean(data), row: data as Row | null };
  }
  const [has, row] = await Promise.all([
    key.kind === "b" ? db.from("property_buyers").select("id").eq("id", key.id).eq("partner_id", partner).maybeSingle() : db.from("property_referrals").select("id").eq("id", key.id).eq("referrer_id", partner).maybeSingle(),
    db.from(TABLE).select(cols).eq(key.kind === "b" ? "buyer_id" : "referral_id", key.id).eq("partner_id", partner).maybeSingle(),
  ]);
  return { ok: Boolean(has.data), row: row.data as Row | null };
}

/** Saves the next date (null means none, undefined keeps the one it has), the note, and whether the partner is finished with this person. */
export async function saveFollowup(db: SupabaseClient, partner: string, rawKey: unknown, v: { next: string | null | undefined; note: string; done: boolean }): Promise<boolean> {
  const key = readKey(rawKey);
  if (!key) return false;
  const { ok, row } = await mine(db, partner, key);
  if (!ok) return false;
  const now = new Date().toISOString(), was = open(row), note = v.note.trim().slice(0, NOTE_MAX);
  // Details this key can't open are left as they are, never written over.
  const unreadable = Boolean(row?.details) && !Object.keys(was).length;
  if (unreadable && (note || key.kind === "o")) return false;
  const next: Details = { ...was, note: note || undefined };
  const kept = Object.values(next).some(Boolean) ? lock(next) : { details: null, key_id: null };
  if (!kept) return false;
  const patch = { ...(unreadable ? {} : kept), ...(v.done ? { next_on: null } : v.next === undefined ? {} : { next_on: v.next, reminded_on: null }), done_at: v.done ? now : null, updated_at: now, ...(key.kind === "o" ? { delete_on: addDays(manilaToday(), KEEP_DAYS) } : {}) };
  const { error } = row
    ? await db.from(TABLE).update(patch).eq("id", row.id).eq("partner_id", partner)
    : await db.from(TABLE).insert({ partner_id: partner, [key.kind === "b" ? "buyer_id" : "referral_id"]: key.id, ...patch });
  return !error;
}

/** Writes down a person who agreed. Returns the reason when it was not saved. */
export async function addPerson(db: SupabaseClient, partner: string, v: { name: string; mobile: string; need: string; next: string | null; agreed: boolean }): Promise<"ok" | "name" | "mobile" | "agree" | "full" | "failed"> {
  const name = v.name.trim().slice(0, 80), mobile = v.mobile.trim() ? phMobile(v.mobile) : "";
  if (!name) return "name";
  if (mobile === null) return "mobile";
  if (!v.agreed) return "agree";
  const { count } = await db.from(TABLE).select("id", { count: "exact", head: true }).eq("partner_id", partner).not("agreed_at", "is", null);
  if ((count ?? 0) >= PEOPLE_MAX) return "full";
  const kept = lock({ name, ...(mobile ? { mobile } : {}), need: v.need.trim().slice(0, 200) || undefined });
  if (!kept) return "failed";
  const now = new Date().toISOString();
  const { error } = await db.from(TABLE).insert({ partner_id: partner, ...kept, agreed_at: now, updated_at: now, next_on: v.next ?? manilaToday(), delete_on: addDays(manilaToday(), KEEP_DAYS) });
  return error ? "failed" : "ok";
}

export async function removePerson(db: SupabaseClient, partner: string, rawKey: unknown): Promise<boolean> {
  const key = readKey(rawKey);
  if (key?.kind !== "o") return false;
  const { data, error } = await db.from(TABLE).delete().eq("id", key.id).eq("partner_id", partner).is("buyer_id", null).is("referral_id", null).select("id");
  return !error && Boolean(data?.length);
}

/**
 * Once a day (7 AM Manila): one reminder per partner with someone due. A person is counted once per date, so a late
 * one does not ring every morning. No names in the alert. Someone who is no longer an approved partner gets none.
 */
export async function runFollowupReminders(db: SupabaseClient): Promise<{ partners: number; people: number; deleted: number }> {
  const today = manilaToday();
  const { data: old } = await db.from(TABLE).delete().lte("delete_on", today).select("id");
  const { data } = await db.from(TABLE).select("id, partner_id, next_on, reminded_on").is("done_at", null).lte("next_on", today).order("next_on").limit(5000);
  const due = ((data ?? []) as { id: string; partner_id: string; next_on: string; reminded_on: string | null }[]).filter((r) => !r.reminded_on || r.reminded_on < r.next_on);
  const by = new Map<string, string[]>();
  for (const r of due) by.set(r.partner_id, [...(by.get(r.partner_id) ?? []), r.id]);
  let partners = 0, people = 0;
  if (!canMessageMembers()) return { partners, people, deleted: old?.length ?? 0 };
  for (const [partner, ids] of by) {
    if (!(await isPropertyPartner(db, partner))) continue;
    // Marked first, so a second run on the same day never rings twice.
    const { data: marked, error } = await db.from(TABLE).update({ reminded_on: today }).in("id", ids).select("id");
    if (error || !marked?.length) continue;
    const t = reminderText(marked.length);
    await notify(partner, "leads", { ...t, url: FOLLOW_PATH, tag: "follow-ups", email: { subject: t.title, text: t.body } });
    partners++; people += marked.length;
  }
  return { partners, people, deleted: old?.length ?? 0 };
}
