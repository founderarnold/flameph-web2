import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";

/** One person who joined with a member's invite link. `key` is the ID of the thank-you message, never the person's own ID. */
export type InvitedFriend = { key: string; name: string; joined: string; counted: boolean; active: boolean };
type Row = { id: string; full_name: string | null; created_at: string; status: string | null; email_verified_at: string | null };

export const FRIENDS_SHOWN = 100;
const COLS = "id, full_name, created_at, status, email_verified_at";
const firstName = (n: string | null) => n?.trim().split(/\s+/)[0] || "A new member";

/**
 * The thank-you message to one friend always gets the same message ID (direct_messages.client_id, 0066), so the database
 * itself keeps it to one per friend: a double tap or a second phone can't send it twice. No new table is needed.
 */
export function thanksId(me: string, friend: string): string {
  const h = createHash("sha256").update(`invite-thanks|${me}|${friend}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
/** "Counted" = email confirmed, the same rule as my_referrals(). */
async function confirmed(admin: Admin, r: Row): Promise<boolean> {
  if (r.email_verified_at) return true;
  const { data } = await admin.auth.admin.getUserById(r.id).catch(() => ({ data: null }));
  return Boolean(data?.user?.email_confirmed_at);
}

/**
 * Friends who joined with this member's link (profiles.referred_by, set at sign-up), newest first. Read with the server
 * key, only rows pointing at this signed-in member; gives a first name only. Null when it could not be read.
 */
export async function invitedFriends(uid: string): Promise<InvitedFriend[] | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin.from("profiles").select(COLS).eq("referred_by", uid).order("created_at", { ascending: false }).limit(FRIENDS_SHOWN);
  if (error) return null;
  return Promise.all(((data ?? []) as Row[]).map(async (r) => ({
    key: thanksId(uid, r.id), name: firstName(r.full_name), joined: r.created_at, counted: await confirmed(admin, r), active: r.status === "active",
  })));
}

/** The friend behind a key: only someone who joined with this member's own link and confirmed their email. */
export async function friendToThank(uid: string, key: string): Promise<string | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin.from("profiles").select(COLS).eq("referred_by", uid).eq("status", "active").order("created_at", { ascending: false }).limit(FRIENDS_SHOWN);
  const row = ((data ?? []) as Row[]).find((r) => thanksId(uid, r.id) === key);
  return row && await confirmed(admin, row) ? row.id : null;
}

/** Which friends were already thanked: key -> their chat. Read with the member's own login (their own messages only). */
export async function thankedChats(supabase: SupabaseClient, uid: string, keys: string[]): Promise<Map<string, string>> {
  if (!keys.length) return new Map();
  const { data } = await supabase.from("direct_messages").select("client_id, conversation_id").eq("sender_id", uid).in("client_id", keys);
  return new Map(((data ?? []) as { client_id: string; conversation_id: string }[]).map((m) => [m.client_id, m.conversation_id]));
}
