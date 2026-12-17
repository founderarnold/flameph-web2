import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { mySignups } from "@/lib/role-signups-server";
import { signupKeys, type SignupKey } from "@/lib/role-signups";

/**
 * What the header, bottom bar and phone menu know about a member that rarely changes: name, photo, tier, email
 * confirmation, partner accreditation, whether they own (and have verified) a business, and their own role sign-ups.
 * Navigation Phase 9 (6 Dec 2026): read once and kept for 60 seconds per member, instead of 6 database reads on every
 * page. Live numbers (unread messages, inbox count, newest post) are NOT kept here: they stay fresh on every page.
 *
 * It reads with the server key, strictly limited to this one member's own rows (the id comes from the verified sign-in,
 * never from the page), and only the columns the menu shows. The member's own changes (profile, photo, business listing,
 * sign-up forms) clear it at once through refreshMemberShell(); a team decision (partner accreditation, business
 * verification, sign-up approval) shows within a minute. It never decides access: every page still checks for itself.
 */
export type ShellFacts = {
  profile: { full_name: string | null; avatar_path: string | null; tier: string | null; email_verified_at: string | null; member_code?: string | null } | null;
  partner: { status: string | null; categories: string[] | null } | null;
  ownsBusiness: boolean;
  vetted: boolean;
  signups: SignupKey[];
};

export const shellTag = (userId: string) => `member-shell:${userId}`;

async function readFacts(userId: string, email: string | null, emailConfirmed: boolean): Promise<ShellFacts | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const [profile, partner, owned, signups] = await Promise.all([
    admin.from("profiles").select("full_name, avatar_path, tier, email_verified_at, member_code").eq("id", userId).maybeSingle(),
    admin.from("partner_profiles").select("status, categories").eq("user_id", userId).maybeSingle(),
    // One read answers both "owns a business" (My Workspaces) and "verified business" (the same rule as is_vetted():
    // a business of theirs that is verified and approved).
    admin.from("businesses").select("verified, verification_status").eq("owner_id", userId).limit(50),
    mySignups(userId, email, emailConfirmed).catch(() => []),
  ]);
  // A failed read is not kept: the next page tries again.
  if (profile.error) throw new Error(`member shell: ${profile.error.code ?? "read failed"}`);
  const rows = (owned.error ? [] : owned.data ?? []) as { verified?: boolean | null; verification_status?: string | null }[];
  return {
    profile: (profile.data ?? null) as ShellFacts["profile"],
    partner: (partner.error ? null : partner.data ?? null) as ShellFacts["partner"],
    ownsBusiness: rows.length > 0,
    vetted: rows.some((b) => b.verified === true && b.verification_status === "approved"),
    signups: signupKeys(signups),
  };
}

/** The member's facts, from the 60-second store when there; null when the server key is missing (a local copy). */
export async function shellFacts(userId: string, email: string | null, emailConfirmed: boolean): Promise<ShellFacts | null> {
  if (!createAdminClient()) return null;
  try {
    return await unstable_cache(readFacts, ["member-shell-facts-v2"], { revalidate: 60, tags: [shellTag(userId)] })(userId, email, emailConfirmed);
  } catch {
    return null; // the caller falls back to reading with the member's own session
  }
}

/** Call after a member changes their own profile, photo, business or sign-ups, so the menu shows it on the next page. */
export function refreshMemberShell(userId: string | null | undefined) {
  if (!userId) return;
  try { revalidateTag(shellTag(userId)); } catch { /* outside a request (scripts): nothing kept to clear */ }
}
