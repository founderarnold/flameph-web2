import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { staffIds } from "@/lib/alerts-server";
import { phMobile } from "@/lib/followups";
import { notify } from "@/lib/notify";
import { manilaToday, type Property } from "@/lib/properties";
import { isPropertyPartner } from "@/lib/properties-server";
import { whoAnswers } from "@/lib/property-chat-server";
import { firstName, shortName } from "@/lib/property-referral";
import { findReferrer, recordReferral } from "@/lib/property-referral-server";
import { decryptDoc, encryptDoc, vettingKey } from "@/lib/vetting-crypto";
import { HOST_TEAM, MOVES, OPEN, OPEN_MAX, TEXT_MAX, addDays, noticeText, reminderRun, reminderText, whenText, type Move, type Part, type ReminderKind, type ViewingStatus } from "@/lib/viewings";
import { canMessageMembers } from "@/lib/workshops-server";

// Book a viewing (0087). The buyer's name and number and both notes are encrypted here, and only the host and the buyer
// of a viewing can open them. An admin sees the list without them.

const TABLE = "property_viewings";
const COLS = "id, property_code, host_id, buyer_id, status, day, part, at_time, ended_by, details, key_id, created_at, updated_at";
export const VIEWINGS_PATH = "/account/viewings";
type Details = { name?: string; mobile?: string; note?: string; place?: string; say?: string };
type Row = { id: string; property_code: string; host_id: string; buyer_id: string; status: ViewingStatus; day: string; part: Part; at_time: string | null; ended_by: "host" | "buyer" | null; details: string; key_id: string; created_at: string; updated_at: string };
export type Viewing = { id: string; code: string; host: string; buyer: string; status: ViewingStatus; day: string; part: Part; at: string | null; endedBy: "host" | "buyer" | null; created: string } & Details;

function lock(d: Details): { details: string; key_id: string } | null {
  const k = vettingKey();
  return k && { details: encryptDoc(Buffer.from(JSON.stringify(d), "utf8"), k.key).toString("base64"), key_id: k.id };
}
function open(r: Pick<Row, "details" | "key_id">): Details | null {
  const k = vettingKey();
  if (!k || k.id !== r.key_id) return null;
  try { return JSON.parse(decryptDoc(Buffer.from(r.details, "base64"), k.key).toString("utf8")) as Details; } catch { return null; }
}
const toViewing = (r: Row, details: Details = {}): Viewing => ({ id: r.id, code: r.property_code, host: r.host_id, buyer: r.buyer_id, status: r.status, day: r.day, part: r.part, at: r.at_time?.slice(0, 5) ?? null, endedBy: r.ended_by, created: r.created_at, ...details });

/** False until 0087 is applied: the property page then offers the question box only. */
export async function viewingsReady(db: SupabaseClient): Promise<boolean> {
  return Boolean(vettingKey()) && !(await db.from(TABLE).select("id").limit(1)).error;
}

/** People blocked either way never meet through a viewing. */
async function blocked(db: SupabaseClient, a: string, b: string): Promise<boolean> {
  const { data } = await db.from("member_blocks").select("blocker_id").or(`and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`).limit(1);
  return Boolean(data?.length);
}

/**
 * Who shows this property: the partner whose link the buyer opened, else whoever posted it. When that person can't, the
 * FLAME PH team. The buyer agreed to exactly these people, so it never goes to anyone else.
 */
async function hostFor(db: SupabaseClient, p: Property, buyer: string, by: string | undefined): Promise<{ id: string; referred: boolean } | null> {
  const from = by ? await findReferrer(db, by) : null, poster = by ? undefined : (await whoAnswers(db, p)).find((x) => x.kind !== "business");
  const line = [...(from ? [{ id: from.id, referred: true }] : []), ...(poster ? [{ id: poster.id, referred: false }] : []), ...(await staffIds()).map((id) => ({ id, referred: false }))];
  for (const h of line) if (h.id !== buyer && !(await blocked(db, h.id, buyer)) && (await isPropertyPartner(db, h.id))) return h;
  return null;
}

/** The host's name on the property page, from whoAnswers(). */
export const hostName = (people: { kind: string; name: string }[]) => people.find((x) => x.kind !== "business")?.name ?? HOST_TEAM;

