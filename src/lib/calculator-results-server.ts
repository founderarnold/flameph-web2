import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { SavedResult } from "@/lib/calculator-results";
import { CALCULATOR_GROUPS } from "@/lib/calculators";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A result its owner chose to share (0062), read with the server key. Never the owner's name or email. */
export async function loadSharedResult(id: string): Promise<(SavedResult & { calculatorTitle: string }) | null> {
  if (!UUID.test(id)) return null;
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin.from("calculator_results").select("id, calculator, title, lang, inputs, outputs, shared, created_at")
    .eq("id", id).eq("shared", true).maybeSingle();
  if (!data) return null;
  const calc = CALCULATOR_GROUPS.flatMap((g) => g.items).find((c) => c.id === data.calculator);
  return { ...(data as SavedResult), calculatorTitle: calc?.title ?? "Business calculator" };
}
