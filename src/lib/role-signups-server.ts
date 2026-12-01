import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/server";
import { SIGNUP_TYPES, exactLike, signupDetails, signupKeysOf, type MySignup } from "@/lib/role-signups";

type Row = { id: string; type: string; status: string; created_at: string; data: Record<string, unknown> | null };

/**
 * The signed-in member's OWN sign-ups for the role dashboards (src/lib/role-signups.ts), newest first.
 * The form inbox (submissions) is readable only by admins (RLS), so this reads it on the server with the service key,
 * strictly limited to: this member's user_id, or (for forms sent before signing in, with no user_id) this account's
 * CONFIRMED email address. Only the columns the member may see are read: never notes, ip_hash or other people's rows.
 * Reads only, once per request. Without the service key (a local copy) it returns nothing and nothing breaks.
 */
export const mySignups = cache(async (userId: string, email: string | null, emailConfirmed: boolean): Promise<MySignup[]> => {
  const admin = createAdminClient();
  if (!admin || !userId) return [];
  const cols = "id, type, status, created_at, data";
  const [own, byEmail] = await Promise.all([
    admin.from("submissions").select(cols).eq("user_id", userId).in("type", SIGNUP_TYPES).order("created_at", { ascending: false }).limit(30),
    email && emailConfirmed
      ? admin.from("submissions").select(cols).is("user_id", null).ilike("email", exactLike(email)).in("type", SIGNUP_TYPES).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as Row[], error: null }),
  ]);
  const seen = new Set<string>();
  const rows = [...((own.error ? [] : own.data) ?? []), ...((byEmail.error ? [] : byEmail.data) ?? [])] as Row[];
  return rows
    .filter((r) => r && !seen.has(r.id) && seen.add(r.id))
    .map((r) => ({ id: r.id, type: r.type, status: r.status, created_at: r.created_at, details: signupDetails(r.data), keys: signupKeysOf(r.type, r.data) }))
    .filter((r) => r.keys.length > 0)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
});