export type AskResult = "ok" | "open" | "many" | "mobile" | "nobody" | "failed";
export async function askForViewing(db: SupabaseClient, p: Property, buyer: string, v: { day: string; part: Part; mobile: string; note: string; by?: string }): Promise<AskResult> {
  const mobile = phMobile(v.mobile);
  if (!mobile) return "mobile";
  await closePast(db, buyer);
  const { data: mine, error: off } = await db.from(TABLE).select("property_code").eq("buyer_id", buyer).in("status", OPEN);
  if (off) return "failed";
  if ((mine ?? []).some((r) => r.property_code === p.code)) return "open";
  if ((mine ?? []).length >= OPEN_MAX) return "many";
  const [host, { data: me }] = await Promise.all([hostFor(db, p, buyer, v.by), db.from("profiles").select("full_name").eq("id", buyer).maybeSingle()]);
  if (!host) return "nobody";
  const kept = lock({ name: me?.full_name?.trim().slice(0, 80) || "A member", mobile, note: v.note.trim().slice(0, TEXT_MAX) || undefined });
  if (!kept) return "failed";
  const { data, error } = await db.from(TABLE).insert({ property_code: p.code, host_id: host.id, buyer_id: buyer, day: v.day, part: v.part, ...kept }).select("id").single();
  if (error) return error.code === "23505" ? "open" : "failed";
  // The same record as a question from the partner's link. The viewing notice below already tells the partner.
  if (host.referred) await recordReferral(db, { referrer: host.id, source: "chat", client: buyer, property: p.code, clientName: me?.full_name, quiet: true });
  await tell(host.id, "host", noticeText("ask", "buyer", p.code, whenText({ day: v.day, part: v.part, at: null })), data.id);
  return "ok";
}

const tell = (to: string, as: "host" | "buyer", t: { title: string; body: string }, id: string) =>
  canMessageMembers() ? notify(to, as === "host" ? "leads" : "applications", { ...t, url: `${VIEWINGS_PATH}#v-${id}`, tag: `viewing-${id}`, email: { subject: t.title, text: t.body } }) : Promise.resolve(null);

/** One button press. The status it starts from is checked again while saving, so two people can't both win. */
export async function moveViewing(db: SupabaseClient, me: string, id: string, move: Move, v: { day?: string | null; at?: string | null; place?: string; say?: string }): Promise<"ok" | "changed" | "failed"> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return "failed";
  const { data } = await db.from(TABLE).select(COLS).eq("id", id).maybeSingle();
  const row = data as Row | null, as = row?.host_id === me ? "host" : row?.buyer_id === me ? "buyer" : null, rule = MOVES[move];
  if (!row || !as || !rule.by.includes(as)) return "failed";
  if (as === "host" && !(await isPropertyPartner(db, me))) return "failed";
  if (!rule.from.includes(row.status) || row.day < manilaToday()) return "changed";
  if ((move === "confirm" || move === "offer") && !v.at) return "failed";
  if (move === "offer" && !v.day) return "failed";
  const was = open(row);
  // Details this key can't open are never written over.
  if (!was) return "failed";
  const place = v.place?.trim().slice(0, TEXT_MAX), say = v.say?.trim().slice(0, TEXT_MAX);
  const kept = lock({ ...was, ...(as === "host" ? { place: place || was.place, say: say || undefined } : {}) });
  if (!kept) return "failed";
  const newTime = move === "confirm" || move === "offer";
  const patch = { ...kept, status: rule.to, updated_at: new Date().toISOString(), ...(newTime ? { at_time: v.at, told_before_at: null, told_today_at: null } : {}), ...(move === "offer" ? { day: v.day, part: (v.at ?? "") < "12:00" ? "morning" : "afternoon" } : {}), ...(rule.to === "cancelled" || rule.to === "declined" ? { ended_by: as } : {}) };
  const { data: saved, error } = await db.from(TABLE).update(patch).eq("id", row.id).eq("status", row.status).eq("updated_at", row.updated_at).select(COLS).maybeSingle();
  if (error) return "failed";
  if (!saved) return "changed";
  const now = toViewing(saved as Row);
  if (rule.to === "confirmed") await db.from("property_referrals").update({ chat_status: "site_visit", updated_at: new Date().toISOString() }).eq("source", "chat").eq("client_id", row.buyer_id).eq("property_code", row.property_code).in("chat_status", ["new", "reviewing", "contacted", "matching"]);
  await tell(as === "host" ? row.buyer_id : row.host_id, as === "host" ? "buyer" : "host", noticeText(move, as, row.property_code, whenText(now)), row.id);
  return "ok";
}

