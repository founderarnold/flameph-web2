import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "super_admin" | "admin" | "chapter_leader" | "editor"
  // Partner accreditation (0031). They open only Admin > Partners; none of them is a moderator or content editor.
  | "chapter_coordinator" | "chapter_tester" | "national_reviewer" | "finance";
export const PARTNER_ROLES = ["chapter_coordinator", "chapter_tester", "national_reviewer", "finance"] as const;
export const ALL_ROLES: Role[] = ["super_admin", "admin", "chapter_leader", "editor", ...PARTNER_ROLES];

/**
 * The signed-in user, once per request: the root layout, the page and its helpers share one call to the sign-in server
 * (speed, 22 Dec 2026: each call is a trip to the database; before this a member page asked two or three times).
 */
/** One Supabase client per request, so the page's reads share the sign-in that getUser checks (and any token refresh). */
export const requestClient = cache(createClient);

const signedInUser = cache(async () => {
  const supabase = await requestClient();
  if (!supabase) return { supabase: null, user: null };
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user ?? null };
});

export const getSession = cache(async () => {
  const { supabase, user } = await signedInUser();
  if (!supabase) return { supabase: null, user: null, roles: [] as Role[] };
  let roles: Role[] = [];
  if (user) {
    const { data: r } = await supabase.from("roles").select("role").eq("user_id", user.id);
    roles = (r ?? []).map((x) => x.role as Role);
  }
  return { supabase, user, roles };
});

export async function requireUser(next = "/account") {
  const s = await getSession();
  if (!s.user || !s.supabase) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { ...s, user: s.user!, supabase: s.supabase! };
}

export const isAdminRole = (roles: Role[]) => roles.some((r) => r === "super_admin" || r === "admin");
/** Shows the Admin link. Chapter testers work outside Admin, in Become a Partner > Sample tests (/partner-us/samples, Step 5);
 *  finance opens Admin > Partners > Commissions (Step 4). */
export const isStaffRole = (roles: Role[]) => roles.some((r) => r !== "chapter_tester");

export async function requireStaff(allowed: Role[] = ["super_admin", "admin", "editor", "chapter_leader"]) {
  const s = await requireUser("/admin");
  if (!s.roles.some((r) => allowed.includes(r))) redirect("/account?denied=1");
  return s;
}
