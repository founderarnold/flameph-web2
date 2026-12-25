"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAdminRole, requireUser } from "@/lib/auth";
import { PREF_COLUMNS, STAFF_ONLY_TYPES } from "@/lib/notification-prefs";

// Columns added by the 0053, 0058 and 0063 database updates. Until they are applied, the other choices still save.
const NEW_0053 = ["applications_push", "applications_email", "staff_push", "staff_email", "sites_push", "sites_email", "rewards_push", "rewards_email"];

/** Settings → Notifications: saves every switch shown at once. Only the member's own row can be written (row level security). */
export async function saveNotificationPrefs(fd: FormData) {
  const { supabase, user, roles } = await requireUser("/account/settings#notifications");
  const staff = isAdminRole(roles);
  // Team-only choices are saved only by the team (a member never sees them, so their defaults stay).
  const cols = PREF_COLUMNS.filter((c) => staff || !STAFF_ONLY_TYPES.some((t) => c.startsWith(`${t}_`)));
  const row: Record<string, boolean> = Object.fromEntries(cols.map((c) => [c, fd.get(c) === "on"]));
  // "Show message text in alerts" (0066). Until that database update, it is left out and the rest still saves.
  row.messages_preview = fd.get("messages_preview") === "on";
  const stamp = { user_id: user.id, updated_at: new Date().toISOString() };
  let { error } = await supabase.from("notification_prefs").upsert({ ...stamp, ...row }, { onConflict: "user_id" });
  if (error && /messages_preview/.test(error.message)) {
    delete row.messages_preview;
    ({ error } = await supabase.from("notification_prefs").upsert({ ...stamp, ...row }, { onConflict: "user_id" }));
  }
  if (error && /column/i.test(error.message)) {
    ({ error } = await supabase.from("notification_prefs").upsert({ ...stamp, ...Object.fromEntries(Object.entries(row).filter(([c]) => !NEW_0053.includes(c))) }, { onConflict: "user_id" }));
  }
  revalidatePath("/account/settings");
  redirect(`/account/settings?notify=${error ? "error" : "saved"}#notifications`);
}