/** Everything this member hosts or asked for, with names. Null when it could not be read (or before 0087). */
export async function myViewings(db: SupabaseClient, me: string): Promise<{ hosting: Viewing[]; asked: Viewing[]; names: Map<string, string> } | null> {
  const { data, error } = await db.from(TABLE).select(COLS).or(`host_id.eq.${me},buyer_id.eq.${me}`).order("day").limit(300);
  if (error) return null;
  const all = ((data ?? []) as Row[]).map((r) => toViewing(r, open(r) ?? {}));
  return { hosting: all.filter((v) => v.host === me), asked: all.filter((v) => v.buyer === me), names: await namesOf(db, all.map((v) => v.host)) };
}
async function namesOf(db: SupabaseClient, list: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(list)];
  const { data } = ids.length ? await db.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  return new Map(((data ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, shortName(p.full_name)]));
}

/** For the top of the follow-up list: open viewings this partner hosts, soonest first. Empty before 0087. */
export async function hostedSoon(db: SupabaseClient, host: string): Promise<Viewing[]> {
  const { data } = await db.from(TABLE).select(COLS).eq("host_id", host).in("status", OPEN).gte("day", manilaToday()).order("day").limit(20);
  return ((data ?? []) as Row[]).map((r) => toViewing(r, { name: firstName(open(r)?.name) }));
}

/** Admin: every viewing without phone numbers or notes. Null before 0087. */
export async function allViewings(db: SupabaseClient): Promise<{ list: Viewing[]; names: Map<string, string> } | null> {
  const { data, error } = await db.from(TABLE).select(COLS).order("day", { ascending: false }).limit(200);
  if (error) return null;
  const list = ((data ?? []) as Row[]).map((r) => toViewing(r));
  return { list, names: await namesOf(db, list.flatMap((v) => [v.host, v.buyer])) };
}

/** A day that passed: confirmed viewings are done, the others lapsed. Then the buyer may ask for the property again. */
async function closePast(db: SupabaseClient, buyer?: string): Promise<void> {
  const today = manilaToday();
  for (const [from, to] of [[["confirmed"], "done"], [["asked", "offered"], "lapsed"]] as const) {
    const q = db.from(TABLE).update({ status: to }).in("status", [...from]).lt("day", today);
    await (buyer ? q.eq("buyer_id", buyer) : q);
  }
}

/** Twice a day (5 PM and 7 AM Manila): reminds the host and the buyer once each, and closes past days. */
export async function runViewingReminders(db: SupabaseClient, now = new Date()): Promise<{ run: string; viewings: number; waiting: number }> {
  const today = manilaToday(now), run = reminderRun(now), out = { run, viewings: 0, waiting: 0 };
  await closePast(db);
  if (!canMessageMembers()) return out;
  const send = async (kind: ReminderKind, column: "told_before_at" | "told_today_at" | "told_waiting_at") => {
    let q = db.from(TABLE).select(COLS).is(column, null).limit(1000);
    q = kind === "waiting" ? q.eq("status", "asked").gte("day", today).lt("created_at", new Date(now.getTime() - 6 * 3600e3).toISOString()) : q.eq("status", "confirmed").eq("day", kind === "today" ? today : addDays(today, 1));
    let n = 0;
    for (const r of ((await q).data ?? []) as Row[]) {
      // Marked first, so a second run never reminds twice.
      const { data: mine } = await db.from(TABLE).update({ [column]: now.toISOString() }).eq("id", r.id).eq("status", r.status).is(column, null).select("id");
      if (!mine?.length) continue;
      const v = toViewing(r), t = reminderText(kind, v.code, v);
      await tell(v.host, "host", t, v.id);
      if (kind !== "waiting") await tell(v.buyer, "buyer", t, v.id);
      n++;
    }
    return n;
  };
  if (run === "evening") out.viewings = await send("before", "told_before_at");
  else { out.viewings = await send("today", "told_today_at"); out.waiting = await send("waiting", "told_waiting_at"); }
  return out;
}
