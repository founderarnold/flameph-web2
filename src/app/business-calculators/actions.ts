"use server";
import { createClient } from "@/lib/supabase/server";
import { CALC_PLUS_MIN, cleanResult, MAX_SAVED, sharedResultPath, type SavedResult } from "@/lib/calculator-results";
import { CALCULATOR_GROUPS } from "@/lib/calculators";

// Calculators Plus (0062). Every rule is also enforced by the database: only the member's own rows, 100 points earned
// in total to save, at most 60 saved results.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KNOWN = new Set(CALCULATOR_GROUPS.flatMap((g) => g.items.map((c) => c.id)));
const COLS = "id, calculator, title, lang, inputs, outputs, shared, created_at";

async function member() {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ? { supabase, user: data.user } : null;
}

export type SaveResult = { ok: true; saved: SavedResult } | { ok: false; error: string };

export async function saveCalcResult(raw: unknown, title: string): Promise<SaveResult> {
  const m = await member();
  if (!m) return { ok: false, error: "Please sign in again." };
  const r = cleanResult(raw);
  if (!r || !KNOWN.has(r.calculator)) return { ok: false, error: "There is no result to save yet. Fill in the calculator first." };
  const name = (typeof title === "string" ? title : "").replace(/\s+/g, " ").trim().slice(0, 80) || "My result";
  const { data: pts } = await m.supabase.rpc("member_points");
  const earned = Number((Array.isArray(pts) ? pts[0] : pts)?.earned ?? 0);
  if (earned < CALC_PLUS_MIN) return { ok: false, error: `Saving results unlocks at ${CALC_PLUS_MIN} points. You have ${earned}.` };
  const { count } = await m.supabase.from("calculator_results").select("id", { count: "exact", head: true }).eq("user_id", m.user.id);
  if ((count ?? 0) >= MAX_SAVED) return { ok: false, error: `You have ${MAX_SAVED} saved results. Delete one to save another.` };
  const { data, error } = await m.supabase.from("calculator_results")
    .insert({ user_id: m.user.id, calculator: r.calculator, title: name, lang: r.lang, inputs: r.inputs, outputs: r.outputs })
    .select(COLS).single();
  if (error || !data) return { ok: false, error: "That didn't save. Please try again." };
  return { ok: true, saved: data as SavedResult };
}

export async function deleteCalcResult(id: string): Promise<boolean> {
  const m = await member();
  if (!m || !UUID.test(String(id))) return false;
  const { error } = await m.supabase.from("calculator_results").delete().eq("id", id).eq("user_id", m.user.id);
  return !error;
}

/** Turns sharing on and returns the result's own address, or null. */
export async function shareCalcResult(id: string): Promise<string | null> {
  const m = await member();
  if (!m || !UUID.test(String(id))) return null;
  const { error } = await m.supabase.rpc("share_calculator_result", { p_id: id, p_on: true });
  return error ? null : sharedResultPath(id);
}

export async function stopSharingCalcResult(id: string): Promise<boolean> {
  const m = await member();
  if (!m || !UUID.test(String(id))) return false;
  const { error } = await m.supabase.rpc("share_calculator_result", { p_id: id, p_on: false });
  return !error;
}
